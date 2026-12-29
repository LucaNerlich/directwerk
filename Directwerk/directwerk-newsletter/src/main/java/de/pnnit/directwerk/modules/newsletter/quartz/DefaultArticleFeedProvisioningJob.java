package de.pnnit.directwerk.modules.newsletter.quartz;

import de.pnnit.directwerk.modules.newsletter.service.ArticleFeedProvisioningService;
import de.pnnit.directwerk.modules.queue.quartz.AbstractLoggedJob;
import org.quartz.DisallowConcurrentExecution;
import org.springframework.beans.factory.annotation.Autowired;

@DisallowConcurrentExecution
@SuppressWarnings("SpringJavaAutowiredMembersInspection")
public class DefaultArticleFeedProvisioningJob extends AbstractLoggedJob {

    private ArticleFeedProvisioningService articleFeedProvisioningService;

    @Autowired
    public void setArticleFeedProvisioningService(
            ArticleFeedProvisioningService articleFeedProvisioningService
    ) {
        this.articleFeedProvisioningService = articleFeedProvisioningService;
    }

    @Override
    protected void runBatch() {
        articleFeedProvisioningService.provisionMissingDefaultFeeds();
    }

    @Override
    protected String jobLabel() {
        return "Default article feed provisioning";
    }
}
