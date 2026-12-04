package de.pnnit.directwerk.modules.digital.job;

import de.pnnit.directwerk.modules.queue.JobEnqueueMetadata;
import de.pnnit.directwerk.modules.queue.QueueJob;
import de.pnnit.directwerk.modules.queue.QueueService;
import de.pnnit.directwerk.multitenancy.TenantContext;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import tools.jackson.databind.ObjectMapper;

/**
 * Typed producer for media S3 delete, CDN purge, and staging cleanup jobs.
 */
@Service
@ConditionalOnProperty(prefix = "directwerk.storage", name = "enabled", havingValue = "true")
public class MediaDeleteJobProducer {

    private final QueueService queueService;
    private final ObjectMapper objectMapper;

    public MediaDeleteJobProducer(QueueService queueService, ObjectMapper objectMapper) {
        this.queueService = queueService;
        this.objectMapper = objectMapper;
    }

    public QueueJob enqueueS3Delete(Long mediaAssetId, String s3Key, String cdnUrl) {
        return enqueueS3Delete(mediaAssetId, s3Key, cdnUrl, false, "media-s3-delete-" + mediaAssetId);
    }

    /**
     * Deletes an object the asset no longer references (promotion/demotion stale key). The
     * correlation id differs from the asset-deletion one: the queue coalesces QUEUED jobs by
     * correlation, and both keys must still be deleted independently (#1419).
     */
    public QueueJob enqueueStaleS3Delete(Long mediaAssetId, String s3Key, String cdnUrl) {
        // No correlation id: two different stale keys of one asset (the old private key on
        // promote, the old public key on demote) must both be deleted, and the queue coalesces
        // QUEUED jobs by correlation. S3 deletes are idempotent, so no dedupe is needed.
        return enqueueS3Delete(mediaAssetId, s3Key, cdnUrl, true, null);
    }

    private QueueJob enqueueS3Delete(
            Long mediaAssetId, String s3Key, String cdnUrl, boolean staleKey, String correlationId) {
        if (mediaAssetId == null || mediaAssetId < 1) {
            throw new IllegalArgumentException("mediaAssetId must be a positive id");
        }
        if (!StringUtils.hasText(s3Key)) {
            throw new IllegalArgumentException("s3Key is required for media S3 delete jobs");
        }
        Long tenantId = TenantContext.requireTenantId();
        MediaS3DeleteJobPayload payload = new MediaS3DeleteJobPayload(
                mediaAssetId,
                s3Key.trim(),
                StringUtils.hasText(cdnUrl) ? cdnUrl.trim() : null,
                staleKey
        );
        return queueService.enqueue(
                MediaJobQueueNames.MEDIA_S3_DELETE,
                objectMapper.valueToTree(payload),
                0,
                null,
                null,
                new JobEnqueueMetadata(tenantId, correlationId, null)
        );
    }

    public QueueJob enqueueStagingCleanup(String stagingKey) {
        if (!StringUtils.hasText(stagingKey)) {
            throw new IllegalArgumentException("stagingKey is required for media staging cleanup jobs");
        }
        Long tenantId = TenantContext.requireTenantId();
        MediaStagingCleanupJobPayload payload = new MediaStagingCleanupJobPayload(stagingKey.trim());
        // No correlation id: each staging key is distinct and must be deleted independently, so
        // coalescing QUEUED jobs by correlation would drop keys.
        return queueService.enqueue(
                MediaJobQueueNames.MEDIA_STAGING_CLEANUP,
                objectMapper.valueToTree(payload),
                0,
                null,
                null,
                new JobEnqueueMetadata(tenantId, null, null)
        );
    }

    /**
     * Enqueues a staging-key cleanup from an {@code afterCommit} callback. Must use a new
     * transaction: a plain enqueue in afterCommit joins the already-committed transaction and
     * the job is silently lost (see QueueService.enqueueInNewTransaction).
     */
    public QueueJob enqueueStagingCleanupAfterCommit(String stagingKey) {
        if (!StringUtils.hasText(stagingKey)) {
            throw new IllegalArgumentException("stagingKey is required for media staging cleanup jobs");
        }
        Long tenantId = TenantContext.requireTenantId();
        MediaStagingCleanupJobPayload payload = new MediaStagingCleanupJobPayload(stagingKey.trim());
        return queueService.enqueueInNewTransaction(
                MediaJobQueueNames.MEDIA_STAGING_CLEANUP,
                objectMapper.valueToTree(payload),
                0,
                null,
                null,
                new JobEnqueueMetadata(tenantId, null, null)
        );
    }

    public QueueJob enqueueCdnPurge(Long mediaAssetId, String cdnUrl) {
        if (mediaAssetId == null || mediaAssetId < 1) {
            throw new IllegalArgumentException("mediaAssetId must be a positive id");
        }
        if (!StringUtils.hasText(cdnUrl)) {
            throw new IllegalArgumentException("cdnUrl is required for media CDN purge jobs");
        }
        Long tenantId = TenantContext.requireTenantId();
        MediaCdnPurgeJobPayload payload = new MediaCdnPurgeJobPayload(mediaAssetId, cdnUrl.trim());
        return queueService.enqueue(
                MediaJobQueueNames.MEDIA_CDN_PURGE,
                objectMapper.valueToTree(payload),
                0,
                null,
                null,
                new JobEnqueueMetadata(tenantId, "media-cdn-purge-" + mediaAssetId, null)
        );
    }
}
