package de.pnnit.directwerk.controller.platform;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import de.pnnit.directwerk.modules.digital.job.MediaJobQueueNames;
import de.pnnit.directwerk.modules.queue.JobEnqueueMetadata;
import de.pnnit.directwerk.modules.queue.QueueJob;
import de.pnnit.directwerk.modules.queue.QueueService;
import de.pnnit.directwerk.testsupport.PlatformAdminApiTestSupport;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import tools.jackson.databind.JsonNode;

@TestPropertySource(properties = {
        "directwerk.storage.enabled=true",
        "directwerk.storage.provider=bunny",
        "directwerk.storage.region=de",
        "directwerk.storage.bucket=directwerk-test",
        "directwerk.storage.endpoint=https://de-s3.storage.bunnycdn.com",
        "directwerk.storage.force-path-style=true",
        "directwerk.storage.public-cdn-base-url=https://cdn.example.test",
        "directwerk.storage.access-key=test-access-key",
        "directwerk.storage.secret-key=test-secret-key"
})
class PlatformStorageControllerTest extends PlatformAdminApiTestSupport {

    @MockitoBean
    private QueueService queueService;

    @Test
    void queuesMediaOrphanCleanupForPlatformAdmin() throws Exception {
        UUID jobId = UUID.randomUUID();
        QueueJob queued = mock(QueueJob.class);
        when(queued.id()).thenReturn(jobId);
        when(queueService.enqueue(
                any(String.class),
                any(JsonNode.class),
                eq(0),
                eq(null),
                eq(null),
                any(JobEnqueueMetadata.class)
        )).thenReturn(queued);

        mockMvc.perform(post("/api/v1/platform/storage/cleanup")
                        .with(asPlatformAdmin()))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.data.jobId").value(jobId.toString()));

        verify(queueService).enqueue(
                eq(MediaJobQueueNames.MEDIA_ORPHAN_CLEANUP),
                any(JsonNode.class),
                eq(0),
                eq(null),
                eq(null),
                any(JobEnqueueMetadata.class)
        );
    }
}
