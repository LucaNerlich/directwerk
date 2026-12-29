package de.pnnit.directwerk.modules.digital.job;

import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.core.util.TenantAssetKeys;
import de.pnnit.directwerk.modules.digital.storage.BunnyCdnPurgeClient;
import de.pnnit.directwerk.modules.digital.entity.AssetStatus;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.modules.digital.repository.MediaAssetRepository;
import de.pnnit.directwerk.modules.digital.storage.S3PublicUrlBuilder;
import de.pnnit.directwerk.modules.queue.JobHandler;
import de.pnnit.directwerk.modules.queue.JobHandlerSettings;
import de.pnnit.directwerk.modules.queue.QueueJob;
import java.net.URI;
import java.net.URL;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import tools.jackson.databind.ObjectMapper;

/**
 * Purges a public CDN URL; tombstones the media asset as {@link AssetStatus#ARCHIVED} only when it
 * was awaiting deletion. A stale-key purge of a still-live (demoted) asset leaves the row untouched.
 */
@Component
@ConditionalOnProperty(prefix = "directwerk.storage", name = "enabled", havingValue = "true")
public class MediaCdnPurgeJobHandler implements JobHandler {

    private static final Logger log = LoggerFactory.getLogger(MediaCdnPurgeJobHandler.class);

    private final ObjectMapper objectMapper;
    private final BunnyCdnPurgeClient cdnPurgeClient;
    private final S3PublicUrlBuilder publicUrlBuilder;
    private final MediaAssetRepository mediaAssetRepository;
    private final TenantRepository tenantRepository;

    public MediaCdnPurgeJobHandler(
            ObjectMapper objectMapper,
            BunnyCdnPurgeClient cdnPurgeClient,
            S3PublicUrlBuilder publicUrlBuilder,
            MediaAssetRepository mediaAssetRepository,
            TenantRepository tenantRepository
    ) {
        this.objectMapper = objectMapper;
        this.cdnPurgeClient = cdnPurgeClient;
        this.publicUrlBuilder = publicUrlBuilder;
        this.mediaAssetRepository = mediaAssetRepository;
        this.tenantRepository = tenantRepository;
    }

    @Override
    public String queueName() {
        return MediaJobQueueNames.MEDIA_CDN_PURGE;
    }

    @Override
    public JobHandlerSettings settings() {
        return new JobHandlerSettings(60L, 30L, 8);
    }

    @Override
    public void handle(QueueJob job) {
        MediaCdnPurgeJobPayload payload = objectMapper.convertValue(job.payload(), MediaCdnPurgeJobPayload.class);
        if (payload == null || payload.mediaAssetId() == null || !StringUtils.hasText(payload.cdnUrl())) {
            throw new IllegalArgumentException("Invalid media CDN purge job payload");
        }

        URL cdnUrl = parseAllowedCdnUrl(payload.cdnUrl());

        MediaAsset asset = mediaAssetRepository.findById(payload.mediaAssetId()).orElse(null);
        if (asset != null) {
            if (job.tenantId() != null
                    && (asset.getTenant() == null || !job.tenantId().equals(asset.getTenant().getId()))) {
                log.warn("CDN purge job tenant {} does not own asset {} — skipping",
                        job.tenantId(), payload.mediaAssetId());
                return;
            }
            if (!hasTenantPrefix(asset, payload.cdnUrl())) {
                log.warn("CDN purge job URL does not belong to asset {}'s tenant — skipping",
                        payload.mediaAssetId());
                return;
            }
        } else {
            // The asset row may be gone (hard delete); still check the URL belongs to the
            // job tenant before purging another tenant's cache entry.
            if (job.tenantId() != null) {
                Tenant tenant = tenantRepository.requireById(job.tenantId());
                if (!hasTenantPrefix(tenant.getSlug(), payload.cdnUrl())) {
                    log.warn("CDN purge job URL does not belong to tenant {} — skipping", job.tenantId());
                    return;
                }
            }
            log.warn("CDN purge job for missing asset {} — purge already attempted", payload.mediaAssetId());
        }

        // A stale-key purge of a still-live (demoted) asset must still purge the old URL;
        // only a delete tombstones the row.
        cdnPurgeClient.purgeUrl(cdnUrl);

        if (asset == null) {
            return;
        }
        if (asset.getStatus() != AssetStatus.PENDING_DELETE) {
            log.info("CDN purged for asset {} in status {} — not a delete, leaving the row live",
                    payload.mediaAssetId(), asset.getStatus());
            return;
        }
        asset.setStatus(AssetStatus.ARCHIVED);
        mediaAssetRepository.saveAndFlush(asset);
    }

    private static boolean hasTenantPrefix(MediaAsset asset, String url) {
        if (asset.getTenant() == null || asset.getTenant().getSlug() == null) {
            return false;
        }
        return hasTenantPrefix(asset.getTenant().getSlug(), url);
    }

    private static boolean hasTenantPrefix(String tenantSlug, String url) {
        try {
            java.net.URI uri = java.net.URI.create(url);
            String path = uri.getPath() == null ? "" : uri.getPath();
            String key = path.startsWith("/") ? path.substring(1) : path;
            TenantAssetKeys.requireTenantPrefix(tenantSlug, key);
            return true;
        } catch (IllegalArgumentException ex) {
            return false;
        }
    }

    private URL parseAllowedCdnUrl(String cdnUrl) {
        URI uri;
        try {
            uri = URI.create(cdnUrl.trim());
        } catch (IllegalArgumentException ex) {
            throw new IllegalArgumentException("cdnUrl is not a valid URI", ex);
        }
        if (!uri.isAbsolute() || !"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null) {
            throw new IllegalArgumentException("cdnUrl must be an absolute HTTPS URL");
        }
        URI configured = URI.create(publicUrlBuilder.publicCdnBaseUrl());
        if (configured.getHost() == null || !configured.getHost().equalsIgnoreCase(uri.getHost())) {
            throw new IllegalArgumentException("cdnUrl host does not match configured public CDN base");
        }
        try {
            return uri.toURL();
        } catch (java.net.MalformedURLException ex) {
            throw new IllegalArgumentException("cdnUrl is not a valid URL", ex);
        }
    }

}
