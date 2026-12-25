package de.pnnit.directwerk.modules.digital.job;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.queue.JobStatus;
import de.pnnit.directwerk.modules.queue.QueueJob;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class MediaOrphanCleanupJobHandlerTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final MediaOrphanCleanupService cleanupService = mock(MediaOrphanCleanupService.class);
    private final MediaOrphanCleanupJobHandler handler =
            new MediaOrphanCleanupJobHandler(objectMapper, cleanupService);

    @Test
    void isPlatformScopedAndDelegatesToCleanupService() {
        when(cleanupService.cleanup(any())).thenReturn(
                new MediaOrphanCleanupService.OrphanCleanupResult(2, 10, 3, 1, 0));

        assertThat(handler.queueName()).isEqualTo(MediaJobQueueNames.MEDIA_ORPHAN_CLEANUP);
        assertThat(handler.requiresTenant()).isFalse();

        handler.handle(job(new MediaOrphanCleanupJobPayload()));

        verify(cleanupService).cleanup(any());
    }

    @Test
    void rejectsMissingPayload() {
        assertThatThrownBy(() -> handler.handle(job(null)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    private QueueJob job(MediaOrphanCleanupJobPayload payload) {
        Instant now = Instant.parse("2026-07-18T10:00:00Z");
        return new QueueJob(
                UUID.randomUUID(),
                MediaJobQueueNames.MEDIA_ORPHAN_CLEANUP,
                payload == null ? null : objectMapper.valueToTree(payload),
                0,
                JobStatus.PROCESSING,
                now,
                0,
                3,
                null,
                null,
                null,
                null,
                null,
                null,
                now,
                now
        );
    }
}
