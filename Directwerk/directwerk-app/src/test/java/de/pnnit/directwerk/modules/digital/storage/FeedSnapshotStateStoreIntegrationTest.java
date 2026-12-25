package de.pnnit.directwerk.modules.digital.storage;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest
@Testcontainers(disabledWithoutDocker = true)
@ActiveProfiles("flyway-validate")
class FeedSnapshotStateStoreIntegrationTest {

    @Container
    @ServiceConnection
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:19beta2-alpine");

    @Autowired
    private FeedSnapshotStateStore store;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("directwerk.queue.enabled", () -> "false");
        registry.add("spring.quartz.auto-startup", () -> "false");
    }

    @BeforeEach
    void seedTenant() {
        jdbcTemplate.update("DELETE FROM rss_snapshot_presence WHERE tenant_id = 10");
        jdbcTemplate.update(
                "INSERT INTO tenants (id, slug, name) VALUES (10, 'tenant-10', 'Tenant 10') ON CONFLICT (id) DO NOTHING");
    }

    @Test
    void missingPresenceRowHasGenerationZero() {
        assertThat(store.generation(10L, "PRIVATE_FEED", 5L)).isZero();
    }

    @Test
    void anInvalidationDuringBuildKeepsTheRowStale() {
        assertThat(store.markWrittenIfUnchanged(10L, "PRIVATE_FEED", 5L, 0L)).isTrue();
        long generation = store.generation(10L, "PRIVATE_FEED", 5L);

        store.markStale(10L, "PRIVATE_FEED", 5L);

        assertThat(store.markWrittenIfUnchanged(10L, "PRIVATE_FEED", 5L, generation)).isFalse();
        assertThat(store.isWritten(10L, "PRIVATE_FEED", 5L)).isFalse();
        assertThat(store.generation(10L, "PRIVATE_FEED", 5L)).isGreaterThan(generation);

        assertThat(store.markWrittenIfUnchanged(
                10L, "PRIVATE_FEED", 5L, store.generation(10L, "PRIVATE_FEED", 5L))).isTrue();
        assertThat(store.isWritten(10L, "PRIVATE_FEED", 5L)).isTrue();
    }

    @Test
    void staleRowsAreStillListedForReconciliation() {
        store.markWritten(10L, "SERIES", 20L);
        store.markStale(10L);

        assertThat(store.isWritten(10L, "SERIES", 20L)).isFalse();
        assertThat(store.writtenSubjectIds(10L, "SERIES")).containsExactly(20L);
    }
}
