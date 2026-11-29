package de.pnnit.directwerk.modules.stripebilling;

import de.pnnit.directwerk.modules.core.RequiresModule;
import de.pnnit.directwerk.modules.subscription.SubscriptionModule;
import de.pnnit.directwerk.modules.subscription.entity.Subscription;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionProduct;
import de.pnnit.directwerk.modules.subscription.service.SubscriptionService;
import java.time.Clock;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BillingDashboardService {

    private static final int MEMBERSHIP_LIMIT = 100;

    private final SubscriptionService subscriptionService;
    private final StripeConnectService stripeConnectService;
    private final Clock clock;

    public BillingDashboardService(
            SubscriptionService subscriptionService,
            StripeConnectService stripeConnectService,
            Clock clock
    ) {
        this.subscriptionService = subscriptionService;
        this.stripeConnectService = stripeConnectService;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    @RequiresModule(SubscriptionModule.MODULE_KEY)
    public BillingDashboard snapshot(Long tenantId) {
        YearMonth month = YearMonth.now(clock.withZone(ZoneOffset.UTC));
        Instant monthStart = month.atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC);
        Instant nextMonthStart = month.plusMonths(1).atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC);
        Instant now = clock.instant();

        // #1281: counts and MRR are aggregated in SQL; only the membership rows are loaded.
        SubscriptionService.BillingInsights insights = subscriptionService.billingInsights(
                tenantId,
                now,
                monthStart,
                nextMonthStart,
                MEMBERSHIP_LIMIT
        );

        List<MonthlyTotal> monthlyTotals = insights.monthlyTotals().stream()
                .map(total -> new MonthlyTotal(total.currency(), Math.toIntExact(total.amountCents())))
                .toList();
        // Deprecated v1 fields: kept for existing clients, meaningful only for a single currency.
        MonthlyTotal single = monthlyTotals.size() == 1 ? monthlyTotals.getFirst() : null;
        List<MembershipRow> memberships = insights.memberships().stream()
                .map(this::toRow)
                .toList();

        return new BillingDashboard(
                stripeConnectService.status(tenantId),
                new BillingStats(
                        insights.activeSubscriptions(),
                        insights.activePaidSubscriptions(),
                        insights.activeGrantSubscriptions(),
                        insights.uniqueActiveMembers(),
                        insights.newThisMonth(),
                        insights.canceledThisMonth(),
                        insights.pastDueSubscriptions(),
                        insights.incompleteSubscriptions(),
                        insights.totalMemberships(),
                        monthlyTotals,
                        single == null ? 0 : single.amountCents(),
                        single == null ? null : single.currency()
                ),
                memberships
        );
    }

    private MembershipRow toRow(Subscription subscription) {
        SubscriptionProduct product = subscription.getProduct();
        return new MembershipRow(
                subscription.getId(),
                subscription.getUser().getId(),
                subscription.getUser().getEmail(),
                product.getId(),
                product.getSlug(),
                product.getTitle(),
                subscription.getStatus().name(),
                subscription.getSource().name(),
                subscription.getStartedAt(),
                subscription.getEndsAt(),
                subscription.getExternalSubscriptionId()
        );
    }

    public record BillingDashboard(
            StripeConnectService.StripeStatusSnapshot stripe,
            BillingStats stats,
            List<MembershipRow> memberships
    ) {
    }

    public record BillingStats(
            long activeSubscriptions,
            long activePaidSubscriptions,
            long activeGrantSubscriptions,
            long uniqueActiveMembers,
            long newThisMonth,
            long canceledThisMonth,
            long pastDueSubscriptions,
            long incompleteSubscriptions,
            long totalMemberships,
            List<MonthlyTotal> monthlyTotals,
            // Deprecated v1 fields, kept for existing clients: meaningful only for one currency.
            @Deprecated int estimatedMonthlyCents,
            @Deprecated String currency
    ) {
    }

    /** Estimated monthly recurring value, kept per currency — minor units never mix (#1075). */
    public record MonthlyTotal(String currency, int amountCents) {
    }

    public record MembershipRow(
            Long id,
            Long userId,
            String email,
            Long productId,
            String productSlug,
            String productTitle,
            String status,
            String source,
            Instant startedAt,
            Instant endsAt,
            String externalSubscriptionId
    ) {
    }
}
