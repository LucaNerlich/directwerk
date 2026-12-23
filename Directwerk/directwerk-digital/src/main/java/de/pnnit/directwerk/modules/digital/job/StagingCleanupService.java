package de.pnnit.directwerk.modules.digital.job;

import de.pnnit.directwerk.config.DirectwerkConfig;
import de.pnnit.directwerk.config.DirectwerkProperties;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.digital.repository.MediaAssetRepository;
import de.pnnit.directwerk.modules.digital.storage.S3BulkObjectDeleter;
import de.pnnit.directwerk.modules.digital.storage.S3BulkObjectDeleter.PartialBulkDeleteException;
import de.pnnit.directwerk.modules.digital.storage.StorageConfigs;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.ListObjectsV2Request;
import software.amazon.awssdk.services.s3.model.ListObjectsV2Response;
import software.amazon.awssdk.services.s3.model.S3Object;

/**
 * Deletes staging objects and their parent session-folder markers.
 * <p>
 * Bunny Storage creates explicit folder objects for key prefixes, so removing the staging file is
 * not enough — the {@code {tenant}/staging/{session}/} marker must be deleted as well. Bunny S3 has
 * no bucket lifecycle policies, so abandoned staging objects (failed uploads, unconfirmed assets)
 * are purged by {@link #cleanupExpiredStaging()} instead.
 * <p>
 * Multi-key deletes use {@link S3BulkObjectDeleter} ({@code DeleteObjects}, ≤1000 keys per request).
 */
@Slf4j
@Service
@RequiredArgsConstructor
@ConditionalOnProperty(prefix = "directwerk.storage", name = "enabled", havingValue = "true")
public class StagingCleanupService {

    private final S3Client s3Client;
    private final S3BulkObjectDeleter bulkObjectDeleter;
    private final DirectwerkConfig directwerkConfig;
    private final TenantRepository tenantRepository;
    private final MediaAssetRepository mediaAssetRepository;
    private final PlatformTransactionManager transactionManager;

    /**
     * Deletes a staging object and the folder markers of its parent session directory. Non-staging
     * keys (e.g. final asset keys cleaned up after a discarded import) delete just the single
     * object.
     * <p>
     * Bunny represents directories as zero-byte objects, so the session folder is deleted both with
     * and without a trailing slash to cover either representation. Missing objects are ignored.
     *
     * @param bucket target bucket
     * @param stagingKey the full object key (e.g. {@code {tenant}/staging/{session}/{filename}} or
     *                   {@code {tenant}/public/...} / {@code {tenant}/private/...})
     */
    public void deleteStagingKeyAndFolder(String bucket, String stagingKey) {
        if (stagingKey == null || stagingKey.isBlank()) {
            throw new IllegalArgumentException("Media object key is required");
        }
        if (!stagingKey.contains("/staging/")) {
            bulkObjectDeleter.deleteQuietly(bucket, List.of(stagingKey));
            return;
        }
        String folderKey = sessionFolderKey(stagingKey);
        bulkObjectDeleter.deleteQuietly(bucket, List.of(
                stagingKey,
                folderKey,
                stripTrailingSlash(folderKey)
        ));
    }

    /**
     * Purges expired staging objects across all tenants.
     * <p>
     * S3 listing/deletion runs without a database transaction; each tenant's archive updates commit
     * in their own transaction so a failure for one tenant never abandons or undoes another's work.
     */
    public void cleanupExpiredStaging() {
        DirectwerkProperties.Storage storage = StorageConfigs.requireEnabled(directwerkConfig);
        long cutoffMillis = Instant.now()
                .minus(storage.stagingLifecycleHours(), ChronoUnit.HOURS)
                .toEpochMilli();

        for (Tenant tenant : tenantRepository.findAll()) {
            try {
                cleanupTenantStaging(storage, tenant, cutoffMillis);
            } catch (Exception ex) {
                log.warn("Staging cleanup failed for tenant {} — will retry on next sweep", tenant.getSlug(), ex);
            }
        }
    }

    private void cleanupTenantStaging(
            DirectwerkProperties.Storage storage,
            Tenant tenant,
            long cutoffMillis
    ) {
        String prefix = tenant.getSlug() + "/staging/";
        String continuationToken = null;
        do {
            List<String> expiredKeys = new ArrayList<>();
            List<String> deletedFileKeys = new ArrayList<>();
            ListObjectsV2Request.Builder request = ListObjectsV2Request.builder()
                    .bucket(storage.bucket())
                    .prefix(prefix);
            if (continuationToken != null) {
                request.continuationToken(continuationToken);
            }
            ListObjectsV2Response response = s3Client.listObjectsV2(request.build());
            for (S3Object object : response.contents()) {
                if (object.lastModified() == null || object.lastModified().toEpochMilli() >= cutoffMillis) {
                    continue;
                }
                expiredKeys.add(object.key());
                if (!object.key().endsWith("/")) {
                    deletedFileKeys.add(object.key());
                }
            }
            List<String> deletedKeys;
            try {
                deletedKeys = bulkObjectDeleter.deleteQuietly(storage.bucket(), expiredKeys);
            } catch (PartialBulkDeleteException ex) {
                // Archive rows for keys S3 already removed before the partial failure (#811 review).
                archivePendingAssets(tenant, intersect(deletedFileKeys, ex.getDeletedKeys()));
                throw ex;
            }
            continuationToken = response.isTruncated() ? response.nextContinuationToken() : null;
            archivePendingAssets(tenant, intersect(deletedFileKeys, deletedKeys));
        } while (continuationToken != null);
        archiveAbandonedPendingAssets(tenant, prefix, Instant.ofEpochMilli(cutoffMillis));
    }

    private static List<String> intersect(List<String> candidates, List<String> deletedKeys) {
        if (candidates.isEmpty() || deletedKeys.isEmpty()) {
            return List.of();
        }
        Set<String> deleted = new HashSet<>(deletedKeys);
        List<String> matched = new ArrayList<>();
        for (String key : candidates) {
            if (deleted.contains(key)) {
                matched.add(key);
            }
        }
        return matched;
    }

    private void archivePendingAssets(Tenant tenant, List<String> keys) {
        if (keys.isEmpty()) {
            return;
        }
        Integer archived = new TransactionTemplate(transactionManager).execute(status -> {
            int total = 0;
            for (String key : keys) {
                total += mediaAssetRepository.archivePendingByS3Key(tenant.getId(), key);
            }
            return total;
        });
        if (archived != null && archived > 0) {
            log.info("Archived {} PENDING media asset(s) for expired staging objects tenant={}",
                    archived, tenant.getSlug());
        }
    }

    private void archiveAbandonedPendingAssets(Tenant tenant, String stagingPrefix, Instant cutoff) {
        Integer archived = new TransactionTemplate(transactionManager).execute(status ->
                mediaAssetRepository.archivePendingStagingCreatedBefore(tenant.getId(), stagingPrefix, cutoff));
        if (archived != null && archived > 0) {
            log.info("Archived {} abandoned PENDING media asset(s) without staging objects tenant={}",
                    archived, tenant.getSlug());
        }
    }

    private static String sessionFolderKey(String stagingKey) {
        int lastSlash = stagingKey.lastIndexOf('/');
        if (lastSlash < 0) {
            throw new IllegalArgumentException("Staging key must live under a session folder: " + stagingKey);
        }
        return stagingKey.substring(0, lastSlash + 1);
    }

    private static String stripTrailingSlash(String key) {
        return key.endsWith("/") ? key.substring(0, key.length() - 1) : key;
    }

}
