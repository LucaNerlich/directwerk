package de.pnnit.directwerk.modules.podcast.quartz;

import de.pnnit.directwerk.modules.podcast.service.SubscriberFeedProvisioningService;
import de.pnnit.directwerk.modules.queue.quartz.AbstractLoggedJob;
import org.quartz.DisallowConcurrentExecution;
import org.springframework.beans.factory.annotation.Autowired;

@DisallowConcurrentExecution
@SuppressWarnings("SpringJavaAutowiredMembersInspection")
public class DefaultSubscriberFeedProvisioningJob extends AbstractLoggedJob {

    private SubscriberFeedProvisioningService subscriberFeedProvisioningService;

    @Autowired
    public void setSubscriberFeedProvisioningService(
            SubscriberFeedProvisioningService subscriberFeedProvisioningService
    ) {
        this.subscriberFeedProvisioningService = subscriberFeedProvisioningService;
    }

    @Override
    protected void runBatch() {
        subscriberFeedProvisioningService.provisionMissingDefaultFeeds();
    }

    @Override
    protected String jobLabel() {
        return "Default subscriber feed provisioning";
    }
}
