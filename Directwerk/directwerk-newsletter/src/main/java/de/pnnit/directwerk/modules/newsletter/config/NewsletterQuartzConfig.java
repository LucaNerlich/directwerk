package de.pnnit.directwerk.modules.newsletter.config;

import de.pnnit.directwerk.modules.newsletter.quartz.DefaultArticleFeedProvisioningJob;
import de.pnnit.directwerk.modules.newsletter.quartz.ScheduledArticlePublishJob;
import de.pnnit.directwerk.modules.queue.quartz.QuartzJobDefinitions;
import org.quartz.JobDetail;
import org.quartz.Trigger;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
@ConditionalOnProperty(prefix = "directwerk.queue", name = "enabled", havingValue = "true", matchIfMissing = true)
public class NewsletterQuartzConfig {

    @Bean
    JobDetail scheduledArticlePublishJobDetail() {
        return QuartzJobDefinitions.durableJob(ScheduledArticlePublishJob.class, "scheduledArticlePublishJob");
    }

    @Bean
    Trigger scheduledArticlePublishTrigger(
            @Qualifier("scheduledArticlePublishJobDetail") JobDetail scheduledArticlePublishJobDetail,
            @Value("${directwerk.newsletter.scheduled-publish-interval-seconds:60}") int intervalSeconds
    ) {
        return QuartzJobDefinitions.repeatingTrigger(scheduledArticlePublishJobDetail, "scheduledArticlePublishTrigger", intervalSeconds);
    }

    @Bean
    JobDetail defaultArticleFeedProvisioningJobDetail() {
        return QuartzJobDefinitions.durableJob(DefaultArticleFeedProvisioningJob.class, "defaultArticleFeedProvisioningJob");
    }

    @Bean
    Trigger defaultArticleFeedProvisioningTrigger(
            @Qualifier("defaultArticleFeedProvisioningJobDetail") JobDetail defaultArticleFeedProvisioningJobDetail,
            @Value("${directwerk.newsletter.default-feed-provisioning-interval-seconds:300}") int intervalSeconds
    ) {
        return QuartzJobDefinitions.repeatingTrigger(defaultArticleFeedProvisioningJobDetail, "defaultArticleFeedProvisioningTrigger", intervalSeconds);
    }
}
