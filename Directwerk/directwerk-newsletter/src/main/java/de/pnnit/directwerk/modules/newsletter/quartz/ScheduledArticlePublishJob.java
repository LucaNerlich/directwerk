package de.pnnit.directwerk.modules.newsletter.quartz;

import de.pnnit.directwerk.modules.newsletter.service.ArticlePublicationWorkflowService;
import de.pnnit.directwerk.modules.queue.quartz.AbstractLoggedJob;
import org.quartz.DisallowConcurrentExecution;
import org.springframework.beans.factory.annotation.Autowired;

@DisallowConcurrentExecution
@SuppressWarnings("SpringJavaAutowiredMembersInspection")
public class ScheduledArticlePublishJob extends AbstractLoggedJob {

    private ArticlePublicationWorkflowService articlePublicationWorkflowService;

    @Autowired
    public void setArticlePublicationWorkflowService(
            ArticlePublicationWorkflowService articlePublicationWorkflowService
    ) {
        this.articlePublicationWorkflowService = articlePublicationWorkflowService;
    }

    @Override
    protected void runBatch() {
        articlePublicationWorkflowService.publishDueScheduled();
    }

    @Override
    protected String jobLabel() {
        return "Scheduled article publish";
    }
}
