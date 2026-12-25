package de.pnnit.directwerk.modules.digital.job;

import de.pnnit.directwerk.modules.queue.JobHandler;
import de.pnnit.directwerk.modules.queue.JobHandlerSettings;
import de.pnnit.directwerk.modules.queue.JobLeaseCancel;
import de.pnnit.directwerk.modules.queue.QueueJob;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

/**
 * Platform-scoped on-demand scan of the connected object storage bucket for orphaned media
 * objects. Triggered from the platform admin UI; removes old objects not referenced by any
 * media asset and purges their public CDN URLs.
 */
@Component
@ConditionalOnProperty(prefix = "directwerk.storage", name = "enabled", havingValue = "true")
public class MediaOrphanCleanupJobHandler implements JobHandler {

    private static final Logger log = LoggerFactory.getLogger(MediaOrphanCleanupJobHandler.class);

    private final ObjectMapper objectMapper;
    private final MediaOrphanCleanupService cleanupService;

    public MediaOrphanCleanupJobHandler(
            ObjectMapper objectMapper,
            MediaOrphanCleanupService cleanupService
    ) {
        this.objectMapper = objectMapper;
        this.cleanupService = cleanupService;
    }

    @Override
    public String queueName() {
        return MediaJobQueueNames.MEDIA_ORPHAN_CLEANUP;
    }

    @Override
    public boolean requiresTenant() {
        return false;
    }

    @Override
    public JobHandlerSettings settings() {
        return new JobHandlerSettings(600L, 60L, 3);
    }

    @Override
    public void handle(QueueJob job) {
        MediaOrphanCleanupJobPayload payload =
                objectMapper.convertValue(job.payload(), MediaOrphanCleanupJobPayload.class);
        if (payload == null) {
            throw new IllegalArgumentException("Invalid media orphan cleanup job payload");
        }
        MediaOrphanCleanupService.OrphanCleanupResult result =
                cleanupService.cleanup(JobLeaseCancel::isCancelled);
        log.info("Media orphan cleanup job complete: deleted={} cdnPurges={} failedTenants={}",
                result.deletedObjects(), result.cdnPurges(), result.failedTenants());
    }
}
