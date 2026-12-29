package de.pnnit.directwerk.modules.queue;

import de.pnnit.directwerk.config.DirectwerkConfig;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * Deletes terminal ({@code COMPLETED}/{@code FAILED}) jobs older than the configured retention.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class QueueCleanupService {

    private static final int MAX_BATCHES_PER_RUN = 100;

    private final QueueRepository queueRepository;
    private final DirectwerkConfig directwerkConfig;
    private final Clock clock;

    public int cleanup() {
        var properties = directwerkConfig.queue();
        if (!properties.enabled()) {
            return 0;
        }
        long retentionDays = Math.max(1L, properties.retentionDays());
        int batchSize = Math.max(1, properties.cleanupBatchSize());
        Instant cutoff = clock.instant().minus(Duration.ofDays(retentionDays));

        int totalDeleted = 0;
        for (int batch = 0; batch < MAX_BATCHES_PER_RUN; batch++) {
            int deleted = queueRepository.deleteTerminalJobsOlderThan(cutoff, batchSize);
            totalDeleted += deleted;
            if (deleted < batchSize) {
                break;
            }
        }

        if (totalDeleted > 0) {
            log.info(
                    "Purged {} terminal queue job(s) older than {} day(s) (cutoff={})",
                    totalDeleted,
                    retentionDays,
                    cutoff
            );
        }
        return totalDeleted;
    }
}
