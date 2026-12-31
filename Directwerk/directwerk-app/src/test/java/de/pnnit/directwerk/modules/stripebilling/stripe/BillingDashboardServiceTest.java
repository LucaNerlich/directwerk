package de.pnnit.directwerk.modules.stripebilling.stripe;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.subscription.entity.Subscription;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionProduct;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionSource;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus;
import de.pnnit.directwerk.modules.stripebilling.BillingDashboardService;
import de.pnnit.directwerk.modules.stripebilling.StripeConnectService;
import de.pnnit.directwerk.modules.subscription.service.SubscriptionService;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * #1281: the dashboard maps the aggregated insights; the counts themselves are covered by
 * {@code SubscriptionRepositoryTest}.
 */
@ExtendWith(MockitoExtension.class)
class BillingDashboardServiceTest {

    @Mock
    private SubscriptionService subscriptionService;

    @Mock
    private StripeConnectService stripeConnectService;

    @Test
    void mapsAggregatedStatsAndMembershipRows() {
        Clock clock = Clock.fixed(Instant.parse("2026-08-13T12:00:00Z"), ZoneOffset.UTC);
        BillingDashboardService service = new BillingDashboardService(
                subscriptionService,
                stripeConnectService,
                clock
        );
        when(subscriptionService.billingInsights(
                eq(4L),
                eq(Instant.parse("2026-08-13T12:00:00Z")),
                eq(Instant.parse("2026-08-01T00:00:00Z")),
                eq(Instant.parse("2026-09-01T00:00:00Z")),
                eq(100),
                org.mockito.ArgumentMatchers.isNull()))
                .thenReturn(new SubscriptionService.BillingInsights(
                        2,
                        1,
                        1,
                        2,
                        2,
                        1,
                        1,
                        0,
                        4,
                        List.of(new SubscriptionService.CurrencyTotal("EUR", 990)),
                        List.of(
                                subscription(4L, 12L, SubscriptionStatus.PAST_DUE, SubscriptionSource.STRIPE, "2026-06-01T10:00:00Z"),
                                subscription(1L, 10L, SubscriptionStatus.ACTIVE, SubscriptionSource.STRIPE, "2026-08-02T10:00:00Z")
                        )
                ));
        when(stripeConnectService.status(4L)).thenReturn(new StripeConnectService.StripeStatusSnapshot(
                "CONNECTED",
                true,
                "ok",
                true,
                true,
                true
        ));

        BillingDashboardService.BillingDashboard dashboard = service.snapshot(4L);

        assertThat(dashboard.stats().activeSubscriptions()).isEqualTo(2);
        assertThat(dashboard.stats().activePaidSubscriptions()).isEqualTo(1);
        assertThat(dashboard.stats().activeGrantSubscriptions()).isEqualTo(1);
        assertThat(dashboard.stats().uniqueActiveMembers()).isEqualTo(2);
        assertThat(dashboard.stats().newThisMonth()).isEqualTo(2);
        assertThat(dashboard.stats().canceledThisMonth()).isEqualTo(1);
        assertThat(dashboard.stats().pastDueSubscriptions()).isEqualTo(1);
        assertThat(dashboard.stats().incompleteSubscriptions()).isEqualTo(0);
        assertThat(dashboard.stats().totalMemberships()).isEqualTo(4);
        assertThat(dashboard.stats().monthlyTotals()).containsExactly(
                new BillingDashboardService.MonthlyTotal("EUR", 990));
        // Deprecated v1 fields stay populated for a single currency.
        assertThat(dashboard.stats().estimatedMonthlyCents()).isEqualTo(990);
        assertThat(dashboard.stats().currency()).isEqualTo("EUR");
        assertThat(dashboard.stripe().status()).isEqualTo("CONNECTED");
        assertThat(dashboard.memberships()).extracting(BillingDashboardService.MembershipRow::status)
                .containsExactly("PAST_DUE", "ACTIVE");
    }

    @Test
    void keepsMonthlyTotalsPerCurrencyAndLeavesTheV1FieldsEmpty() {
        Clock clock = Clock.fixed(Instant.parse("2026-08-13T12:00:00Z"), ZoneOffset.UTC);
        BillingDashboardService service = new BillingDashboardService(
                subscriptionService,
                stripeConnectService,
                clock
        );
        when(subscriptionService.billingInsights(
                eq(4L),
                eq(Instant.parse("2026-08-13T12:00:00Z")),
                eq(Instant.parse("2026-08-01T00:00:00Z")),
                eq(Instant.parse("2026-09-01T00:00:00Z")),
                eq(100),
                org.mockito.ArgumentMatchers.isNull()))
                .thenReturn(new SubscriptionService.BillingInsights(
                        2,
                        2,
                        0,
                        2,
                        0,
                        0,
                        0,
                        0,
                        2,
                        List.of(
                                new SubscriptionService.CurrencyTotal("EUR", 990),
                                new SubscriptionService.CurrencyTotal("USD", 500)
                        ),
                        List.of()
                ));
        when(stripeConnectService.status(4L)).thenReturn(new StripeConnectService.StripeStatusSnapshot(
                "CONNECTED", true, "ok", true, true, true
        ));

        BillingDashboardService.BillingDashboard dashboard = service.snapshot(4L);

        assertThat(dashboard.stats().monthlyTotals()).containsExactlyInAnyOrder(
                new BillingDashboardService.MonthlyTotal("EUR", 990),
                new BillingDashboardService.MonthlyTotal("USD", 500)
        );
        assertThat(dashboard.stats().estimatedMonthlyCents()).isZero();
        assertThat(dashboard.stats().currency()).isNull();
    }

    private static Subscription subscription(
            Long id,
            Long userId,
            SubscriptionStatus status,
            SubscriptionSource source,
            String startedAt
    ) {
        User user = new User();
        user.setId(userId);
        user.setEmail("user" + userId + "@example.com");
        SubscriptionProduct product = new SubscriptionProduct();
        product.setId(id);
        product.setSlug("p" + id);
        product.setTitle("Product " + id);
        Subscription subscription = new Subscription();
        subscription.setId(id);
        subscription.setUser(user);
        subscription.setProduct(product);
        subscription.setStatus(status);
        subscription.setSource(source);
        subscription.setStartedAt(Instant.parse(startedAt));
        subscription.setUpdatedAt(Instant.parse(startedAt));
        return subscription;
    }
}
