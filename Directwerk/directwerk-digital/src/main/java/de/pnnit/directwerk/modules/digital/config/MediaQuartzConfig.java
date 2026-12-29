package de.pnnit.directwerk.modules.digital.config;

import de.pnnit.directwerk.config.DirectwerkConfig;
import de.pnnit.directwerk.modules.digital.job.MediaStagingCleanupJob;
import de.pnnit.directwerk.modules.queue.quartz.QuartzJobDefinitions;
import org.quartz.JobDetail;
import org.quartz.Trigger;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Schedules the app-side staging cleanup job. Active only when object storage is enabled, since the
 * job depends on the {@code S3Client} and {@code StagingCleanupService} beans.
 */
@Configuration
@ConditionalOnProperty(prefix = "directwerk.storage", name = "enabled", havingValue = "true")
public class MediaQuartzConfig {

    @Bean
    JobDetail mediaStagingCleanupJobDetail() {
        return QuartzJobDefinitions.durableJob(MediaStagingCleanupJob.class, "mediaStagingCleanupJob");
    }

    @Bean
    Trigger mediaStagingCleanupTrigger(
            @Qualifier("mediaStagingCleanupJobDetail") JobDetail mediaStagingCleanupJobDetail,
            DirectwerkConfig directwerkConfig) {
        long intervalMs = Math.max(60_000L, directwerkConfig.storage().stagingCleanupIntervalMs());
        return QuartzJobDefinitions.repeatingTriggerMillis(mediaStagingCleanupJobDetail, "mediaStagingCleanupTrigger", intervalMs);
    }
}
