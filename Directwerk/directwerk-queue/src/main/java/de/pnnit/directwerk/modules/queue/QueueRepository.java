package de.pnnit.directwerk.modules.queue;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Repository
public class QueueRepository {

    private static final String COLUMNS = """
            id, queue_name, payload::text, priority, status::text, available_at,
            attempts, max_attempts, locked_by, locked_until, last_error,
            tenant_id, correlation_id, metadata::text,
            created_at, updated_at
            """;

    private static final String INSERT_JOB = """
            INSERT INTO jobs(
                queue_name, payload, priority, available_at, max_attempts,
                tenant_id, correlation_id, metadata
            )
            VALUES (?, ?::jsonb, ?, COALESCE(CAST(? AS timestamptz), clock_timestamp()), ?,
                    ?, ?, ?::jsonb)
            """;

    private static final String COALESCE_ON_QUEUED = """
            ON CONFLICT (queue_name, correlation_id, tenant_id)
                WHERE status = 'QUEUED' AND correlation_id IS NOT NULL
            DO NOTHING""";

    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;

    public QueueRepository(JdbcTemplate jdbcTemplate, ObjectMapper objectMapper) {
        this.jdbcTemplate = jdbcTemplate;
        this.objectMapper = objectMapper;
    }

    /**
     * When {@code correlationId} is set, an already-{@code QUEUED} job with the same queue and
     * correlation id is returned instead of inserting a duplicate.
     */
    public QueueJob enqueue(
            String queue,
            JsonNode payload,
            int priority,
            Instant availableAt,
            int maxAttempts,
            Long tenantId,
            String correlationId,
            JsonNode metadata
    ) {
        if (correlationId != null && tenantId == null) {
            throw new IllegalArgumentException("tenantId is required when correlationId is supplied");
        }
        if (correlationId == null) {
            return insert(queue, payload, priority, availableAt, maxAttempts, tenantId, null, metadata);
        }
        // Atomic dedup scoped by tenant: the partial unique index coalesces QUEUED jobs with the same
        // (queue, correlation, tenant). ON CONFLICT DO NOTHING never raises a statement error, so a
        // concurrent duplicate does not abort the transaction — we simply fall back to the
        // already-queued row in a fresh statement.
        Optional<QueueJob> inserted = insertIfAbsent(
                queue, payload, priority, availableAt, maxAttempts, tenantId, correlationId, metadata
        );
        if (inserted.isPresent()) {
            return inserted.get();
        }
        // The QUEUED row that caused the conflict can be claimed by a poller in the window between
        // this statement and the lookup below (issue #328); the lookup must therefore not require
        // status QUEUED, or the unchecked exception would escape and mark the caller's business
        // transaction rollback-only — a 500 caused by a cosmetic dedup race.
        return findCoalescedJob(queue, tenantId, correlationId)
                .orElseThrow(() -> new IllegalStateException(
                        "Enqueue coalesced by correlation id but no job row found: queue=" + queue
                                + " correlation=" + correlationId));
    }

    public Optional<QueueJob> findCoalescedJob(String queue, Long tenantId, String correlationId) {
        if (correlationId == null) {
            return Optional.empty();
        }
        // Newest row wins, so a job re-queued after its predecessor was claimed is the one returned.
        // ids are random UUIDs (gen_random_uuid), so recency must come from created_at; ordering by
        // id alone returned an arbitrary row — often an older COMPLETED/FAILED one (issue #567).
        return jdbcTemplate.query("""
                SELECT %s
                FROM jobs
                WHERE queue_name = ?
                  AND correlation_id = ?
                  AND tenant_id = ?
                ORDER BY created_at DESC, id DESC
                LIMIT 1
                """.formatted(COLUMNS), this::mapJob, queue, correlationId, tenantId).stream().findFirst();
    }

    private Optional<QueueJob> insertIfAbsent(
            String queue,
            JsonNode payload,
            int priority,
            Instant availableAt,
            int maxAttempts,
            Long tenantId,
            String correlationId,
            JsonNode metadata
    ) {
        return insertJob(queue, payload, priority, availableAt, maxAttempts, tenantId, correlationId, metadata, true);
    }

    private QueueJob insert(
            String queue,
            JsonNode payload,
            int priority,
            Instant availableAt,
            int maxAttempts,
            Long tenantId,
            String correlationId,
            JsonNode metadata
    ) {
        return insertJob(queue, payload, priority, availableAt, maxAttempts, tenantId, correlationId, metadata, false)
                .orElseThrow(() -> new IllegalStateException("INSERT ... RETURNING produced no job row"));
    }

    private Optional<QueueJob> insertJob(
            String queue,
            JsonNode payload,
            int priority,
            Instant availableAt,
            int maxAttempts,
            Long tenantId,
            String correlationId,
            JsonNode metadata,
            boolean skipQueuedDuplicate
    ) {
        String statement = (INSERT_JOB
                + (skipQueuedDuplicate ? "\n" + COALESCE_ON_QUEUED : "")
                + "\nRETURNING %s").formatted(COLUMNS);
        return jdbcTemplate.query(statement, this::mapJob,
                queue,
                payload.toString(),
                priority,
                availableAt == null ? null : OffsetDateTime.ofInstant(availableAt, ZoneOffset.UTC),
                maxAttempts,
                tenantId,
                correlationId,
                metadata == null ? null : metadata.toString()).stream().findFirst();
    }

    /**
     * {@code exhausted} fails leases that expired for a full lease after their last allowed
     * attempt, giving a live owner time to renew; {@code candidates} then claims from what's
     * left, skipping rows locked by a concurrent claim.
     */
    public List<QueueJob> claim(String queue, String worker, int limit, Duration lease) {
        return jdbcTemplate.query("""
                WITH exhausted AS (
                    UPDATE jobs
                    SET status = 'FAILED',
                        locked_by = NULL,
                        locked_until = NULL,
                        last_error = COALESCE(last_error, 'Lease expired after maximum attempts.'),
                        updated_at = clock_timestamp()
                    WHERE queue_name = ?
                      AND status = 'PROCESSING'
                      AND locked_until <= clock_timestamp() - (? * interval '1 millisecond')
                      AND attempts >= max_attempts
                    RETURNING id
                ),
                candidates AS (
                    SELECT id
                    FROM jobs
                    WHERE queue_name = ?
                      AND attempts < max_attempts
                      AND (
                          (status = 'QUEUED' AND available_at <= clock_timestamp())
                          OR (status = 'PROCESSING' AND locked_until <= clock_timestamp())
                      )
                    ORDER BY priority DESC, available_at, id
                    FOR UPDATE SKIP LOCKED
                    LIMIT ?
                )
                UPDATE jobs j
                SET status = 'PROCESSING',
                    attempts = j.attempts + 1,
                    locked_by = ?,
                    locked_until = clock_timestamp() + (? * interval '1 millisecond'),
                    updated_at = clock_timestamp()
                FROM candidates c
                WHERE j.id = c.id
                RETURNING j.id, j.queue_name, j.payload::text, j.priority, j.status::text,
                          j.available_at, j.attempts, j.max_attempts, j.locked_by, j.locked_until,
                          j.last_error, j.tenant_id, j.correlation_id, j.metadata::text,
                          j.created_at, j.updated_at
                """, this::mapJob, queue, lease.toMillis(), queue, limit, worker, lease.toMillis()).stream()
                .sorted(Comparator.comparingInt(QueueJob::priority).reversed()
                        .thenComparing(QueueJob::availableAt)
                        .thenComparing(QueueJob::id))
                .toList();
    }

    public Optional<QueueJob> complete(UUID id, String worker) {
        return jdbcTemplate.query("""
                UPDATE jobs
                SET status = 'COMPLETED', locked_by = NULL, locked_until = NULL,
                    updated_at = clock_timestamp()
                WHERE id = ? AND status = 'PROCESSING' AND locked_by = ?
                RETURNING %s
                """.formatted(COLUMNS), this::mapJob, id, worker).stream().findFirst();
    }

    /**
     * Extends the lease of a job this worker still owns. Expiry alone is not ownership loss: the
     * batch is claimed up front and processed serially, so a tail job can outlive its deadline
     * while nobody else has claimed it. A concurrent re-claim changes {@code locked_by}
     * atomically, which is the real ownership check (#1391).
     */
    public Optional<QueueJob> renew(UUID id, String worker, Duration extension) {
        return jdbcTemplate.query("""
                UPDATE jobs
                SET locked_until = clock_timestamp() + (? * interval '1 millisecond'),
                    updated_at = clock_timestamp()
                WHERE id = ? AND status = 'PROCESSING' AND locked_by = ?
                RETURNING %s
                """.formatted(COLUMNS), this::mapJob, extension.toMillis(), id, worker)
                .stream().findFirst();
    }

    /**
     * Fails a claimed job. A coalesced follow-up may already own the single QUEUED slot for this
     * correlation (jobs_queued_correlation_uidx), so the transition is decided in the same
     * statement: raising 23505 here would abort the caller's transaction and the retry could not
     * run (#1009). Runs in its own transaction so a READ COMMITTED race retry (#1568) cannot be
     * poisoned by the aborted statement.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public Optional<QueueJob> fail(UUID id, String worker, String error, Duration retryDelay) {
        return jdbcTemplate.query("""
                UPDATE jobs j
                SET status = CASE WHEN j.attempts >= j.max_attempts
                                   OR EXISTS (SELECT 1 FROM jobs sibling
                                              WHERE sibling.queue_name = j.queue_name
                                                AND sibling.tenant_id = j.tenant_id
                                                AND sibling.correlation_id = j.correlation_id
                                                AND sibling.status = 'QUEUED'
                                                AND sibling.id <> j.id)
                                  THEN 'FAILED'::job_status
                                  ELSE 'QUEUED'::job_status END,
                    available_at = clock_timestamp() + (? * interval '1 millisecond'),
                    locked_by = NULL,
                    locked_until = NULL,
                    last_error = ?,
                    updated_at = clock_timestamp()
                WHERE j.id = ? AND j.status = 'PROCESSING' AND j.locked_by = ?
                RETURNING %s
                """.formatted(COLUMNS), this::mapJob,
                retryDelay.toMillis(), error, id, worker).stream().findFirst();
    }

    public Optional<QueueJob> find(UUID id) {
        return jdbcTemplate.query(
                "SELECT %s FROM jobs WHERE id = ?".formatted(COLUMNS), this::mapJob, id
        ).stream().findFirst();
    }

    public JobListPage list(JobListQuery query) {
        StringBuilder where = new StringBuilder(" WHERE 1=1");
        List<Object> args = new ArrayList<>();
        appendListFilters(where, args, query);

        Long total = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM jobs" + where,
                Long.class,
                args.toArray()
        );

        List<Object> pageArgs = new ArrayList<>(args);
        pageArgs.add(query.limit());
        pageArgs.add(query.offset());
        List<QueueJob> items = jdbcTemplate.query(
                "SELECT %s FROM jobs%s ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?"
                        .formatted(COLUMNS, where),
                this::mapJob,
                pageArgs.toArray()
        );
        return new JobListPage(items, total == null ? 0L : total, query.offset(), query.limit());
    }

    private static void appendListFilters(StringBuilder where, List<Object> args, JobListQuery query) {
        if (StringUtils.hasText(query.queue())) {
            where.append(" AND queue_name = ?");
            args.add(query.queue().trim());
        }
        if (query.status() != null) {
            where.append(" AND status = ?::job_status");
            args.add(query.status().name());
        }
        if (query.tenantId() != null) {
            where.append(" AND tenant_id = ?");
            args.add(query.tenantId());
        }
        if (query.updatedAfter() != null) {
            where.append(" AND updated_at >= ?");
            args.add(OffsetDateTime.ofInstant(query.updatedAfter(), ZoneOffset.UTC));
        }
        if (query.updatedBefore() != null) {
            where.append(" AND updated_at < ?");
            args.add(OffsetDateTime.ofInstant(query.updatedBefore(), ZoneOffset.UTC));
        }
    }

    /**
     * Deletes up to {@code limit} terminal jobs ({@code COMPLETED}/{@code FAILED})
     * whose {@code updated_at} is strictly before {@code cutoff}.
     *
     * @return number of rows deleted
     */
    public int deleteTerminalJobsOlderThan(Instant cutoff, int limit) {
        List<UUID> deletedIds = jdbcTemplate.query("""
                WITH stale AS (
                    SELECT id
                    FROM jobs
                    WHERE status IN ('COMPLETED', 'FAILED')
                      AND updated_at < ?
                    ORDER BY updated_at, id
                    FOR UPDATE SKIP LOCKED
                    LIMIT ?
                )
                DELETE FROM jobs j
                USING stale s
                WHERE j.id = s.id
                RETURNING j.id
                """, (rs, rowNum) -> rs.getObject(1, UUID.class),
                OffsetDateTime.ofInstant(cutoff, ZoneOffset.UTC),
                limit);
        return deletedIds.size();
    }

    private QueueJob mapJob(ResultSet rs, int row) throws SQLException {
        try {
            OffsetDateTime lockedUntil = rs.getObject("locked_until", OffsetDateTime.class);
            String metadataText = rs.getString("metadata");
            JsonNode metadata = metadataText == null ? null : objectMapper.readTree(metadataText);
            return new QueueJob(
                    rs.getObject("id", UUID.class),
                    rs.getString("queue_name"),
                    objectMapper.readTree(rs.getString("payload")),
                    rs.getInt("priority"),
                    JobStatus.valueOf(rs.getString("status")),
                    rs.getObject("available_at", OffsetDateTime.class).toInstant(),
                    rs.getInt("attempts"),
                    rs.getInt("max_attempts"),
                    rs.getString("locked_by"),
                    lockedUntil == null ? null : lockedUntil.toInstant(),
                    rs.getString("last_error"),
                    rs.getObject("tenant_id", Long.class),
                    rs.getString("correlation_id"),
                    metadata,
                    rs.getObject("created_at", OffsetDateTime.class).toInstant(),
                    rs.getObject("updated_at", OffsetDateTime.class).toInstant()
            );
        } catch (RuntimeException exception) {
            throw new SQLException("Invalid job JSON", exception);
        }
    }
}
