package de.pnnit.directwerk.modules.digital.job;

import de.pnnit.directwerk.modules.queue.quartz.AbstractLoggedJob;
import org.quartz.DisallowConcurrentExecution;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Recurring trigger that purges expired staging objects. Replaces the non-functional bucket
 * lifecycle rule (Bunny S3 does not support lifecycle policies).
 */
@DisallowConcurrentExecution
@SuppressWarnings("SpringJavaAutowiredMembersInspection")
public class MediaStagingCleanupJob extends AbstractLoggedJob {

    private StagingCleanupService stagingCleanupService;

    @Autowired
    public void setStagingCleanupService(StagingCleanupService stagingCleanupService) {
        this.stagingCleanupService = stagingCleanupService;
    }

    @Override
    protected void runBatch() {
        stagingCleanupService.cleanupExpiredStaging();
    }

    @Override
    protected String jobLabel() {
        return "Staging cleanup";
    }
}
