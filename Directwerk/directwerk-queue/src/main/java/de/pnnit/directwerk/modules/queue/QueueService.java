package de.pnnit.directwerk.modules.queue;

import de.pnnit.directwerk.config.DirectwerkConfig;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

@Service
public class QueueService {

    private final QueueRepository repository;
    private final DirectwerkConfig directwerkConfig;
    private final JobHandlerRegistry handlerRegistry;

    public QueueService(
            QueueRepository repository,
            DirectwerkConfig directwerkConfig,
            JobHandlerRegistry handlerRegistry
    ) {
        this.repository = repository;
        this.directwerkConfig = directwerkConfig;
        this.handlerRegistry = handlerRegistry;
    }

    @Transactional
    public QueueJob enqueue(
            String queue,
            JsonNode payload,
            int priority,
            Instant availableAt,
            Integer maxAttempts
    ) {
        return enqueue(queue, payload, priority, availableAt, maxAttempts, JobEnqueueMetadata.empty());
    }

    /**
     * Enqueues in a fresh, independent transaction (issue #300).
     * <p>
     * Must be used from a transaction {@code afterCommit} callback: Spring's {@code afterCommit}
     * still runs inside the original, already-committed transaction, so a plain {@code enqueue}
     * there joins it and no COMMIT is ever issued for the new row — the job is silently lost.
     * Business code that wants the job to disappear when its transaction rolls back must keep
     * calling {@link #enqueue}.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public QueueJob enqueueInNewTransaction(
            String queue,
            JsonNode payload,
            int priority,
            Instant availableAt,
            Integer maxAttempts,
            JobEnqueueMetadata metadata
    ) {
        return enqueue(queue, payload, priority, availableAt, maxAttempts, metadata);
    }

    @Transactional
    public QueueJob enqueue(
            String queue,
            JsonNode payload,
            int priority,
            Instant availableAt,
            Integer maxAttempts,
            JobEnqueueMetadata metadata
    ) {
        validateQueueName(queue);
        validateJson(payload);
        JobHandlerSettings handlerSettings = handlerRegistry.settingsFor(queue);
        int attempts = maxAttempts == null
                ? resolveDefaultMaxAttempts(handlerSettings)
                : maxAttempts;
        if (attempts < 1 || attempts > 100) {
            throw new IllegalArgumentException("maxAttempts must be between 1 and 100");
        }
        JobEnqueueMetadata safeMetadata = metadata == null ? JobEnqueueMetadata.empty() : metadata;
        if (safeMetadata.metadata() != null) {
            validateJson(safeMetadata.metadata());
        }
        // Matching QUEUED correlation ids are reused so producers can enqueue after every
        // mutation without stacking identical work. PROCESSING jobs are not coalesced.
        return repository.enqueue(
                queue,
                payload,
                priority,
                availableAt,
                attempts,
                safeMetadata.tenantId(),
                safeMetadata.correlationId(),
                safeMetadata.metadata()
        );
    }

    @Transactional
    public List<QueueJob> claim(String queue, String worker, int limit, long leaseSeconds) {
        validateQueueName(queue);
        var properties = directwerkConfig.queue();
        if (limit < 1 || limit > properties.claimLimit()) {
            throw new IllegalArgumentException(
                    "Claim limit %d exceeds configured claim limit %d.".formatted(limit, properties.claimLimit())
            );
        }
        long effectiveLeaseSeconds = resolveLeaseSeconds(queue, leaseSeconds);
        if (effectiveLeaseSeconds < 1 || effectiveLeaseSeconds > properties.maxLeaseSeconds()) {
            throw new IllegalArgumentException("Queue lease exceeds the configured safe range.");
        }
        return repository.claim(queue, worker, limit, Duration.ofSeconds(effectiveLeaseSeconds));
    }

    @Transactional(readOnly = true)
    public QueueJob get(UUID id) {
        return repository.find(id).orElseThrow(() -> new JobNotFoundException(id));
    }

    /**
     * Latest job for a tenant correlation id (any status). Used by studio content-notify preview.
     */
    @Transactional(readOnly = true)
    public Optional<QueueJob> findLatestByCorrelation(String queue, Long tenantId, String correlationId) {
        validateQueueName(queue);
        return repository.findCoalescedJob(queue, tenantId, correlationId);
    }

    @Transactional(readOnly = true)
    public JobListPage list(JobListQuery query) {
        if (query.offset() < 0) {
            throw new IllegalArgumentException("offset must be >= 0");
        }
        int maxLimit = Math.max(1, directwerkConfig.queue().listLimit());
        if (query.limit() < 1 || query.limit() > maxLimit) {
            throw new IllegalArgumentException(
                    "limit %d exceeds configured list limit %d.".formatted(query.limit(), maxLimit)
            );
        }
        if (query.updatedAfter() != null
                && query.updatedBefore() != null
                && !query.updatedAfter().isBefore(query.updatedBefore())) {
            throw new IllegalArgumentException("updatedAfter must be before updatedBefore");
        }
        if (query.queue() != null) {
            validateQueueName(query.queue());
        }
        return repository.list(query);
    }

    @Transactional
    public QueueJob complete(UUID id, String worker) {
        return repository.complete(id, worker)
                .orElseThrow(() -> new JobConflictException(
                        "Job is not actively leased by worker '%s'.".formatted(worker)
                ));
    }

    /** Heartbeat used by {@link QueueWorker} so long-running handlers aren't re-claimed by another node while still running. */
    @Transactional
    public Optional<QueueJob> renew(UUID id, String worker, long extensionSeconds) {
        return repository.renew(id, worker, Duration.ofSeconds(extensionSeconds));
    }

    @Transactional
    public QueueJob fail(UUID id, String worker, String error, long retryDelaySeconds) {
        QueueJob job = get(id);
        return fail(job, worker, error, retryDelaySeconds);
    }

    @Transactional
    public QueueJob fail(QueueJob job, String worker, String error, long retryDelaySeconds) {
        var properties = directwerkConfig.queue();
        long baseRetryDelay = resolveRetryDelaySeconds(job.queue(), retryDelaySeconds);
        if (baseRetryDelay < 0 || baseRetryDelay > properties.maxRetryDelaySeconds()) {
            throw new IllegalArgumentException("Retry delay exceeds the configured safe range.");
        }
        // Exponential backoff, capped by the configured ceiling: a flat delay exhausts the five
        // attempts in ~2 minutes, so any upstream outage longer than that dropped the job for good.
        long effectiveRetryDelay = baseRetryDelay;
        for (int attempt = 1; attempt < job.attempts() && effectiveRetryDelay < properties.maxRetryDelaySeconds(); attempt++) {
            effectiveRetryDelay = Math.min(effectiveRetryDelay * 2, properties.maxRetryDelaySeconds());
        }
        Duration delay = Duration.ofSeconds(effectiveRetryDelay);
        try {
            return failOnce(job, worker, error, delay);
        } catch (DataIntegrityViolationException race) {
            // READ COMMITTED: a concurrent enqueue can commit a QUEUED sibling after the UPDATE's
            // snapshot but before it writes jobs_queued_correlation_uidx (#1568). The repository's
            // own transaction rolled back, so this attempt's EXISTS check sees the sibling.
            return failOnce(job, worker, error, delay);
        }
    }

    private QueueJob failOnce(QueueJob job, String worker, String error, Duration retryDelay) {
        return repository.fail(job.id(), worker, error, retryDelay)
                .orElseThrow(() -> new JobConflictException(
                        "Job is not actively leased by worker '%s'.".formatted(worker)
                ));
    }

    public long resolveLeaseSeconds(String queue, long requestedLeaseSeconds) {
        JobHandlerSettings settings = handlerRegistry.settingsFor(queue);
        if (settings.leaseSeconds() != null) {
            return settings.leaseSeconds();
        }
        if (requestedLeaseSeconds > 0) {
            return requestedLeaseSeconds;
        }
        return directwerkConfig.queue().leaseSeconds();
    }

    public long resolveRetryDelaySeconds(String queue, long requestedRetryDelaySeconds) {
        JobHandlerSettings settings = handlerRegistry.settingsFor(queue);
        if (settings.retryDelaySeconds() != null) {
            return settings.retryDelaySeconds();
        }
        if (requestedRetryDelaySeconds >= 0) {
            return requestedRetryDelaySeconds;
        }
        return directwerkConfig.queue().retryDelaySeconds();
    }

    private int resolveDefaultMaxAttempts(JobHandlerSettings handlerSettings) {
        if (handlerSettings.defaultMaxAttempts() != null) {
            return handlerSettings.defaultMaxAttempts();
        }
        return directwerkConfig.queue().defaultMaxAttempts();
    }

    private void validateQueueName(String queue) {
        if (queue == null || !handlerRegistry.isRegistered(queue)) {
            throw new IllegalArgumentException("Queue is not allowed: " + queue);
        }
    }

    private void validateJson(JsonNode value) {
        int limit = directwerkConfig.queue().jsonByteLimit();
        if (value.toString().getBytes(StandardCharsets.UTF_8).length > limit) {
            throw new IllegalArgumentException("Queue payload exceeds configured JSON byte limit.");
        }
    }
}
