package de.pnnit.directwerk.modules.digital.job;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import de.pnnit.directwerk.modules.queue.JobEnqueueMetadata;
import de.pnnit.directwerk.modules.queue.QueueService;
import de.pnnit.directwerk.multitenancy.TenantContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import tools.jackson.databind.ObjectMapper;

class MediaDeleteJobProducerTest {

    @BeforeEach
    void setUp() {
        TenantContext.setTenantId(10L);
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private MediaDeleteJobProducer producer(QueueService queueService) {
        return new MediaDeleteJobProducer(queueService, new ObjectMapper());
    }

    @Test
    void assetDeleteUsesTheAssetCorrelationId() {
        QueueService queueService = mock(QueueService.class);

        producer(queueService).enqueueS3Delete(77L, "alpha/private/a.mp3", null);

        ArgumentCaptor<JobEnqueueMetadata> metadata = ArgumentCaptor.forClass(JobEnqueueMetadata.class);
        verify(queueService).enqueue(
                eq(MediaJobQueueNames.MEDIA_S3_DELETE), any(), eq(0), eq(null), eq(null), metadata.capture());
        assertThat(metadata.getValue().correlationId()).isEqualTo("media-s3-delete-77");
    }

    @Test
    void stagingCleanupAfterCommitUsesANewTransaction() {
        QueueService queueService = mock(QueueService.class);

        producer(queueService).enqueueStagingCleanupAfterCommit("alpha/staging/a.mp3");

        verify(queueService).enqueueInNewTransaction(
                eq(MediaJobQueueNames.MEDIA_STAGING_CLEANUP), any(), eq(0), eq(null), eq(null), any());
        verify(queueService, org.mockito.Mockito.never())
                .enqueue(any(), any(), org.mockito.ArgumentMatchers.anyInt(), any(), any(), any());
    }

    @Test
    void staleDeleteDoesNotCoalesceTwoKeysOfOneAsset() {
        QueueService queueService = mock(QueueService.class);

        producer(queueService).enqueueStaleS3Delete(77L, "alpha/public/a.mp3", null);

        ArgumentCaptor<JobEnqueueMetadata> metadata = ArgumentCaptor.forClass(JobEnqueueMetadata.class);
        verify(queueService).enqueue(
                eq(MediaJobQueueNames.MEDIA_S3_DELETE), any(), eq(0), eq(null), eq(null), metadata.capture());
        assertThat(metadata.getValue().correlationId()).isNull();
    }
}
