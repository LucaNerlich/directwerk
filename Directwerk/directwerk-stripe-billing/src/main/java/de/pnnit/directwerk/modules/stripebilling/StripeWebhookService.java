package de.pnnit.directwerk.modules.stripebilling;

import de.pnnit.directwerk.modules.subscription.entity.Subscription;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionProduct;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus;
import de.pnnit.directwerk.modules.stripebilling.entity.TenantStripeAccount;
import de.pnnit.directwerk.modules.stripebilling.exception.StripeSignatureException;
import de.pnnit.directwerk.modules.stripebilling.exception.StripeSubscriptionRebindRefusedException;
import de.pnnit.directwerk.modules.stripebilling.repository.ProcessedWebhookEventRepository;
import de.pnnit.directwerk.modules.subscription.repository.SubscriptionProductRepository;
import de.pnnit.directwerk.modules.subscription.repository.SubscriptionRepository;
import de.pnnit.directwerk.modules.stripebilling.service.StripeSubscriptionSyncService;
import de.pnnit.directwerk.multitenancy.TenantContext;
import java.util.concurrent.atomic.AtomicReference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class StripeWebhookService {

    private static final Logger log = LoggerFactory.getLogger(StripeWebhookService.class);

    private final StripeOperations stripeOperations;
    private final StripeConnectService stripeConnectService;
    private final StripeSubscriptionSyncService stripeSubscriptionSyncService;
    private final SubscriptionProductRepository subscriptionProductRepository;
    private final ProcessedWebhookEventRepository processedWebhookEventRepository;
    private final SubscriptionRepository subscriptionRepository;
    private final PlatformTransactionManager transactionManager;

    public StripeWebhookService(
            StripeOperations stripeOperations,
            StripeConnectService stripeConnectService,
            StripeSubscriptionSyncService stripeSubscriptionSyncService,
            SubscriptionProductRepository subscriptionProductRepository,
            ProcessedWebhookEventRepository processedWebhookEventRepository,
            SubscriptionRepository subscriptionRepository,
            PlatformTransactionManager transactionManager
    ) {
        this.stripeOperations = stripeOperations;
        this.stripeConnectService = stripeConnectService;
        this.stripeSubscriptionSyncService = stripeSubscriptionSyncService;
        this.subscriptionProductRepository = subscriptionProductRepository;
        this.processedWebhookEventRepository = processedWebhookEventRepository;
        this.subscriptionRepository = subscriptionRepository;
        this.transactionManager = transactionManager;
    }

    public StripeOperations.StripeWebhookPayload parseAndValidate(String payload, String signature) {
        if (signature == null || signature.isBlank()) {
            throw new StripeSignatureException("Stripe-Signature header is required");
        }
        return stripeOperations.parseWebhook(payload, signature);
    }

    /**
     * Rejects a handled event whose data object could not be deserialized before it is enqueued,
     * so the HTTP request fails and Stripe retries instead of the queue dropping the event.
     * Unmapped/blank Connect accounts keep the existing ignore path in {@code applyEvent}.
     */
    public void rejectUndeserializedHandledEvent(StripeOperations.StripeWebhookPayload event) {
        if (resolveAccount(event) != null
                && !event.dataObjectDeserialized()
                && requiresEventData(event.type())) {
            throw undeserializedEvent(event);
        }
    }

    /**
     * Applies a signature-verified webhook event. Idempotent via {@code processed_webhook_events}.
     * Used by the HTTP controller (inline when the queue is off) and {@code StripeWebhookJobHandler}.
     *
     * <p>Deliberately not {@code @Transactional} (issue #745): any Stripe live-status lookup for the
     * canceled-row reactivation guard runs before the short write transaction opens, so a pooled
     * connection is never held across the HTTP round trip.</p>
     */
    public void applyParsedEvent(StripeOperations.StripeWebhookPayload event) {
        // Decide the reactivation skip before opening a transaction so retrieveSubscriptionStatus
        // cannot pin a Hikari connection (issue #745). null = guard does not apply; true = skip;
        // false = local row is canceled but Stripe still reports live — apply with a row lock.
        Boolean shouldSkipReactivation = resolveShouldSkipReactivation(event);
        // #944: a rebind refuse must keep the webhook marked processed (so the job does not
        // retry) and cancel the unbound Stripe subscription outside the write transaction.
        AtomicReference<StripeSubscriptionRebindRefusedException> refused = new AtomicReference<>();
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            try {
                applyParsedEventInTransaction(event, shouldSkipReactivation);
            } catch (StripeSubscriptionRebindRefusedException ex) {
                refused.set(ex);
            }
        });
        if (refused.get() != null) {
            try {
                cancelOrphanStripeSubscription(event, refused.get());
            } catch (RuntimeException cancelFailure) {
                // Cancel runs after the processed-event commit. If Stripe fails, drop the
                // marker so the next job attempt re-enters the refuse path and retries cancel
                // instead of insertIfAbsent==0 returning with refused unset.
                new TransactionTemplate(transactionManager).executeWithoutResult(status ->
                        processedWebhookEventRepository.deleteByEventId(event.eventId()));
                throw cancelFailure;
            }
        }
    }

    private void cancelOrphanStripeSubscription(
            StripeOperations.StripeWebhookPayload event,
            StripeSubscriptionRebindRefusedException refused
    ) {
        if (!stripeOperations.isConfigured()) {
            log.warn(
                    "Rebind refused for tenant {} subscription {}; Stripe not configured to cancel orphan {}",
                    refused.getTenantId(),
                    refused.getMessage(),
                    refused.getRefusedExternalSubscriptionId());
            return;
        }
        String accountId = event.connectedAccountId();
        if (accountId == null || accountId.isBlank()) {
            TenantStripeAccount account = stripeConnectService.findByTenantId(refused.getTenantId());
            accountId = account != null ? account.getStripeAccountId() : null;
        }
        if (accountId == null || accountId.isBlank()) {
            log.error(
                    "Rebind refused but no Stripe account to cancel orphan {} for tenant {}",
                    refused.getRefusedExternalSubscriptionId(),
                    refused.getTenantId());
            return;
        }
        log.warn(
                "Canceling orphan Stripe subscription {} after rebind refuse for tenant {}",
                refused.getRefusedExternalSubscriptionId(),
                refused.getTenantId());
        stripeOperations.cancelSubscription(accountId, refused.getRefusedExternalSubscriptionId());
    }

    private void applyParsedEventInTransaction(
            StripeOperations.StripeWebhookPayload event,
            Boolean shouldSkipReactivation
    ) {
        // Insert-first idempotency: the unique event_id constraint is enforced before any money
        // side effects, so a concurrent duplicate (Stripe retry after a timed-out first response)
        // aborts here instead of double-applying the event.
        if (processedWebhookEventRepository.insertIfAbsent(
                event.eventId(),
                event.type(),
                event.connectedAccountId()) == 0) {
            return;
        }
        Long previousTenantId = TenantContext.getTenantId();
        try {
            applyEvent(event, shouldSkipReactivation);
        } finally {
            if (previousTenantId == null) {
                TenantContext.clear();
            } else {
                TenantContext.setTenantId(previousTenantId);
            }
        }
    }

    private void applyEvent(
            StripeOperations.StripeWebhookPayload event,
            Boolean shouldSkipReactivation
    ) {
        if ("account.updated".equals(event.type())) {
            if (event.connectedAccountId() != null) {
                if (!event.dataObjectDeserialized()) {
                    // Without a deserialized Account the capability flags are all false; writing
                    // them would downgrade a live account. Treat as no change instead.
                    log.warn(
                            "Ignoring account.updated event {} with an un-deserializable data object",
                            event.eventId());
                    return;
                }
                stripeConnectService.applyAccountUpdate(
                        event.connectedAccountId(),
                        event.chargesEnabled(),
                        event.payoutsEnabled(),
                        event.detailsSubmitted()
                );
            }
            return;
        }
        TenantStripeAccount account = resolveAccount(event);
        if (account == null) {
            log.warn("Ignoring Stripe event type={} without a mapped Connect account", event.type());
            return;
        }
        if (!event.dataObjectDeserialized() && requiresEventData(event.type())) {
            // #1541: do not commit the processed marker for an event we could not deserialize,
            // or Stripe's retry would be suppressed and the event silently lost.
            throw undeserializedEvent(event);
        }
        Long tenantId = account.getTenant().getId();
        TenantContext.setTenantId(tenantId);
        if (!metadataTenantMatches(event, tenantId)) {
            log.warn("Ignoring Stripe event type={} event={} with mismatched tenant metadata",
                    event.type(), event.eventId());
            return;
        }

        switch (event.type()) {
            case "checkout.session.completed", "checkout.session.async_payment_succeeded" ->
                    applyCheckoutCompleted(tenantId, event, shouldSkipReactivation);
            case "customer.subscription.updated" ->
                    applySubscriptionSync(tenantId, event, shouldSkipReactivation);
            case "invoice.paid" -> applyInvoicePaid(tenantId, event);
            case "customer.subscription.deleted" -> applySubscriptionCanceled(tenantId, event);
            case "invoice.payment_failed" -> applyPaymentFailed(tenantId, event, shouldSkipReactivation);
            case "checkout.session.async_payment_failed" -> applyCheckoutAsyncPaymentFailed(tenantId, event);
            case "charge.refunded" -> applyChargeRefunded(tenantId, event);
            default -> log.info("Ignoring unhandled Stripe event type={}", event.type());
        }
    }

    private static boolean requiresEventData(String type) {
        return switch (type) {
            case "checkout.session.completed",
                    "checkout.session.async_payment_succeeded",
                    "checkout.session.async_payment_failed",
                    "customer.subscription.updated",
                    "customer.subscription.deleted",
                    "invoice.paid",
                    "invoice.payment_failed",
                    "charge.refunded" -> true;
            default -> false;
        };
    }

    private static IllegalStateException undeserializedEvent(StripeOperations.StripeWebhookPayload event) {
        return new IllegalStateException(
                "Stripe event " + event.eventId() + " type=" + event.type()
                        + " has an un-deserializable data object");
    }

    private TenantStripeAccount resolveAccount(StripeOperations.StripeWebhookPayload event) {
        if (event.connectedAccountId() == null || event.connectedAccountId().isBlank()) {
            return null;
        }
        return stripeConnectService.findByStripeAccountId(event.connectedAccountId());
    }

    private void applyCheckoutCompleted(
            Long tenantId,
            StripeOperations.StripeWebhookPayload event,
            Boolean shouldSkipReactivation
    ) {
        Long userId = parseLong(event.metadata().get("user_id"));
        Long productId = parseLong(event.metadata().get("product_id"));
        if (userId == null || productId == null) {
            log.warn("Ignoring checkout.session.completed without tenant metadata");
            return;
        }
        SubscriptionProduct product = subscriptionProductRepository.findByIdAndTenantId(productId, tenantId)
                .orElse(null);
        if (product == null) {
            log.warn("Ignoring checkout.session.completed for unknown product");
            return;
        }
        boolean hasSubscription = event.subscriptionId() != null && !event.subscriptionId().isBlank();
        // #1604: an unpaid one-time checkout has no subscription id, so no failure/expiry event
        // could close the open row. Wait for checkout.session.async_payment_succeeded instead.
        if (!isCheckoutPaid(event.paymentStatus()) && !hasSubscription) {
            return;
        }
        // Only grant ACTIVE once the session is actually settled. Delayed payment methods
        // (SEPA/debit) and incomplete subscriptions emit checkout.session.completed with
        // payment_status=unpaid and settle later via async_payment_succeeded / invoice.paid;
        // those stay INCOMPLETE until reconciled.
        SubscriptionStatus status;
        if (!isCheckoutPaid(event.paymentStatus())) {
            status = SubscriptionStatus.INCOMPLETE;
        } else {
            // The session does not carry a subscription status, so default to ACTIVE rather
            // than mapping a null status.
            status = event.stripeSubscriptionStatus() == null || event.stripeSubscriptionStatus().isBlank()
                    ? SubscriptionStatus.ACTIVE
                    : mapStripeStatus(event.stripeSubscriptionStatus());
            if (!hasSubscription) {
                status = SubscriptionStatus.ACTIVE;
            }
        }
        // #536: the same out-of-order guard as `customer.subscription.updated`. A delayed
        // `checkout.session.async_payment_succeeded` (SEPA settles days after checkout) or a
        // redelivery whose first attempt failed must not re-grant a locally CANCELED subscriber —
        // `customer.subscription.deleted` was already consumed and is idempotency-suppressed, so
        // nothing later would take the access away again.
        // #1540: run the guard for every mapped status, not only ACTIVE — a stale unpaid
        // checkout must not downgrade a settled ACTIVE row the prefetch decided to skip.
        if (applyReactivationGuard(
                tenantId,
                event,
                shouldSkipReactivation,
                "Skipping checkout-completed for guarded local row")) {
            return;
        }
        stripeSubscriptionSyncService.upsertStripeSubscription(
                tenantId,
                userId,
                productId,
                event.subscriptionId(),
                event.customerId(),
                status,
                event.currentPeriodEnd(),
                event.paymentIntentId(),
                status == SubscriptionStatus.ACTIVE && Boolean.FALSE.equals(shouldSkipReactivation),
                !hasSubscription,
                true
        );
    }

    private void applySubscriptionSync(
            Long tenantId,
            StripeOperations.StripeWebhookPayload event,
            Boolean shouldSkipReactivation
    ) {
        if (event.subscriptionId() == null || event.subscriptionId().isBlank()) {
            return;
        }
        Long userId = parseLong(event.metadata().get("user_id"));
        Long productId = parseLong(event.metadata().get("product_id"));
        if (event.stripePriceId() != null) {
            // Prefer the live Stripe price over checkout-time metadata: plan changes via the
            // customer portal or dashboard keep stale metadata on the subscription object, and
            // trusting it would over-grant after a downgrade. Unknown prices fall back to
            // metadata (or to external-id sync when metadata is absent).
            Long priceProductId = findProductIdByStripePrice(tenantId, event.stripePriceId());
            if (priceProductId != null) {
                if (productId != null && !productId.equals(priceProductId)) {
                    log.info("Subscription {} price maps to product {} (metadata product {} superseded)",
                            event.subscriptionId(), priceProductId, productId);
                }
                productId = priceProductId;
            }
        }
        SubscriptionStatus mappedStatus = mapStripeStatus(event.stripeSubscriptionStatus());
        if (userId == null || productId == null) {
            if (applyReactivationGuard(
                    tenantId,
                    event,
                    shouldSkipReactivation,
                    "Skipping stale sync for canceled local row")) {
                return;
            }
            stripeSubscriptionSyncService.syncStripeSubscriptionByExternalId(
                    tenantId,
                    event.subscriptionId(),
                    mappedStatus,
                    event.currentPeriodEnd(),
                    Boolean.FALSE.equals(shouldSkipReactivation)
            );
            return;
        }
        // Guard against out-of-order delivery: a stale/retried `updated` event
        // arriving after `deleted` must not resurrect paid entitlements. When
        // the local row is CANCELED, only apply ACTIVE if the subscription is
        // verifiably active at Stripe right now.
        if (applyReactivationGuard(
                tenantId,
                event,
                shouldSkipReactivation,
                "Skipping stale subscription.updated for canceled local row")) {
            return;
        }
        stripeSubscriptionSyncService.upsertStripeSubscription(
                tenantId,
                userId,
                productId,
                event.subscriptionId(),
                event.customerId(),
                mappedStatus,
                event.currentPeriodEnd(),
                event.paymentIntentId(),
                Boolean.FALSE.equals(shouldSkipReactivation)
        );
    }

    /**
     * A delayed payment method failed its first charge. Stripe's subscription stays
     * {@code incomplete} and becomes {@code incomplete_expired} later; locally CANCELing now lets the
     * customer start a fresh checkout instead of being blocked by the open-subscription guard.
     */
    private void applyCheckoutAsyncPaymentFailed(Long tenantId, StripeOperations.StripeWebhookPayload event) {
        if (event.subscriptionId() == null || event.subscriptionId().isBlank()) {
            return;
        }
        // Only an open (unsettled) row may be cancelled, and the check must run under the
        // row lock: a concurrent success event may have settled the row since the read.
        stripeSubscriptionSyncService.cancelIfOpen(tenantId, event.subscriptionId());
    }

    private void applySubscriptionCanceled(Long tenantId, StripeOperations.StripeWebhookPayload event) {
        if (event.subscriptionId() == null) {
            return;
        }
        stripeSubscriptionSyncService.syncStripeSubscriptionByExternalId(
                tenantId,
                event.subscriptionId(),
                SubscriptionStatus.CANCELED,
                event.currentPeriodEnd()
        );
        applyByProductFallback(tenantId, event, SubscriptionStatus.CANCELED);
    }

    private void applyByProductFallback(
            Long tenantId,
            StripeOperations.StripeWebhookPayload event,
            SubscriptionStatus status
    ) {
        Long userId = parseLong(event.metadata().get("user_id"));
        Long productId = parseLong(event.metadata().get("product_id"));
        if (userId == null || productId == null) {
            return;
        }
        stripeSubscriptionSyncService.applyStatusByProductIfExternalIdMatches(
                tenantId, userId, productId, event.subscriptionId(), status, event.currentPeriodEnd());
    }

    private void applyInvoicePaid(Long tenantId, StripeOperations.StripeWebhookPayload event) {
        if (event.subscriptionId() == null || event.subscriptionId().isBlank()) {
            return;
        }
        // An invoice.paid event confirms a payment and renews the period: overdue/incomplete
        // subscriptions move back to ACTIVE with the refreshed period end. Subscriptions that
        // are already active are untouched.
        stripeSubscriptionSyncService.markInvoicePaid(
                tenantId,
                event.subscriptionId(),
                event.currentPeriodEnd()
        );
    }

    private void applyChargeRefunded(Long tenantId, StripeOperations.StripeWebhookPayload event) {
        if (!event.fullyRefunded()) {
            return;
        }
        stripeSubscriptionSyncService.cancelStripeOneTimeByPaymentId(tenantId, event.paymentIntentId());
    }

    private void applyPaymentFailed(
            Long tenantId,
            StripeOperations.StripeWebhookPayload event,
            Boolean shouldSkipReactivation
    ) {
        if (event.subscriptionId() == null) {
            return;
        }
        if (applyReactivationGuard(
                tenantId,
                event,
                shouldSkipReactivation,
                "Skipping stale payment failure for a live subscription")) {
            return;
        }
        stripeSubscriptionSyncService.syncStripeSubscriptionByExternalId(
                tenantId,
                event.subscriptionId(),
                SubscriptionStatus.PAST_DUE,
                event.currentPeriodEnd()
        );
    }

    private Long findProductIdByStripePrice(Long tenantId, String stripePriceId) {
        return subscriptionProductRepository
                .findFirstByTenantIdAndStripePriceIdOrderByIdAsc(tenantId, stripePriceId)
                .map(SubscriptionProduct::getId)
                .orElse(null);
    }

    /**
     * Prefetches the reactivation-skip decision before any write transaction opens (issue #745).
     *
     * @return {@code null} when the guard does not apply; {@code true} to skip applying an ACTIVE
     *     event against a canceled local row; {@code false} when the local row is canceled but
     *     Stripe still reports the subscription live (caller must lock before upserting)
     */
    private Boolean resolveShouldSkipReactivation(StripeOperations.StripeWebhookPayload event) {
        if (!mayAttemptActiveReactivation(event)) {
            return null;
        }
        String externalSubscriptionId = event.subscriptionId();
        if (externalSubscriptionId == null || externalSubscriptionId.isBlank()) {
            return null;
        }
        TenantStripeAccount account = resolveAccount(event);
        if (account == null) {
            return null;
        }
        Long tenantId = account.getTenant().getId();
        SubscriptionStatus localStatus = subscriptionRepository
                .findByTenantIdAndExternalSubscriptionId(tenantId, externalSubscriptionId)
                .map(Subscription::getStatus)
                .orElse(null);
        if (localStatus == null) {
            return null;
        }
        SubscriptionStatus incoming = incomingStatus(event);
        if (incoming == null) {
            return null;
        }
        if (incoming != SubscriptionStatus.ACTIVE) {
            // Downgrade guard (#1026): a stale/retried past_due event must not revoke a row whose
            // live Stripe subscription is still active. HTTP runs outside any transaction.
            return localStatus == SubscriptionStatus.ACTIVE && isLiveActive(event);
        }
        if (localStatus != SubscriptionStatus.CANCELED) {
            return null;
        }
        // HTTP runs here — outside any transaction — so the connection pool is never pinned.
        return !isLiveActive(event);
    }

    private static boolean mayAttemptActiveReactivation(StripeOperations.StripeWebhookPayload event) {
        return switch (event.type()) {
            case "checkout.session.completed", "checkout.session.async_payment_succeeded" -> true;
            case "customer.subscription.updated" -> {
                SubscriptionStatus mapped = mapStripeStatus(event.stripeSubscriptionStatus());
                yield mapped == SubscriptionStatus.ACTIVE
                        || mapped == SubscriptionStatus.PAST_DUE
                        || mapped == SubscriptionStatus.INCOMPLETE;
            }
            case "invoice.payment_failed" -> true;
            default -> false;
        };
    }

    /** Incoming local status an event would write, used to pick the live-check direction. */
    private static SubscriptionStatus incomingStatus(StripeOperations.StripeWebhookPayload event) {
        return switch (event.type()) {
            case "checkout.session.completed", "checkout.session.async_payment_succeeded" ->
                    checkoutWouldGrantActive(event) ? SubscriptionStatus.ACTIVE : SubscriptionStatus.INCOMPLETE;
            case "customer.subscription.updated" -> mapStripeStatus(event.stripeSubscriptionStatus());
            case "invoice.payment_failed" -> SubscriptionStatus.PAST_DUE;
            default -> null;
        };
    }

    private static boolean checkoutWouldGrantActive(StripeOperations.StripeWebhookPayload event) {
        if (!isCheckoutPaid(event.paymentStatus())) {
            return false;
        }
        if (event.subscriptionId() == null || event.subscriptionId().isBlank()) {
            return true;
        }
        if (event.stripeSubscriptionStatus() == null || event.stripeSubscriptionStatus().isBlank()) {
            return true;
        }
        return mapStripeStatus(event.stripeSubscriptionStatus()) == SubscriptionStatus.ACTIVE;
    }

    /**
     * Applies the precomputed reactivation-skip decision inside the write transaction.
     *
     * <p>The live-status request already ran before this transaction opened (issue #745). When the
     * local row is canceled and Stripe confirmed it is still live, take the pessimistic row lock
     * here so a concurrent {@code customer.subscription.deleted} cannot commit between the check
     * and the upsert (issue #547).</p>
     *
     * @return {@code true} when the event must be ignored
     */
    private boolean applyReactivationGuard(
            Long tenantId,
            StripeOperations.StripeWebhookPayload event,
            Boolean shouldSkipReactivation,
            String skipMessage
    ) {
        String externalSubscriptionId = event.subscriptionId();
        if (externalSubscriptionId == null || externalSubscriptionId.isBlank()) {
            return false;
        }
        if (Boolean.TRUE.equals(shouldSkipReactivation)) {
            log.warn("{} (subscription={})", skipMessage, externalSubscriptionId);
            return true;
        }
        if (Boolean.FALSE.equals(shouldSkipReactivation)) {
            // Prefetch saw canceled + live: lock for the rest of this transaction.
            subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(
                    tenantId, externalSubscriptionId);
            return false;
        }
        // Guard did not apply at prefetch (no canceled local row). Re-check unlocked for a race
        // that canceled after prefetch: fail closed without calling Stripe inside the transaction.
        boolean locallyCanceled = subscriptionRepository
                .findByTenantIdAndExternalSubscriptionId(tenantId, externalSubscriptionId)
                .map(subscription -> subscription.getStatus() == SubscriptionStatus.CANCELED)
                .orElse(false);
        if (locallyCanceled) {
            log.warn("{} (subscription={})", skipMessage, externalSubscriptionId);
            return true;
        }
        return false;
    }

    private boolean isLiveActive(StripeOperations.StripeWebhookPayload event) {
        try {
            String liveStatus = stripeOperations.retrieveSubscriptionStatus(
                    event.connectedAccountId(),
                    event.subscriptionId());
            // `past_due` is not a reactivation state: the subscription is not currently in good
            // standing and must not re-grant entitlements.
            return "active".equals(liveStatus)
                    || "trialing".equals(liveStatus);
        } catch (RuntimeException ex) {
            log.warn(
                    "Live subscription lookup failed for canceled local row (subscription={}) — refusing reactivation",
                    event.subscriptionId(),
                    ex);
            // Fail closed: without live confirmation, do not reactivate.
            return false;
        }
    }

    private static boolean metadataTenantMatches(
            StripeOperations.StripeWebhookPayload event,
            Long tenantId
    ) {
        String metadataTenantId = event.metadata().get("tenant_id");
        if (metadataTenantId == null || metadataTenantId.isBlank()) {
            return true;
        }
        try {
            return tenantId.equals(Long.valueOf(metadataTenantId.trim()));
        } catch (NumberFormatException ex) {
            return false;
        }
    }

    private static SubscriptionStatus mapStripeStatus(String stripeStatus) {
        if (stripeStatus == null || stripeStatus.isBlank()) {
            return SubscriptionStatus.PAST_DUE;
        }
        return switch (stripeStatus) {
            case "active", "trialing" -> SubscriptionStatus.ACTIVE;
            case "past_due", "unpaid", "paused" -> SubscriptionStatus.PAST_DUE;
            case "incomplete" -> SubscriptionStatus.INCOMPLETE;
            // Stripe treats incomplete_expired as terminal and requires a new subscription.
            case "incomplete_expired" -> SubscriptionStatus.CANCELED;
            case "canceled" -> SubscriptionStatus.CANCELED;
            // Fail closed: unknown statuses never grant entitlements.
            default -> SubscriptionStatus.PAST_DUE;
        };
    }

    private static boolean isCheckoutPaid(String paymentStatus) {
        // `no_payment_required` covers zero-amount sessions and trials, which are settled.
        return "paid".equals(paymentStatus) || "no_payment_required".equals(paymentStatus);
    }

    private static Long parseLong(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return Long.valueOf(value);
        } catch (NumberFormatException ex) {
            return null;
        }
    }
}
