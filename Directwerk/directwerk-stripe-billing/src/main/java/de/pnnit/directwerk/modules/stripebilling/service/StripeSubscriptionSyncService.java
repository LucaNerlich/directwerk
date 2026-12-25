package de.pnnit.directwerk.modules.stripebilling.service;

import de.pnnit.directwerk.modules.content.TenantEntitlementsChangedEvent;
import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.core.repository.UserRepository;
import de.pnnit.directwerk.modules.stripebilling.exception.StripeSubscriptionRebindRefusedException;
import de.pnnit.directwerk.modules.subscription.entity.Subscription;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionProduct;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionSource;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus;
import de.pnnit.directwerk.modules.subscription.event.SubscriptionMembershipActivatedEvent;
import de.pnnit.directwerk.modules.subscription.repository.SubscriptionRepository;
import de.pnnit.directwerk.modules.subscription.service.SubscriptionProductService;
import java.time.Instant;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Applies Stripe webhook and checkout outcomes to {@link Subscription} rows. */
@Service
@Slf4j
public class StripeSubscriptionSyncService {

    private final SubscriptionRepository subscriptionRepository;
    private final SubscriptionProductService subscriptionProductService;
    private final UserRepository userRepository;
    private final TenantRepository tenantRepository;
    private final ApplicationEventPublisher eventPublisher;

    public StripeSubscriptionSyncService(
            SubscriptionRepository subscriptionRepository,
            SubscriptionProductService subscriptionProductService,
            UserRepository userRepository,
            TenantRepository tenantRepository,
            ApplicationEventPublisher eventPublisher
    ) {
        this.subscriptionRepository = subscriptionRepository;
        this.subscriptionProductService = subscriptionProductService;
        this.userRepository = userRepository;
        this.tenantRepository = tenantRepository;
        this.eventPublisher = eventPublisher;
    }

    // noRollbackFor: callers (webhook write TX) catch rebind-refuse and still commit the
    // processed-event insert, then cancel the orphan outside the TX (#944 review). Without this,
    // REQUIRED nested @Transactional marks the shared TX rollback-only before rethrowing.
    @Transactional(noRollbackFor = StripeSubscriptionRebindRefusedException.class)
    public Subscription upsertStripeSubscription(
            Long tenantId,
            Long userId,
            Long productId,
            String externalSubscriptionId,
            String stripeCustomerId,
            SubscriptionStatus status,
            Instant endsAt,
            String externalPaymentId
    ) {
        return upsertStripeSubscription(
                tenantId, userId, productId, externalSubscriptionId, stripeCustomerId,
                status, endsAt, externalPaymentId, false, false);
    }

    /**
     * @param reactivationLiveConfirmed the caller already confirmed with Stripe that a CANCELED row
     *     may be rewritten to ACTIVE (webhook reactivation guard)
     */
    @Transactional(noRollbackFor = StripeSubscriptionRebindRefusedException.class)
    public Subscription upsertStripeSubscription(
            Long tenantId,
            Long userId,
            Long productId,
            String externalSubscriptionId,
            String stripeCustomerId,
            SubscriptionStatus status,
            Instant endsAt,
            String externalPaymentId,
            boolean reactivationLiveConfirmed
    ) {
        return upsertStripeSubscription(
                tenantId, userId, productId, externalSubscriptionId, stripeCustomerId,
                status, endsAt, externalPaymentId, reactivationLiveConfirmed, false);
    }

    /**
     * @param oneTimeCheckout the event is a one-time checkout with no subscription id, so a reused
     *     row must drop its stale recurring id
     */
    @Transactional(noRollbackFor = StripeSubscriptionRebindRefusedException.class)
    public Subscription upsertStripeSubscription(
            Long tenantId,
            Long userId,
            Long productId,
            String externalSubscriptionId,
            String stripeCustomerId,
            SubscriptionStatus status,
            Instant endsAt,
            String externalPaymentId,
            boolean reactivationLiveConfirmed,
            boolean oneTimeCheckout
    ) {
        return upsertStripeSubscription(
                tenantId, userId, productId, externalSubscriptionId, stripeCustomerId,
                status, endsAt, externalPaymentId, reactivationLiveConfirmed, oneTimeCheckout, false);
    }

    /**
     * @param checkoutCompleted the event is a checkout completion, so a fresh purchase may
     *     rebind a one-time row instead of being refused as a late lifecycle event
     */
    @Transactional(noRollbackFor = StripeSubscriptionRebindRefusedException.class)
    public Subscription upsertStripeSubscription(
            Long tenantId,
            Long userId,
            Long productId,
            String externalSubscriptionId,
            String stripeCustomerId,
            SubscriptionStatus status,
            Instant endsAt,
            String externalPaymentId,
            boolean reactivationLiveConfirmed,
            boolean oneTimeCheckout,
            boolean checkoutCompleted
    ) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
        SubscriptionProduct product = subscriptionProductService.requireProduct(tenantId, productId);
        Subscription subscription = null;
        boolean isNew = false;
        if (externalSubscriptionId != null && !externalSubscriptionId.isBlank()) {
            subscription = subscriptionRepository
                    .findByTenantIdAndExternalSubscriptionIdForUpdate(tenantId, externalSubscriptionId)
                    .orElse(null);
        }
        if (subscription != null
                && isNonStripeGrant(subscription.getSource())
                && subscription.getStatus() != SubscriptionStatus.CANCELED) {
            // A manual or access-code grant keeps its source and status. A manual grant's
            // recorded Stripe id is only needed so a revoke can cancel it (#1027); a stale
            // event must not rewrite an access-code entitlement.
            return subscription;
        }
        if (subscription == null) {
            Subscription byUserAndProduct = subscriptionRepository
                    .findByTenantIdAndUserIdAndProductIdForUpdate(tenantId, userId, productId)
                    .orElse(null);
            if (byUserAndProduct != null
                    && byUserAndProduct.getSource() == SubscriptionSource.MANUAL
                    && byUserAndProduct.getStatus() == SubscriptionStatus.ACTIVE) {
                // Keep the manual grant, but record the Stripe relationship so later renewal /
                // cancellation / refund webhooks can find this row instead of no-opping.
                return recordExternalBillingOnManualGrant(
                        byUserAndProduct,
                        externalSubscriptionId,
                        stripeCustomerId,
                        externalPaymentId
                );
            }
            if (byUserAndProduct != null
                    && byUserAndProduct.getSource() == SubscriptionSource.ACCESS_CODE
                    && byUserAndProduct.getStatus() != SubscriptionStatus.CANCELED) {
                // A stale event still carries user/product metadata after the canceled Stripe
                // row was converted to an access-code grant; never overwrite that entitlement.
                log.warn(
                        "Refusing to overwrite access-code grant for subscription {}",
                        externalSubscriptionId);
                return byUserAndProduct;
            }
            if (byUserAndProduct != null) {
                subscription = byUserAndProduct;
            } else {
                subscription = newSubscription(tenantId, user, product);
                isNew = true;
            }
        }
        SubscriptionStatus previousStatus = subscription.getStatus();
        SubscriptionStatus incoming = status != null ? status : SubscriptionStatus.ACTIVE;
        if (previousStatus == SubscriptionStatus.CANCELED
                && incoming == SubscriptionStatus.ACTIVE
                && !reactivationLiveConfirmed
                && externalSubscriptionId != null
                && !externalSubscriptionId.isBlank()
                && externalSubscriptionId.equals(subscription.getExternalSubscriptionId())) {
            // #1025: the guard's live check and this write are not atomic. A delete that committed
            // in between leaves the locked row CANCELED; without a live confirmation, refuse.
            log.warn("Refusing to reactivate canceled subscription without live confirmation");
            return subscription;
        }
        if (isCanceledTerminalRewrite(previousStatus, incoming)) {
            return subscription;
        }
        if (!product.getId().equals(subscription.getProduct().getId())) {
            // The subscription row was found by its Stripe id, but the live price now maps to a
            // different product. Row identity is (tenant, user, product), so rewriting this row in
            // place collides with any historical row for the new product (#1395).
            Subscription target = subscriptionRepository
                    .findByTenantIdAndUserIdAndProductIdForUpdate(tenantId, userId, productId)
                    .orElse(null);
            if (target != null && target != subscription) {
                if (target.getStatus() == SubscriptionStatus.CANCELED) {
                    return mergeIntoProductRow(
                            tenantId,
                            user,
                            subscription,
                            target,
                            externalSubscriptionId,
                            stripeCustomerId,
                            status,
                            endsAt,
                            externalPaymentId);
                }
                // An open row already owns the new product. Rewriting either row would corrupt a
                // live subscription, so keep the current one. Error-level because this divergence
                // needs reconciliation: the source keeps the live Stripe id while the target
                // holds the local grant.
                log.error(
                        "Stripe subscription {} moved to product {} but local row {} already exists in status {}; reconcile manually",
                        externalSubscriptionId,
                        productId,
                        target.getId(),
                        target.getStatus());
                return subscription;
            }
        }
        boolean oneTimeRowOwned = (subscription.getExternalSubscriptionId() == null
                        || subscription.getExternalSubscriptionId().isBlank())
                && subscription.getExternalPaymentId() != null
                && !subscription.getExternalPaymentId().isBlank();
        if (oneTimeRowOwned
                && !checkoutCompleted
                && externalSubscriptionId != null
                && !externalSubscriptionId.isBlank()) {
            // A row cleared for a one-time purchase is not owned by any recurring subscription.
            // A late/retried event for an old subscription must not rebind it and inherit the
            // dead period, which would also defeat refund revocation (#1410 review).
            log.warn(
                    "Refusing to bind one-time row {} to subscription {}",
                    subscription.getId(),
                    externalSubscriptionId);
            return subscription;
        }
        if (externalSubscriptionId != null && !externalSubscriptionId.isBlank()) {
            // #534: row identity is (tenant, user, product) while Stripe's is the subscription id,
            // so a second checkout used to rebind this row to the new subscription and orphan the
            // old one (still billed, no local row left to cancel it). Refuse instead of rebinding.
            // #1011: check before any setter — the caller catches this refusal inside the
            // transaction, so mutations made before the throw were committed by dirty checking.
            String currentExternalId = subscription.getExternalSubscriptionId();
            // A CANCELED row is terminal at Stripe: the stored id is no longer billed, so a new
            // checkout for the same product may take the row over instead of paying into a void.
            boolean currentIdStillBillable = previousStatus != SubscriptionStatus.CANCELED;
            if (currentIdStillBillable
                    && currentExternalId != null
                    && !currentExternalId.isBlank()
                    && !currentExternalId.equals(externalSubscriptionId)) {
                // Leave the local row on the first Stripe id. Callers must cancel the refused
                // (orphan) subscription at Stripe and treat the webhook as processed.
                throw new StripeSubscriptionRebindRefusedException(
                        tenantId,
                        subscription.getId(),
                        currentExternalId,
                        externalSubscriptionId);
            }
        }
        subscription.setUser(user);
        subscription.setProduct(product);
        subscription.setSource(SubscriptionSource.STRIPE);
        subscription.setStatus(status != null ? status : SubscriptionStatus.ACTIVE);
        if (subscription.getStartedAt() == null) {
            subscription.setStartedAt(Instant.now());
        }
        subscription.setEndsAt(endsAt);
        if (externalSubscriptionId != null && !externalSubscriptionId.isBlank()) {
            subscription.setExternalSubscriptionId(externalSubscriptionId);
        } else if (oneTimeCheckout) {
            // Explicit one-time signal, not payment-id presence: a late recurring event that
            // happens to carry a payment id must not clear a live subscription id (#1410).
            subscription.setExternalSubscriptionId(null);
        }
        if (stripeCustomerId != null && !stripeCustomerId.isBlank()) {
            subscription.setStripeCustomerId(stripeCustomerId);
        }
        if (externalPaymentId != null && !externalPaymentId.isBlank()) {
            subscription.setExternalPaymentId(externalPaymentId);
        }
        subscription = subscriptionRepository.save(subscription);
        eventPublisher.publishEvent(new TenantEntitlementsChangedEvent(tenantId));
        // A new row defaults to ACTIVE, so status alone cannot distinguish first activation.
        if (subscription.getStatus() == SubscriptionStatus.ACTIVE
                && (isNew || previousStatus != SubscriptionStatus.ACTIVE)) {
            eventPublisher.publishEvent(new SubscriptionMembershipActivatedEvent(tenantId, user.getId()));
        }
        return subscription;
    }

    /**
     * Moves the Stripe identity and period onto an existing CANCELED row for the product the live
     * price now maps to, and terminates the old row. Keeps one row per (tenant, user, product) and
     * avoids the unique-constraint rollback that used to lose the webhook (#1395).
     */
    private Subscription mergeIntoProductRow(
            Long tenantId,
            User user,
            Subscription source,
            Subscription target,
            String externalSubscriptionId,
            String stripeCustomerId,
            SubscriptionStatus status,
            Instant endsAt,
            String externalPaymentId
    ) {
        // Terminate the old row and flush it BEFORE touching the target. saveAndFlush flushes the
        // whole persistence context; if the target is already dirty, Hibernate may emit its new
        // id first and hit uq_subscriptions_tenant_external (non-deferrable).
        source.setStatus(SubscriptionStatus.CANCELED);
        source.setExternalSubscriptionId(null);
        subscriptionRepository.saveAndFlush(source);

        SubscriptionStatus incoming = status != null ? status : SubscriptionStatus.ACTIVE;
        target.setUser(user);
        target.setSource(SubscriptionSource.STRIPE);
        target.setStatus(incoming);
        // Move the period start too; the historical row's start would report a months-long plan.
        target.setStartedAt(source.getStartedAt() != null ? source.getStartedAt() : Instant.now());
        target.setEndsAt(endsAt);
        if (externalSubscriptionId != null && !externalSubscriptionId.isBlank()) {
            target.setExternalSubscriptionId(externalSubscriptionId);
        }
        if (stripeCustomerId != null && !stripeCustomerId.isBlank()) {
            target.setStripeCustomerId(stripeCustomerId);
        }
        if (externalPaymentId != null && !externalPaymentId.isBlank()) {
            target.setExternalPaymentId(externalPaymentId);
        }
        Subscription saved = subscriptionRepository.save(target);
        eventPublisher.publishEvent(new TenantEntitlementsChangedEvent(tenantId));
        if (saved.getStatus() == SubscriptionStatus.ACTIVE) {
            eventPublisher.publishEvent(new SubscriptionMembershipActivatedEvent(tenantId, user.getId()));
        }
        return saved;
    }

    /**
     * Applies a terminal status by (user, product) when the row no longer carries the event's
     * Stripe id, e.g. a concurrent plan-change merge moved it. Never touches a row bound to a
     * different subscription, so a late event cannot cancel the new purchase (#1463 review).
     */
    @Transactional
    public void applyStatusByProductIfExternalIdMatches(
            Long tenantId,
            Long userId,
            Long productId,
            String externalSubscriptionId,
            SubscriptionStatus status,
            Instant endsAt
    ) {
        if (externalSubscriptionId == null || externalSubscriptionId.isBlank()) {
            return;
        }
        subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(tenantId, userId, productId)
                .filter(existing -> externalSubscriptionId.equals(existing.getExternalSubscriptionId()))
                // MANUAL and ACCESS_CODE grants must never have their status rewritten by a
                // lifecycle event (#1395 review).
                .filter(existing -> !isNonStripeGrant(existing.getSource()))
                .filter(existing -> existing.getStatus() != status)
                .filter(existing -> !isCanceledTerminalRewrite(existing.getStatus(), status))
                .ifPresent(existing -> {
                    existing.setStatus(status);
                    if (endsAt != null) {
                        existing.setEndsAt(endsAt);
                    }
                    subscriptionRepository.save(existing);
                    eventPublisher.publishEvent(new TenantEntitlementsChangedEvent(tenantId));
                });
    }

    @Transactional
    public void cancelStripeOneTimeByPaymentId(Long tenantId, String externalPaymentId) {
        if (externalPaymentId == null || externalPaymentId.isBlank()) {
            return;
        }
        subscriptionRepository.findByTenantIdAndExternalPaymentId(tenantId, externalPaymentId)
                .ifPresent(subscription -> {
                    if (subscription.getSource() != SubscriptionSource.STRIPE) {
                        return;
                    }
                    if (subscription.getExternalSubscriptionId() != null
                            && !subscription.getExternalSubscriptionId().isBlank()) {
                        return;
                    }
                    subscription.setStatus(SubscriptionStatus.CANCELED);
                    subscriptionRepository.save(subscription);
                    eventPublisher.publishEvent(new TenantEntitlementsChangedEvent(tenantId));
                });
    }

    @Transactional
    public void syncStripeSubscriptionByExternalId(
            Long tenantId,
            String externalSubscriptionId,
            SubscriptionStatus status,
            Instant endsAt
    ) {
        syncStripeSubscriptionByExternalId(tenantId, externalSubscriptionId, status, endsAt, false);
    }

    /**
     * @param reactivationLiveConfirmed the caller confirmed with Stripe that a CANCELED row may be
     *     rewritten to ACTIVE (webhook reactivation guard)
     */
    @Transactional
    public void syncStripeSubscriptionByExternalId(
            Long tenantId,
            String externalSubscriptionId,
            SubscriptionStatus status,
            Instant endsAt,
            boolean reactivationLiveConfirmed
    ) {
        subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(tenantId, externalSubscriptionId)
                .ifPresent(subscription -> {
                    if (isNonStripeGrant(subscription.getSource())) {
                        return;
                    }
                    if (isCanceledTerminalRewrite(subscription.getStatus(), status)) {
                        return;
                    }
                    if (subscription.getStatus() == SubscriptionStatus.CANCELED
                            && status == SubscriptionStatus.ACTIVE
                            && !reactivationLiveConfirmed) {
                        return;
                    }
                    subscription.setStatus(status);
                    if (endsAt != null) {
                        subscription.setEndsAt(endsAt);
                    }
                    subscriptionRepository.save(subscription);
                    eventPublisher.publishEvent(new TenantEntitlementsChangedEvent(tenantId));
                });
    }

    /**
     * Cancels a subscription only when the row is still open at the moment of the write.
     * <p>
     * The async-payment-failed webhook can race a retry's success event: reading the status
     * before the lock and writing CANCELED after lets the failure overwrite ACTIVE, and the
     * next invoice.paid refuses to repair a CANCELED row. Re-check under the row lock.
     *
     * @param tenantId tenant owning the subscription
     * @param externalSubscriptionId Stripe subscription id
     */
    @Transactional
    public void cancelIfOpen(Long tenantId, String externalSubscriptionId) {
        if (externalSubscriptionId == null || externalSubscriptionId.isBlank()) {
            return;
        }
        subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(tenantId, externalSubscriptionId)
                .ifPresent(subscription -> {
                    if (isNonStripeGrant(subscription.getSource())) {
                        return;
                    }
                    if (subscription.getStatus() != SubscriptionStatus.INCOMPLETE
                            && subscription.getStatus() != SubscriptionStatus.PAST_DUE) {
                        return;
                    }
                    subscription.setStatus(SubscriptionStatus.CANCELED);
                    subscriptionRepository.save(subscription);
                    eventPublisher.publishEvent(new TenantEntitlementsChangedEvent(tenantId));
                });
    }

    @Transactional
    public void markInvoicePaid(Long tenantId, String externalSubscriptionId, Instant endsAt) {
        if (externalSubscriptionId == null || externalSubscriptionId.isBlank()) {
            return;
        }
        subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(tenantId, externalSubscriptionId)
                .ifPresent(subscription -> {
                    if (subscription.getSource() != SubscriptionSource.STRIPE) {
                        return;
                    }
                    if (subscription.getStatus() != SubscriptionStatus.PAST_DUE
                            && subscription.getStatus() != SubscriptionStatus.INCOMPLETE) {
                        return;
                    }
                    subscription.setStatus(SubscriptionStatus.ACTIVE);
                    if (endsAt != null) {
                        subscription.setEndsAt(endsAt);
                    }
                    subscriptionRepository.save(subscription);
                    eventPublisher.publishEvent(new TenantEntitlementsChangedEvent(tenantId));
                    // Same first-ACTIVE publish as upsertStripeSubscription: delayed pay
                    // (checkout → INCOMPLETE, then invoice.paid) must still create the default feed.
                    Long userId = subscription.getUser() != null ? subscription.getUser().getId() : null;
                    if (userId != null) {
                        eventPublisher.publishEvent(
                                new SubscriptionMembershipActivatedEvent(tenantId, userId));
                    }
                });
    }

    /**
     * CANCELED is terminal against non-terminal rewrites (issue #306). A delayed or retried
     * non-terminal event — {@code customer.subscription.updated} or
     * {@code invoice.payment_failed} carrying past_due/incomplete — arriving after
     * {@code customer.subscription.deleted} must not rewrite a CANCELED row: a subsequently
     * delivered stale {@code invoice.paid} would then pass {@link #markInvoicePaid}'s
     * PAST_DUE/INCOMPLETE gate and resurrect the subscription.
     * <p>
     * ACTIVE is deliberately not blocked here: a fresh checkout may legitimately re-subscribe a
     * user whose previous row was canceled (the webhook layer separately gates a stale ACTIVE
     * behind its live-Stripe check).
     */
    private boolean isCanceledTerminalRewrite(SubscriptionStatus existing, SubscriptionStatus incoming) {
        if (existing != SubscriptionStatus.CANCELED
                || (incoming != SubscriptionStatus.PAST_DUE && incoming != SubscriptionStatus.INCOMPLETE)) {
            return false;
        }
        log.warn("Ignoring non-terminal status {} for canceled subscription", incoming);
        return true;
    }

    private Subscription recordExternalBillingOnManualGrant(
            Subscription manual,
            String externalSubscriptionId,
            String stripeCustomerId,
            String externalPaymentId
    ) {
        boolean changed = false;
        if (externalSubscriptionId != null && !externalSubscriptionId.isBlank()
                && !externalSubscriptionId.equals(manual.getExternalSubscriptionId())) {
            manual.setExternalSubscriptionId(externalSubscriptionId);
            changed = true;
        }
        if (stripeCustomerId != null && !stripeCustomerId.isBlank()
                && !stripeCustomerId.equals(manual.getStripeCustomerId())) {
            manual.setStripeCustomerId(stripeCustomerId);
            changed = true;
        }
        if (externalPaymentId != null && !externalPaymentId.isBlank()
                && !externalPaymentId.equals(manual.getExternalPaymentId())) {
            manual.setExternalPaymentId(externalPaymentId);
            changed = true;
        }
        return changed ? subscriptionRepository.save(manual) : manual;
    }

    private static boolean isNonStripeGrant(SubscriptionSource source) {
        return source == SubscriptionSource.MANUAL || source == SubscriptionSource.ACCESS_CODE;
    }

    private Subscription newSubscription(Long tenantId, User user, SubscriptionProduct product) {
        Subscription created = new Subscription();
        created.setTenant(tenantRepository.getReferenceById(tenantId));
        created.setUser(user);
        created.setProduct(product);
        return created;
    }
}
