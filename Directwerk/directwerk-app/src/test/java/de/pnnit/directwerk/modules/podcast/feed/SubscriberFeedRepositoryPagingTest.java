package de.pnnit.directwerk.modules.podcast.feed;

import static org.assertj.core.api.Assertions.assertThat;

import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantStatus;
import de.pnnit.directwerk.modules.core.entity.User;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.ActiveProfiles;

/**
 * #1233: the admin feed list pages through the repository and counts the same tenant scope,
 * so a page beyond the first is not a full-table load.
 */
@DataJpaTest
@ActiveProfiles("test")
class SubscriberFeedRepositoryPagingTest {

    @Autowired
    private SubscriberFeedRepository subscriberFeedRepository;

    @Autowired
    private TestEntityManager entityManager;

    @Test
    void pagesOldestFirstAndCountsOnlyTheRequestedTenant() {
        Tenant tenant = persistTenant("alpha");
        Tenant other = persistTenant("beta");
        User user = persistUser();
        SubscriberFeed first = persistFeed(tenant, user, "first");
        SubscriberFeed second = persistFeed(tenant, user, "second");
        persistFeed(tenant, user, "third");
        persistFeed(other, user, "other-tenant");
        entityManager.flush();
        entityManager.clear();

        assertThat(subscriberFeedRepository.countByTenantId(tenant.getId())).isEqualTo(3);
        assertThat(subscriberFeedRepository.findByTenantIdOrderByIdAsc(
                tenant.getId(), PageRequest.of(0, 1)))
                .extracting(SubscriberFeed::getId)
                .containsExactly(first.getId());
        assertThat(subscriberFeedRepository.findByTenantIdOrderByIdAsc(
                tenant.getId(), PageRequest.of(1, 1)))
                .extracting(SubscriberFeed::getId)
                .containsExactly(second.getId());
    }

    private Tenant persistTenant(String slug) {
        Tenant tenant = new Tenant();
        tenant.setSlug(slug);
        tenant.setName(slug);
        tenant.setStatus(TenantStatus.ACTIVE);
        return entityManager.persist(stamp(tenant));
    }

    private User persistUser() {
        User user = new User();
        user.setEmail("subscriber@example.test");
        user.setName("Subscriber");
        return entityManager.persist(stamp(user));
    }

    private SubscriberFeed persistFeed(Tenant tenant, User user, String key) {
        SubscriberFeed feed = new SubscriberFeed();
        feed.setTenant(tenant);
        feed.setUser(user);
        feed.setTitle(key);
        feed.setFeedToken("token-" + key);
        feed.setFeedTokenHash("hash-" + key);
        return entityManager.persist(stamp(feed));
    }

    /** {@code @DataJpaTest} does not enable Spring Data auditing, so stamp the audit columns. */
    private static <T extends de.pnnit.directwerk.modules.core.entity.Auditable> T stamp(T entity) {
        Instant now = Instant.parse("2026-01-01T00:00:00Z");
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);
        return entity;
    }
}
