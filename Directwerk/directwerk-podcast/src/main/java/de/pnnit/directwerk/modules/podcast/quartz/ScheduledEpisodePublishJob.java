package de.pnnit.directwerk.modules.podcast.quartz;

import de.pnnit.directwerk.modules.podcast.service.PublicationWorkflowService;
import de.pnnit.directwerk.modules.queue.quartz.AbstractLoggedJob;
import org.quartz.DisallowConcurrentExecution;
import org.springframework.beans.factory.annotation.Autowired;

@DisallowConcurrentExecution
@SuppressWarnings("SpringJavaAutowiredMembersInspection")
public class ScheduledEpisodePublishJob extends AbstractLoggedJob {

    private PublicationWorkflowService publicationWorkflowService;

    @Autowired
    public void setPublicationWorkflowService(PublicationWorkflowService publicationWorkflowService) {
        this.publicationWorkflowService = publicationWorkflowService;
    }

    @Override
    protected void runBatch() {
        publicationWorkflowService.publishDueScheduled();
    }

    @Override
    protected String jobLabel() {
        return "Scheduled episode publish";
    }
}
