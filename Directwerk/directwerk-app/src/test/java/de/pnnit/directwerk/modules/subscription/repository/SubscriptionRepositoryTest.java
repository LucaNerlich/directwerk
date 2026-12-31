package de.pnnit.directwerk.modules.subscription.repository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantStatus;
import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.subscription.entity.BillingInterval;
import de.pnnit.directwerk.modules.subscription.entity.Subscription;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionProduct;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionSource;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.ActiveProfiles;

/**
 * Issue #537: deactivating a product is catalog visibility only; an already-purchased ACTIVE
 * subscription must keep granting.
 */
@DataJpaTest
@ActiveProfiles("test")
class SubscriptionRepositoryTest {

    @Autowired
    private SubscriptionRepository subscriptionRepository;

    @Autowired
    private TestEntityManager entityManager;

    @Test
    void activeSubscriptionKeepsGrantingAfterItsProductIsDeactivated() {
        Tenant tenant = persistTenant();
        User user = persistUser();
        SubscriptionProduct product = persistProduct(tenant, false);
        persistSubscription(tenant, user, product, SubscriptionStatus.ACTIVE);
        entityManager.flush();
        entityManager.clear();

        assertThat(subscriptionRepository.findActiveWithProducts(tenant.getId(), user.getId(), SubscriptionStatus.ACTIVE))
                .extracting(subscription -> subscription.getProduct().getId())
                .containsExactly(product.getId());
    }

    @Test
    void listsOnlyTheRequestedTenantSourceAndRevocableStatusesNewestFirst() {
        Tenant alpha = persistTenant();
        Tenant beta = persistTenant("beta");
        User user = persistUser();
        Subscription first = persistSubscription(alpha, user,
                persistProduct(alpha, "active", true), SubscriptionStatus.ACTIVE, SubscriptionSource.MANUAL);
        Subscription second = persistSubscription(alpha, user,
                persistProduct(alpha, "past-due", true), SubscriptionStatus.PAST_DUE, SubscriptionSource.MANUAL);
        persistSubscription(alpha, user,
                persistProduct(alpha, "canceled", true), SubscriptionStatus.CANCELED, SubscriptionSource.MANUAL);
        persistSubscription(alpha, user,
                persistProduct(alpha, "stripe", true), SubscriptionStatus.ACTIVE, SubscriptionSource.STRIPE);
        persistSubscription(beta, user,
                persistProduct(beta, "other-tenant", true), SubscriptionStatus.ACTIVE, SubscriptionSource.MANUAL);
        entityManager.flush();
        entityManager.clear();

        List<Subscription> page = subscriptionRepository.findDetailedByTenantIdAndSource(
                alpha.getId(),
                SubscriptionSource.MANUAL,
                List.of(SubscriptionStatus.ACTIVE, SubscriptionStatus.PAST_DUE, SubscriptionStatus.INCOMPLETE),
                PageRequest.of(0, 10));

        assertThat(page).extracting(Subscription::getId)
                .containsExactly(second.getId(), first.getId());
        assertThat(subscriptionRepository.countByTenantIdAndSource(
                alpha.getId(),
                SubscriptionSource.MANUAL,
                List.of(SubscriptionStatus.ACTIVE, SubscriptionStatus.PAST_DUE, SubscriptionStatus.INCOMPLETE)))
                .isEqualTo(2);
    }

    @Test
    void cancelledSubscriptionNeverGrantsEvenForAnActiveProduct() {
        Tenant tenant = persistTenant();
        User user = persistUser();
        SubscriptionProduct product = persistProduct(tenant, true);
        persistSubscription(tenant, user, product, SubscriptionStatus.CANCELED);
        entityManager.flush();
        entityManager.clear();

        assertThat(subscriptionRepository.findActiveWithProducts(tenant.getId(), user.getId(), SubscriptionStatus.ACTIVE))
                .isEmpty();
    }

    @Test
    void aggregatesActiveCountsMembersAndMonthlyValueWithoutLoadingTheTable() {
        Tenant tenant = persistTenant();
        User first = persistUser();
        User second = persistUser("second@example.test");
        Instant now = Instant.parse("2026-08-13T12:00:00Z");

        subscription(tenant, first, persistPricedProduct(tenant, "monthly", 990, "EUR", BillingInterval.MONTH),
                SubscriptionSource.STRIPE, SubscriptionStatus.ACTIVE, "2026-08-01T10:00:00Z", now.plusSeconds(86_400));
        subscription(tenant, first, persistPricedProduct(tenant, "yearly", 1006, "EUR", BillingInterval.YEAR),
                SubscriptionSource.STRIPE, SubscriptionStatus.ACTIVE, "2026-07-01T10:00:00Z", null);
        subscription(tenant, second, persistPricedProduct(tenant, "usd", 500, "USD", BillingInterval.MONTH),
                SubscriptionSource.STRIPE, SubscriptionStatus.ACTIVE, "2026-06-01T10:00:00Z", null);
        subscription(tenant, second, persistPricedProduct(tenant, "grant", 990, "EUR", BillingInterval.MONTH),
                SubscriptionSource.MANUAL, SubscriptionStatus.ACTIVE, "2026-04-01T10:00:00Z", null);
        // ACTIVE but its period ended: grants nothing and must not count or add MRR.
        subscription(tenant, second, persistPricedProduct(tenant, "expired", 990, "EUR", BillingInterval.MONTH),
                SubscriptionSource.STRIPE, SubscriptionStatus.ACTIVE,
                "2025-01-01T10:00:00Z", Instant.parse("2026-08-01T00:00:00Z"));
        subscription(tenant, second,
                persistPricedProduct(tenant, "canceled", 990, "EUR", BillingInterval.MONTH),
                SubscriptionSource.STRIPE, SubscriptionStatus.CANCELED, "2025-02-01T10:00:00Z", null,
                Instant.parse("2026-08-05T09:00:00Z"));
        subscription(tenant, second, persistPricedProduct(tenant, "past-due", 990, "EUR", BillingInterval.MONTH),
                SubscriptionSource.STRIPE, SubscriptionStatus.PAST_DUE, "2025-03-01T10:00:00Z", null);
        entityManager.flush();
        entityManager.clear();

        assertThat(subscriptionRepository.countActiveBySource(tenant.getId(), now))
                .extracting(SubscriptionRepository.ActiveSourceCount::getSource,
                        SubscriptionRepository.ActiveSourceCount::getTotal)
                .containsExactlyInAnyOrder(
                        tuple(SubscriptionSource.STRIPE, 3L),
                        tuple(SubscriptionSource.MANUAL, 1L));
        assertThat(subscriptionRepository.countDistinctActiveMembers(tenant.getId(), now)).isEqualTo(2);
        assertThat(subscriptionRepository.countStartedBetween(
                tenant.getId(), Instant.parse("2026-08-01T00:00:00Z"), Instant.parse("2026-09-01T00:00:00Z")))
                .isEqualTo(1);
        // A wide window: the audit listener may re-stamp updated_at, so only the year is stable.
        assertThat(subscriptionRepository.countCanceledBetween(
                tenant.getId(), Instant.parse("2026-01-01T00:00:00Z"), Instant.parse("2027-01-01T00:00:00Z")))
                .isEqualTo(1);
        assertThat(subscriptionRepository.countCanceledBetween(
                tenant.getId(), Instant.parse("2025-01-01T00:00:00Z"), Instant.parse("2025-02-01T00:00:00Z")))
                .isZero();
        assertThat(subscriptionRepository.countByTenantIdAndStatus(tenant.getId(), SubscriptionStatus.PAST_DUE))
                .isEqualTo(1);
        assertThat(subscriptionRepository.countByTenantId(tenant.getId())).isEqualTo(7);
        assertThat(subscriptionRepository.monthlyTotalsByCurrency(tenant.getId(), now))
                .extracting(SubscriptionRepository.CurrencyMonthlyTotal::getCurrency,
                        SubscriptionRepository.CurrencyMonthlyTotal::getAmountCents)
                .containsExactlyInAnyOrder(tuple("EUR", 1074L), tuple("USD", 500L));
    }

    @Test
    void dashboardMembershipsOrderByStatusRankThenNewestStartAndStopAtThePageSize() {
        Tenant tenant = persistTenant();
        User user = persistUser();
        subscription(tenant, user, persistPricedProduct(tenant, "canceled", 100, "EUR", BillingInterval.MONTH),
                SubscriptionSource.STRIPE, SubscriptionStatus.CANCELED, "2026-08-04T10:00:00Z", null);
        subscription(tenant, user, persistPricedProduct(tenant, "active", 100, "EUR", BillingInterval.MONTH),
                SubscriptionSource.STRIPE, SubscriptionStatus.ACTIVE, "2026-08-03T10:00:00Z", null);
        subscription(tenant, user, persistPricedProduct(tenant, "incomplete", 100, "EUR", BillingInterval.MONTH),
                SubscriptionSource.STRIPE, SubscriptionStatus.INCOMPLETE, "2026-08-02T10:00:00Z", null);
        subscription(tenant, user, persistPricedProduct(tenant, "past-due", 100, "EUR", BillingInterval.MONTH),
                SubscriptionSource.STRIPE, SubscriptionStatus.PAST_DUE, "2026-08-01T10:00:00Z", null);
        entityManager.flush();
        entityManager.clear();

        assertThat(subscriptionRepository.findDashboardMemberships(
                tenant.getId(), "", PageRequest.of(0, 100)))
                .extracting(Subscription::getStatus)
                .containsExactly(
                        SubscriptionStatus.PAST_DUE,
                        SubscriptionStatus.INCOMPLETE,
                        SubscriptionStatus.ACTIVE,
                        SubscriptionStatus.CANCELED);
        assertThat(subscriptionRepository.findDashboardMemberships(
                tenant.getId(), "", PageRequest.of(0, 2)))
                .extracting(Subscription::getStatus)
                .containsExactly(SubscriptionStatus.PAST_DUE, SubscriptionStatus.INCOMPLETE);
    }

    @Test
    void dashboardMembershipsSearchByEmailOrProductTitle() {
        Tenant tenant = persistTenant();
        User alice = persistUser("alice@example.test");
        User bob = persistUser("bob@example.test");
        subscription(tenant, alice, persistPricedProduct(tenant, "gold", 100, "EUR", BillingInterval.MONTH),
                SubscriptionSource.STRIPE, SubscriptionStatus.ACTIVE, "2026-08-03T10:00:00Z", null);
        subscription(tenant, bob, persistPricedProduct(tenant, "silver", 100, "EUR", BillingInterval.MONTH),
                SubscriptionSource.MANUAL, SubscriptionStatus.ACTIVE, "2026-08-02T10:00:00Z", null);
        entityManager.flush();
        entityManager.clear();

        assertThat(subscriptionRepository.findDashboardMemberships(
                tenant.getId(), "alice", PageRequest.of(0, 100)))
                .extracting(subscription -> subscription.getUser().getEmail())
                .containsExactly("alice@example.test");
        assertThat(subscriptionRepository.findDashboardMemberships(
                tenant.getId(), "SILVER", PageRequest.of(0, 100)))
                .extracting(subscription -> subscription.getProduct().getTitle())
                .containsExactly("silver");
    }

    private Tenant persistTenant() {
        return persistTenant("alpha");
    }

    private Tenant persistTenant(String slug) {
        Tenant tenant = new Tenant();
        tenant.setSlug(slug);
        tenant.setName(slug);
        tenant.setStatus(TenantStatus.ACTIVE);
        return entityManager.persist(stamp(tenant));
    }

    private User persistUser() {
        return persistUser("subscriber@example.test");
    }

    private User persistUser(String email) {
        User user = new User();
        user.setEmail(email);
        user.setName("Subscriber");
        return entityManager.persist(stamp(user));
    }

    private SubscriptionProduct persistPricedProduct(
            Tenant tenant,
            String slug,
            int priceCents,
            String currency,
            BillingInterval interval
    ) {
        SubscriptionProduct product = new SubscriptionProduct();
        product.setTenant(tenant);
        product.setSlug(slug);
        product.setTitle(slug);
        product.setSortOrder(1);
        product.setActive(true);
        product.setPriceCents(priceCents);
        product.setCurrency(currency);
        product.setBillingInterval(interval);
        return entityManager.persist(stamp(product));
    }

    private Subscription subscription(
            Tenant tenant,
            User user,
            SubscriptionProduct product,
            SubscriptionSource source,
            SubscriptionStatus status,
            String startedAt,
            Instant endsAt
    ) {
        return subscription(tenant, user, product, source, status, startedAt, endsAt, null);
    }

    /** {@code updatedAt} is set before persisting: a post-persist change is not flushed reliably. */
    private Subscription subscription(
            Tenant tenant,
            User user,
            SubscriptionProduct product,
            SubscriptionSource source,
            SubscriptionStatus status,
            String startedAt,
            Instant endsAt,
            Instant updatedAt
    ) {
        Subscription subscription = new Subscription();
        subscription.setTenant(tenant);
        subscription.setUser(user);
        subscription.setProduct(product);
        subscription.setSource(source);
        subscription.setStatus(status);
        subscription.setStartedAt(Instant.parse(startedAt));
        subscription.setEndsAt(endsAt);
        stamp(subscription);
        if (updatedAt != null) {
            subscription.setUpdatedAt(updatedAt);
        }
        return entityManager.persist(subscription);
    }

    private SubscriptionProduct persistProduct(Tenant tenant, boolean active) {
        SubscriptionProduct product = new SubscriptionProduct();
        product.setTenant(tenant);
        product.setSlug("supporter-" + active);
        product.setTitle("Supporter");
        product.setSortOrder(1);
        product.setActive(active);
        return entityManager.persist(stamp(product));
    }

    /** {@code @DataJpaTest} does not enable Spring Data auditing, so stamp the audit columns. */
    private static <T extends de.pnnit.directwerk.modules.core.entity.Auditable> T stamp(T entity) {
        Instant now = Instant.parse("2026-01-01T00:00:00Z");
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);
        return entity;
    }

    private void persistSubscription(
            Tenant tenant,
            User user,
            SubscriptionProduct product,
            SubscriptionStatus status
    ) {
        persistSubscription(tenant, user, product, status, SubscriptionSource.MANUAL);
    }

    private Subscription persistSubscription(
            Tenant tenant,
            User user,
            SubscriptionProduct product,
            SubscriptionStatus status,
            SubscriptionSource source
    ) {
        Subscription subscription = new Subscription();
        subscription.setTenant(tenant);
        subscription.setUser(user);
        subscription.setProduct(product);
        subscription.setStatus(status);
        subscription.setSource(source);
        subscription.setStartedAt(Instant.parse("2026-01-01T00:00:00Z"));
        return entityManager.persist(stamp(subscription));
    }

    private SubscriptionProduct persistProduct(Tenant tenant, String slug, boolean active) {
        SubscriptionProduct product = new SubscriptionProduct();
        product.setTenant(tenant);
        product.setSlug(slug);
        product.setTitle(slug);
        product.setSortOrder(1);
        product.setActive(active);
        return entityManager.persist(stamp(product));
    }
}
