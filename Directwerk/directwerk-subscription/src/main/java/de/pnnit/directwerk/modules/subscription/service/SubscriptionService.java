package de.pnnit.directwerk.modules.subscription.service;

import de.pnnit.directwerk.modules.core.FeatureModuleKeys;
import de.pnnit.directwerk.modules.core.entity.MembershipStatus;
import de.pnnit.directwerk.modules.core.entity.TenantMembership;
import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.core.RequiresModule;
import de.pnnit.directwerk.modules.core.repository.TenantMembershipRepository;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.core.repository.UserRepository;
import de.pnnit.directwerk.modules.core.util.EmailNormalizer;
import de.pnnit.directwerk.modules.core.util.OffsetLimitPageRequest;
import de.pnnit.directwerk.modules.content.TenantEntitlementsChangedEvent;
import de.pnnit.directwerk.modules.subscription.billing.ExternalSubscriptionBillingGateway;
import de.pnnit.directwerk.modules.subscription.entity.Subscription;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionProduct;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionSource;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus;
import de.pnnit.directwerk.modules.subscription.event.SubscriptionMembershipActivatedEvent;
import de.pnnit.directwerk.modules.subscription.exception.SubscriptionNotFoundException;
import de.pnnit.directwerk.modules.subscription.repository.SubscriptionRepository;
import java.time.Instant;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@RequiresModule(FeatureModuleKeys.SUBSCRIPTION)
public class SubscriptionService {

    /** Statuses the grants view can still revoke (#893); the API filters on these. */
    private static final List<SubscriptionStatus> REVOCABLE_GRANT_STATUSES = List.of(
            SubscriptionStatus.ACTIVE,
            SubscriptionStatus.PAST_DUE,
            SubscriptionStatus.INCOMPLETE
    );

    private final SubscriptionRepository subscriptionRepository;
    private final SubscriptionProductService subscriptionProductService;
    private final UserRepository userRepository;
    private final TenantMembershipRepository tenantMembershipRepository;
    private final TenantRepository tenantRepository;
    private final ApplicationEventPublisher eventPublisher;
    private final ObjectProvider<ExternalSubscriptionBillingGateway> externalBillingGateway;
    private final SubscriptionRevocationWriter subscriptionRevocationWriter;

    @Transactional(readOnly = true)
    public List<Subscription> listSubscriptionsForUser(Long tenantId, Long userId) {
        return subscriptionRepository.findByTenantIdAndUserId(tenantId, userId);
    }

    /**
     * Aggregated billing dashboard data (#1281): counts, distinct members, per-currency monthly
     * value and only the requested membership rows, so a dashboard view no longer materialises
     * the tenant's whole subscription table plus joins in Java.
     */
    @Transactional(readOnly = true)
    public BillingInsights billingInsights(
            Long tenantId,
            Instant now,
            Instant monthStart,
            Instant nextMonthStart,
            int membershipLimit
    ) {
        return billingInsights(tenantId, now, monthStart, nextMonthStart, membershipLimit, null);
    }

    @Transactional(readOnly = true)
    public BillingInsights billingInsights(
            Long tenantId,
            Instant now,
            Instant monthStart,
            Instant nextMonthStart,
            int membershipLimit,
            String q
    ) {
        long paid = 0;
        long active = 0;
        for (SubscriptionRepository.ActiveSourceCount row : subscriptionRepository.countActiveBySource(tenantId, now)) {
            active += row.getTotal();
            if (row.getSource() == SubscriptionSource.STRIPE) {
                paid += row.getTotal();
            }
        }
        List<CurrencyTotal> monthlyTotals = subscriptionRepository.monthlyTotalsByCurrency(tenantId, now).stream()
                .map(row -> new CurrencyTotal(row.getCurrency(), row.getAmountCents()))
                .toList();
        return new BillingInsights(
                active,
                paid,
                active - paid,
                subscriptionRepository.countDistinctActiveMembers(tenantId, now),
                subscriptionRepository.countStartedBetween(tenantId, monthStart, nextMonthStart),
                subscriptionRepository.countCanceledBetween(tenantId, monthStart, nextMonthStart),
                subscriptionRepository.countByTenantIdAndStatus(tenantId, SubscriptionStatus.PAST_DUE),
                subscriptionRepository.countByTenantIdAndStatus(tenantId, SubscriptionStatus.INCOMPLETE),
                subscriptionRepository.countByTenantId(tenantId),
                monthlyTotals,
                subscriptionRepository.findDashboardMemberships(
                        tenantId,
                        dashboardSearchFilter(q),
                        OffsetLimitPageRequest.of(membershipLimit, 0)
                )
        );
    }

    private static String dashboardSearchFilter(String q) {
        if (q == null) {
            return "";
        }
        String needle = q.trim();
        if (needle.isEmpty()) {
            return "";
        }
        return needle.replace("!", "!!").replace("%", "!%").replace("_", "!_");
    }

    public record BillingInsights(
            long activeSubscriptions,
            long activePaidSubscriptions,
            long activeGrantSubscriptions,
            long uniqueActiveMembers,
            long newThisMonth,
            long canceledThisMonth,
            long pastDueSubscriptions,
            long incompleteSubscriptions,
            long totalMemberships,
            List<CurrencyTotal> monthlyTotals,
            List<Subscription> memberships
    ) {
    }

    /** Monthly recurring value in minor units, kept per currency (#1075). */
    public record CurrencyTotal(String currency, long amountCents) {
    }

    /**
     * One page of the tenant's subscriptions of a billing source, for the studio grants list
     * (#893): the manual-grant view no longer walks the whole subscriber directory. Only rows
     * the grants view can act on are returned, so a page is never emptied by the client filter.
     */
    @Transactional(readOnly = true)
    public List<Subscription> listSubscriptionsBySource(
            Long tenantId,
            SubscriptionSource source,
            int page,
            int size
    ) {
        long offset = (long) page * size;
        if (offset > Integer.MAX_VALUE) {
            return List.of();
        }
        return subscriptionRepository.findDetailedByTenantIdAndSource(
                tenantId,
                source,
                REVOCABLE_GRANT_STATUSES,
                OffsetLimitPageRequest.of(size, (int) offset)
        );
    }

    @Transactional(readOnly = true)
    public long countSubscriptionsBySource(Long tenantId, SubscriptionSource source) {
        return subscriptionRepository.countByTenantIdAndSource(
                tenantId,
                source,
                REVOCABLE_GRANT_STATUSES
        );
    }

    @Transactional
    public Subscription grantManualSubscription(Long tenantId, String email, Long productId) {
        String normalizedEmail = normalizeEmail(email);
        User user = userRepository.findByEmailIgnoreCase(normalizedEmail)
                .orElseThrow(() -> new IllegalArgumentException("User not found for tenant: " + normalizedEmail));

        TenantMembership membership = tenantMembershipRepository.findByUserIdAndTenantId(user.getId(), tenantId)
                .orElseThrow(() -> new IllegalArgumentException("User is not a member of this tenant"));
        if (membership.getStatus() != MembershipStatus.ACTIVE) {
            throw new IllegalArgumentException("User membership is not active");
        }

        SubscriptionProduct product = subscriptionProductService.requireProduct(tenantId, productId);
        if (!product.isActive()) {
            throw new IllegalArgumentException("Subscription product is not active");
        }

        Subscription existing = subscriptionRepository
                .findByTenantIdAndUserIdAndProductIdForUpdate(tenantId, user.getId(), productId)
                .orElse(null);
        if (existing != null) {
            if (existing.getSource() == SubscriptionSource.STRIPE
                    && existing.getStatus() == SubscriptionStatus.ACTIVE) {
                throw new IllegalArgumentException(
                        "User already has an active Stripe subscription for this product; revoke it before granting manual access");
            }
            // Live Stripe ids may sit on MANUAL rows after checkout/webhook helpers
            // (recordExternalBillingOnManualGrant). Clearing them while Stripe still bills
            // orphans the provider subscription — refuse regardless of source.
            if (hasStripeIdentifiers(existing)
                    && existing.getStatus() != SubscriptionStatus.CANCELED) {
                throw new IllegalArgumentException(
                        "User has a Stripe billing relationship for this product; cancel it before granting manual access");
            }
            // Safe to clear only when converting a terminal CANCELED row.
            if (existing.getStatus() == SubscriptionStatus.CANCELED) {
                existing.setExternalSubscriptionId(null);
                existing.setExternalPaymentId(null);
            }
        }

        Subscription subscription = existing != null
                ? existing
                : newManualSubscription(tenantId, user, product);

        subscription.setStatus(SubscriptionStatus.ACTIVE);
        subscription.setStartedAt(Instant.now());
        subscription.setEndsAt(null);
        subscription.setSource(SubscriptionSource.MANUAL);
        subscription = subscriptionRepository.save(subscription);
        eventPublisher.publishEvent(new TenantEntitlementsChangedEvent(tenantId));
        eventPublisher.publishEvent(new SubscriptionMembershipActivatedEvent(tenantId, user.getId()));
        return subscriptionRepository.findDetailedByIdAndTenantId(subscription.getId(), tenantId)
                .orElse(subscription);
    }

    private Subscription newManualSubscription(Long tenantId, User user, SubscriptionProduct product) {
        Subscription created = new Subscription();
        created.setTenant(tenantRepository.getReferenceById(tenantId));
        created.setUser(user);
        created.setProduct(product);
        created.setSource(SubscriptionSource.MANUAL);
        return created;
    }

    // Deliberately not @Transactional (issue #547): the provider cancellation is an HTTP call
    // (SDK retries and timeouts included) and must not hold a pooled connection. The local status
    // write, the entitlement event and the re-read live in SubscriptionRevocationWriter's short
    // transaction, so DB and provider work never overlap.
    public Subscription revokeSubscription(Long tenantId, Long subscriptionId) {
        Subscription subscription = subscriptionRepository.findByIdAndTenantId(subscriptionId, tenantId)
                .orElseThrow(() -> new SubscriptionNotFoundException(subscriptionId));
        externalBillingGateway.ifAvailable(
                gateway -> gateway.cancelExternalSubscriptionIfNeeded(tenantId, subscription)
        );
        return subscriptionRevocationWriter.markRevoked(tenantId, subscriptionId);
    }

    private static boolean hasStripeIdentifiers(Subscription subscription) {
        return hasText(subscription.getExternalSubscriptionId())
                || hasText(subscription.getExternalPaymentId());
    }

    private static boolean hasText(String value) {
        return value != null && !value.isBlank();
    }

    private String normalizeEmail(String email) {
        String normalized = EmailNormalizer.normalize(email);
        if (!normalized.contains("@") || normalized.startsWith("@") || normalized.endsWith("@")) {
            throw new IllegalArgumentException("Email format is invalid");
        }
        return normalized;
    }
}
