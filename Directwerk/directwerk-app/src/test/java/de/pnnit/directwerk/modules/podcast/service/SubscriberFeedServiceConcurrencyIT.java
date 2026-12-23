package de.pnnit.directwerk.modules.podcast.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import de.pnnit.directwerk.modules.podcast.feed.SubscriberFeed;
import de.pnnit.directwerk.multitenancy.TenantContext;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest
@Testcontainers(disabledWithoutDocker = true)
@ActiveProfiles("flyway-validate")
class SubscriberFeedServiceConcurrencyIT {

    @Container
    @ServiceConnection
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:19beta2-alpine");

    @Autowired
    private SubscriberFeedService subscriberFeedService;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private TransactionTemplate transactionTemplate;

    @DynamicPropertySource
    static void registerSecrets(DynamicPropertyRegistry registry) {
        registry.add("directwerk.queue.enabled", () -> "false");
        registry.add("spring.quartz.auto-startup", () -> "false");
    }

    @Test
    void concurrentTransactionsReturnTheSameDefaultFeed() throws Exception {
        Fixture fixture = insertFixture();
        ExecutorService executor = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        Future<SubscriberFeed> first = executor.submit(() -> ensureAfterStart(fixture, start));
        Future<SubscriberFeed> second = executor.submit(() -> ensureAfterStart(fixture, start));

        try {
            transactionTemplate.executeWithoutResult(status -> {
                jdbcTemplate.execute("LOCK TABLE subscriber_feeds IN SHARE MODE");
                start.countDown();
                assertThatThrownBy(() -> first.get(300, TimeUnit.MILLISECONDS))
                        .isInstanceOf(TimeoutException.class);
                assertThatThrownBy(() -> second.get(300, TimeUnit.MILLISECONDS))
                        .isInstanceOf(TimeoutException.class);
            });

            SubscriberFeed firstResult = first.get(10, TimeUnit.SECONDS);
            SubscriberFeed secondResult = second.get(10, TimeUnit.SECONDS);

            assertThat(firstResult.getId()).isEqualTo(secondResult.getId());
            assertThat(jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM subscriber_feeds WHERE tenant_id = ? AND user_id = ? AND is_default",
                    Integer.class,
                    fixture.tenantId(),
                    fixture.userId())).isEqualTo(1);
        } finally {
            start.countDown();
            executor.shutdownNow();
        }
    }

    @Test
    void longTenantNameStillProvisionsDefaultFeed() {
        String longName = "N".repeat(255);
        Fixture fixture = insertFixture(longName);
        TenantContext.setTenantId(fixture.tenantId());
        try {
            SubscriberFeed result = subscriberFeedService.ensureDefaultFeed(fixture.tenantId(), fixture.userId());

            assertThat(result.getTitle()).hasSize(255).endsWith(" Private Feed");
        } finally {
            TenantContext.clear();
        }
    }

    @Test
    void rotateDefaultFeedTokenOnFreshUserReturnsInitializedTenantAndFormats() {
        Fixture fixture = insertFixture();
        TenantContext.setTenantId(fixture.tenantId());
        try {
            SubscriberFeed result = subscriberFeedService.rotateDefaultFeedToken(fixture.tenantId(), fixture.userId());

            assertThat(result.getTenant().getSlug()).isEqualTo(fixture.tenantSlug());
            assertThat(result.getFormats()).isEmpty();
        } finally {
            TenantContext.clear();
        }
    }

    @Test
    void setDefaultFeedEnabledOnFreshUserReturnsInitializedTenantAndFormats() {
        Fixture fixture = insertFixture();
        TenantContext.setTenantId(fixture.tenantId());
        try {
            SubscriberFeed result = subscriberFeedService.setDefaultFeedEnabled(
                    fixture.tenantId(), fixture.userId(), false);

            assertThat(result.getTenant().getSlug()).isEqualTo(fixture.tenantSlug());
            assertThat(result.getFormats()).isEmpty();
        } finally {
            TenantContext.clear();
        }
    }

    @Test
    void deleteCustomFeedCommitsPresenceCleanupAfterCommit() {
        Fixture fixture = insertFixture();
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        long feedId = jdbcTemplate.queryForObject(
                "INSERT INTO subscriber_feeds "
                        + "(tenant_id, user_id, feed_token, feed_token_hash, feed_token_protected, title, is_default) "
                        + "VALUES (?, ?, ?, ?, ?, ?, false) RETURNING id",
                Long.class,
                fixture.tenantId(),
                fixture.userId(),
                "legacy-" + suffix,
                "hash-" + suffix,
                "protected-" + suffix,
                "Custom " + suffix);
        jdbcTemplate.update(
                "INSERT INTO rss_snapshot_presence (tenant_id, kind, subject_id, written_at, stale, generation) "
                        + "VALUES (?, 'PRIVATE_FEED', ?, clock_timestamp(), false, 0)",
                fixture.tenantId(),
                feedId);

        TenantContext.setTenantId(fixture.tenantId());
        try {
            subscriberFeedService.deleteCustomFeed(fixture.tenantId(), fixture.userId(), feedId);

            assertThat(jdbcTemplate.queryForObject(
                    "SELECT stale FROM rss_snapshot_presence "
                            + "WHERE tenant_id = ? AND kind = 'PRIVATE_FEED' AND subject_id = ?",
                    Boolean.class,
                    fixture.tenantId(),
                    feedId)).isTrue();
        } finally {
            TenantContext.clear();
        }
    }

    private SubscriberFeed ensureAfterStart(Fixture fixture, CountDownLatch start) throws Exception {
        assertThat(start.await(5, TimeUnit.SECONDS)).isTrue();
        TenantContext.setTenantId(fixture.tenantId());
        try {
            return subscriberFeedService.ensureDefaultFeed(fixture.tenantId(), fixture.userId());
        } finally {
            TenantContext.clear();
        }
    }

    private Fixture insertFixture() {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        return insertFixture("Feed Race " + suffix);
    }

    private Fixture insertFixture(String tenantName) {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String tenantSlug = "feed-race-" + suffix;
        long tenantId = jdbcTemplate.queryForObject(
                "INSERT INTO tenants (slug, name, status) VALUES (?, ?, 'ACTIVE') RETURNING id",
                Long.class,
                tenantSlug,
                tenantName);
        long userId = jdbcTemplate.queryForObject(
                "INSERT INTO users (email, status) VALUES (?, 'ACTIVE') RETURNING id",
                Long.class,
                "feed-race-" + suffix + "@example.test");
        jdbcTemplate.update(
                "INSERT INTO tenant_memberships (tenant_id, user_id, roles, status) "
                        + "VALUES (?, ?, '[\"SUBSCRIBER\"]', 'ACTIVE')",
                tenantId,
                userId);
        return new Fixture(tenantId, userId, tenantSlug);
    }

    private record Fixture(Long tenantId, Long userId, String tenantSlug) {
    }
}
