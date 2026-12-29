package de.pnnit.directwerk.modules.digital.job;

import de.pnnit.directwerk.config.DirectwerkConfig;
import de.pnnit.directwerk.config.DirectwerkProperties;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.digital.storage.BunnyCdnPurgeClient;
import de.pnnit.directwerk.modules.digital.repository.MediaAssetRepository;
import de.pnnit.directwerk.modules.digital.storage.S3BulkObjectDeleter;
import de.pnnit.directwerk.modules.digital.storage.S3PublicUrlBuilder;
import de.pnnit.directwerk.modules.digital.storage.StorageConfigs;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.BooleanSupplier;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.ListObjectsV2Request;
import software.amazon.awssdk.services.s3.model.ListObjectsV2Response;
import software.amazon.awssdk.services.s3.model.S3Object;

/**
 * Deletes old objects under tenant {@code public/} and {@code private/} media prefixes that no
 * {@code media_assets} row references, and purges the CDN URL for public ones.
 *
 * <p>RSS snapshots ({@code /rss/}), staging uploads, Bunny folder markers, and objects modified
 * within the last hour are never touched. The grace window protects copy/commit sequences
 * (upload confirm, promote/demote, remote ingest) that briefly create a key before its row
 * points at it.</p>
 */
@Slf4j
@Service
@RequiredArgsConstructor
@ConditionalOnProperty(prefix = "directwerk.storage", name = "enabled", havingValue = "true")
public class MediaOrphanCleanupService {

    static final Duration MIN_OBJECT_AGE = Duration.ofHours(1);

    private final S3Client s3Client;
    private final S3BulkObjectDeleter bulkObjectDeleter;
    private final DirectwerkConfig directwerkConfig;
    private final TenantRepository tenantRepository;
    private final MediaAssetRepository mediaAssetRepository;
    private final S3PublicUrlBuilder publicUrlBuilder;
    private final BunnyCdnPurgeClient cdnPurgeClient;

    public OrphanCleanupResult cleanup(BooleanSupplier cancelled) {
        DirectwerkProperties.Storage storage = StorageConfigs.requireEnabled(directwerkConfig);
        Instant cutoff = Instant.now().minus(MIN_OBJECT_AGE);
        int tenantsScanned = 0;
        int objectsScanned = 0;
        int deletedObjects = 0;
        int cdnPurges = 0;
        int failedTenants = 0;

        for (Tenant tenant : tenantRepository.findAll()) {
            if (cancelled.getAsBoolean()) {
                break;
            }
            tenantsScanned++;
            try {
                TenantCleanup cleanup = cleanupTenant(storage.bucket(), tenant, cutoff, cancelled);
                objectsScanned += cleanup.objectsScanned();
                deletedObjects += cleanup.deletedKeys().size();
                cdnPurges += cleanup.purgedUrls();
            } catch (RuntimeException ex) {
                failedTenants++;
                log.warn("Media orphan cleanup failed for tenant {} — continuing with remaining tenants",
                        tenant.getSlug(), ex);
            }
        }

        OrphanCleanupResult result = new OrphanCleanupResult(
                tenantsScanned, objectsScanned, deletedObjects, cdnPurges, failedTenants);
        log.info("Media orphan cleanup finished: tenants={} objects={} deleted={} cdnPurges={} failedTenants={}",
                result.tenantsScanned(), result.objectsScanned(), result.deletedObjects(),
                result.cdnPurges(), result.failedTenants());
        if (failedTenants > 0 && !cancelled.getAsBoolean()) {
            throw new IllegalStateException("Media orphan cleanup failed for " + failedTenants + " tenant(s)");
        }
        return result;
    }

    private TenantCleanup cleanupTenant(String bucket, Tenant tenant, Instant cutoff, BooleanSupplier cancelled) {
        String slug = tenant.getSlug();
        if (slug == null || slug.isBlank()) {
            return new TenantCleanup(0, List.of(), 0);
        }
        Set<String> referencedKeys = new HashSet<>();
        for (String key : mediaAssetRepository.findLiveS3KeysByTenantId(tenant.getId())) {
            if (key != null && !key.isBlank()) {
                referencedKeys.add(key);
            }
        }

        int objectsScanned = 0;
        List<String> deletedKeys = new ArrayList<>();
        int purgedUrls = 0;
        for (boolean publicPrefix : new boolean[] {true, false}) {
            String prefix = slug + (publicPrefix ? "/public/" : "/private/");
            String continuationToken = null;
            do {
                if (cancelled.getAsBoolean()) {
                    return new TenantCleanup(objectsScanned, List.copyOf(deletedKeys), purgedUrls);
                }
                ListObjectsV2Request.Builder request = ListObjectsV2Request.builder()
                        .bucket(bucket)
                        .prefix(prefix);
                if (continuationToken != null) {
                    request.continuationToken(continuationToken);
                }
                ListObjectsV2Response response = s3Client.listObjectsV2(request.build());
                List<S3Object> contents = response.contents() == null ? List.of() : response.contents();
                objectsScanned += contents.size();
                List<String> orphanKeys = new ArrayList<>();
                List<String> publicOrphanKeys = new ArrayList<>();
                for (S3Object object : contents) {
                    if (cancelled.getAsBoolean()) {
                        return new TenantCleanup(objectsScanned, List.copyOf(deletedKeys), purgedUrls);
                    }
                    if (isOrphanCandidate(object, slug, cutoff, referencedKeys)) {
                        orphanKeys.add(object.key());
                        if (publicPrefix) {
                            publicOrphanKeys.add(object.key());
                        }
                    }
                }
                if (cancelled.getAsBoolean()) {
                    return new TenantCleanup(objectsScanned, List.copyOf(deletedKeys), purgedUrls);
                }
                if (!orphanKeys.isEmpty()) {
                    for (String key : publicOrphanKeys) {
                        purgedUrls++;
                        try {
                            cdnPurgeClient.purgeUrl(publicUrlBuilder.cdnUrl(key));
                        } catch (RuntimeException ex) {
                            log.warn("CDN purge failed for orphan key {}", key, ex);
                        }
                    }
                    deletedKeys.addAll(bulkObjectDeleter.deleteQuietly(bucket, orphanKeys));
                }
                continuationToken = response.isTruncated() ? response.nextContinuationToken() : null;
            } while (continuationToken != null);
        }
        return new TenantCleanup(objectsScanned, List.copyOf(deletedKeys), purgedUrls);
    }

    private static boolean isOrphanCandidate(
            S3Object object,
            String slug,
            Instant cutoff,
            Set<String> referencedKeys
    ) {
        String key = object.key();
        if (key == null || key.isBlank() || referencedKeys.contains(key)) {
            return false;
        }
        if (key.endsWith("/")) {
            return false;
        }
        if (key.startsWith(slug + "/public/rss/") || key.startsWith(slug + "/private/rss/")) {
            return false;
        }
        if (isFolderMarker(key, object.size())) {
            return false;
        }
        return object.lastModified() != null && !object.lastModified().isAfter(cutoff);
    }

    private static boolean isFolderMarker(String key, Long size) {
        if (size == null || size != 0) {
            return false;
        }
        int slash = key.lastIndexOf('/');
        String name = slash < 0 ? key : key.substring(slash + 1);
        return !name.contains(".");
    }

    public record OrphanCleanupResult(
            int tenantsScanned,
            int objectsScanned,
            int deletedObjects,
            int cdnPurges,
            int failedTenants
    ) {
    }

    private record TenantCleanup(
            int objectsScanned,
            List<String> deletedKeys,
            int purgedUrls
    ) {
    }
}
