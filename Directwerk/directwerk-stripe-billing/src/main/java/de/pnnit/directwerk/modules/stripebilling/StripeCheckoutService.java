package de.pnnit.directwerk.modules.stripebilling;

import de.pnnit.directwerk.modules.core.RequiresModule;
import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.core.repository.UserRepository;
import de.pnnit.directwerk.modules.stripebilling.entity.StripeCustomer;
import de.pnnit.directwerk.modules.subscription.entity.Subscription;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionProduct;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionSource;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus;
import de.pnnit.directwerk.modules.subscription.repository.SubscriptionRepository;
import de.pnnit.directwerk.modules.stripebilling.entity.TenantStripeAccount;
import de.pnnit.directwerk.modules.stripebilling.exception.StripeNotConfiguredException;
import de.pnnit.directwerk.modules.stripebilling.repository.StripeCustomerRepository;
import de.pnnit.directwerk.modules.subscription.service.SubscriptionProductService;
import java.time.Instant;
import java.util.UUID;
import java.util.Map;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class StripeCheckoutService {

    private final StripeOperations stripeOperations;
    private final StripeConnectService stripeConnectService;
    private final StripeCatalogSyncService stripeCatalogSyncService;
    private final SubscriptionProductService subscriptionProductService;
    private final SubscriptionRepository subscriptionRepository;
    private final StripeCustomerRepository stripeCustomerRepository;
    private final TenantRepository tenantRepository;
    private final UserRepository userRepository;
    private final BillingRedirectUrlValidator redirectUrlValidator;
    private final PlatformTransactionManager transactionManager;

    public StripeCheckoutService(
            StripeOperations stripeOperations,
            StripeConnectService stripeConnectService,
            StripeCatalogSyncService stripeCatalogSyncService,
            SubscriptionProductService subscriptionProductService,
            SubscriptionRepository subscriptionRepository,
            StripeCustomerRepository stripeCustomerRepository,
            TenantRepository tenantRepository,
            UserRepository userRepository,
            BillingRedirectUrlValidator redirectUrlValidator,
            PlatformTransactionManager transactionManager
    ) {
        this.stripeOperations = stripeOperations;
        this.stripeConnectService = stripeConnectService;
        this.stripeCatalogSyncService = stripeCatalogSyncService;
        this.subscriptionProductService = subscriptionProductService;
        this.subscriptionRepository = subscriptionRepository;
        this.stripeCustomerRepository = stripeCustomerRepository;
        this.tenantRepository = tenantRepository;
        this.userRepository = userRepository;
        this.redirectUrlValidator = redirectUrlValidator;
        this.transactionManager = transactionManager;
    }

    // Deliberately not @Transactional: this method spans up to three remote Stripe HTTP
    // calls (account refresh, customer creation, session creation). Holding a pooled DB
    // connection across them exhausts Hikari under concurrent checkout load. Each
    // collaborator (requireChargeableAccount, syncProduct, repository saves) opens its
    // own short transaction instead.
    @RequiresModule(StripeBillingModule.KEY)
    public String createCheckoutSession(
            Long tenantId,
            Long userId,
            String productSlug,
            String successUrl,
            String cancelUrl
    ) {
        return createCheckoutSession(tenantId, userId, productSlug, successUrl, cancelUrl, null);
    }

    /**
     * @param checkoutIntent client-generated token that stays stable across retries of the same
     *     checkout intent, so a double click collapses to one Stripe session (#1397)
     */
    @RequiresModule(StripeBillingModule.KEY)
    public String createCheckoutSession(
            Long tenantId,
            Long userId,
            String productSlug,
            String successUrl,
            String cancelUrl,
            String checkoutIntent
    ) {
        if (!stripeOperations.isConfigured()) {
            throw new StripeNotConfiguredException(
                    "Stripe checkout is not implemented yet for product=" + productSlug
            );
        }
        SubscriptionProduct product = subscriptionProductService.requireProductBySlug(tenantId, productSlug);
        if (!product.isActive()) {
            throw new IllegalArgumentException("Subscription product is not active");
        }
        if (product.getPriceCents() == null || product.getPriceCents() <= 0) {
            throw new IllegalArgumentException("Product is not priced for checkout");
        }
        // #534 / #944: lock the (tenant, user, product) row so an existing open subscription
        // blocks a second checkout. On a first checkout there is no row to lock; the intent-based
        // idempotency key below covers concurrent POSTs. Keep the lock in a short transaction —
        // do not hold it across Stripe HTTP.
        TenantStripeAccount account = stripeConnectService.requireChargeableAccount(tenantId);
        closeExpiredOrRefuse(tenantId, userId, product.getId(), account.getStripeAccountId());
        if (product.getStripePriceId() == null || product.getStripePriceId().isBlank()) {
            product = stripeCatalogSyncService.syncProduct(tenantId, product.getId());
        }
        String safeSuccess = resolveRedirect(tenantId, successUrl, "/checkout/success");
        if (successUrl == null || successUrl.isBlank()) {
            // Stripe fills the placeholder at redirect time; URI.create rejects the braces, so the
            // query is appended after the tenant URL has been validated.
            safeSuccess += "?session_id={CHECKOUT_SESSION_ID}";
        }
        String safeCancel = resolveRedirect(tenantId, cancelUrl, "/checkout/cancel");
        String customerId = ensureCustomer(tenantId, userId, account.getStripeAccountId());
        StripeOperations.CheckoutSessionResult session = stripeOperations.createCheckoutSession(
                new StripeOperations.CheckoutSessionCommand(
                        account.getStripeAccountId(),
                        customerId,
                        product.getStripePriceId(),
                        product.getBillingInterval(),
                        safeSuccess,
                        safeCancel,
                        Map.of(
                                "tenant_id", tenantId.toString(),
                                "user_id", userId.toString(),
                                "product_id", product.getId().toString(),
                                "product_slug", product.getSlug()
                        ),
                        // #1397: no row exists to lock on the first checkout, so concurrent or
                        // retried POSTs could each create a payable session. The client intent
                        // token stays stable across retries; the parameter hash covers the
                        // varying URLs. A new intent (a later checkout) gets a new key.
                        checkoutIdempotencyKey(
                                tenantId, userId, product.getId(), safeSuccess, safeCancel, checkoutIntent)
                )
        );
        return session.url();
    }

    private static String checkoutIdempotencyKey(
            Long tenantId,
            Long userId,
            Long productId,
            String successUrl,
            String cancelUrl,
            String checkoutIntent
    ) {
        String intent = checkoutIntent == null || checkoutIntent.isBlank()
                ? UUID.randomUUID().toString()
                : checkoutIntent;
        String parameters = org.springframework.util.DigestUtils.md5DigestAsHex(
                        (successUrl + "|" + cancelUrl).getBytes(java.nio.charset.StandardCharsets.UTF_8))
                .substring(0, 8);
        return "checkout-" + tenantId + "-" + userId + "-" + productId + "-"
                + intent + "-" + parameters;
    }

    /**
     * Closes an expired ACTIVE row before checkout, but only after confirming with Stripe that
     * its subscription is no longer live. Leaving the row ACTIVE makes the new webhook refuse
     * the rebind and cancel the new subscription after payment (#1425 review).
     */
    private void closeExpiredOrRefuse(
            Long tenantId, Long userId, Long productId, String stripeAccountId) {
        Subscription snapshot = subscriptionRepository
                .findByTenantIdAndUserIdAndProductId(tenantId, userId, productId)
                .orElse(null);
        // Only an expired ACTIVE row needs the Stripe liveness check before the lock; any other
        // row is decided by the locked read alone.
        Boolean stillLive = snapshot != null && isExpiredActive(snapshot)
                ? isStillLiveAtStripe(snapshot, stripeAccountId)
                : null;
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            Subscription locked = subscriptionRepository
                    .findByTenantIdAndUserIdAndProductIdForUpdate(tenantId, userId, productId)
                    .orElse(null);
            if (locked == null) {
                return;
            }
            // Re-check under the lock: the row may have expired after the unlocked read. Never
            // return with an expired ACTIVE row still open.
            if (locked.getStatus() == SubscriptionStatus.ACTIVE
                    && !locked.isActiveAt(Instant.now())) {
                boolean sameSubscription = snapshot != null
                        && java.util.Objects.equals(
                                locked.getExternalSubscriptionId(),
                                snapshot.getExternalSubscriptionId());
                if (sameSubscription && Boolean.FALSE.equals(stillLive)) {
                    locked.setStatus(SubscriptionStatus.CANCELED);
                    subscriptionRepository.save(locked);
                    return;
                }
                // Expired but unverified, or replaced under the lock: refuse this attempt. The
                // next checkout re-reads the row as expired and confirms with Stripe first.
                throw activeSubscriptionError(locked);
            }
            if (isOpenSubscription(locked)) {
                throw activeSubscriptionError(locked);
            }
        });
    }

    private static boolean isExpiredActive(Subscription subscription) {
        return subscription.getStatus() == SubscriptionStatus.ACTIVE
                && subscription.getEndsAt() != null
                && !subscription.getEndsAt().isAfter(Instant.now());
    }

    private boolean isStillLiveAtStripe(Subscription subscription, String stripeAccountId) {
        String externalId = subscription.getExternalSubscriptionId();
        if (externalId == null || externalId.isBlank()) {
            return false;
        }
        try {
            String status = stripeOperations.retrieveSubscriptionStatus(stripeAccountId, externalId);
            if (status == null) {
                return true;
            }
            return !"canceled".equalsIgnoreCase(status)
                    && !"incomplete_expired".equalsIgnoreCase(status);
        } catch (RuntimeException ex) {
            // A stored id that no longer exists at Stripe can never be billed; treat it as dead
            // so an orphaned row cannot lock checkout forever (#1425 review).
            if (mentionsMissingResource(ex)) {
                return false;
            }
            // Cannot confirm the old subscription is dead: do not unblock a double charge.
            return true;
        }
    }

    private static boolean mentionsMissingResource(Throwable error) {
        for (Throwable current = error; current != null; current = current.getCause()) {
            String message = current.getMessage();
            if (message != null
                    && (message.contains("resource_missing")
                            || message.toLowerCase(java.util.Locale.ROOT)
                                    .contains("no such subscription"))) {
                return true;
            }
        }
        return false;
    }

    private static IllegalArgumentException activeSubscriptionError(Subscription existing) {
        return new IllegalArgumentException(
                existing.getStatus() == SubscriptionStatus.ACTIVE
                        ? "An active subscription already exists for this product"
                        : "An open Stripe subscription still exists for this product; cancel it"
                                + " before starting a new checkout");
    }

    /**
     * A row blocks checkout while it can still be billed. A Stripe row in a non-terminal state
     * that keeps its external id would make the inbound webhook refuse the rebind and roll the
     * idempotency insert back, so the customer was charged and never entitled (#705 review).
     */
    private static boolean isOpenSubscription(Subscription existing) {
        if (existing.getStatus() == SubscriptionStatus.ACTIVE) {
            // Match the entitlement gate: an ACTIVE row past endsAt grants nothing, so it must
            // not block a new purchase (#1425).
            return existing.isActiveAt(Instant.now());
        }
        return existing.getSource() == SubscriptionSource.STRIPE
                && existing.getStatus() != SubscriptionStatus.CANCELED
                && existing.getExternalSubscriptionId() != null
                && !existing.getExternalSubscriptionId().isBlank();
    }

    private String resolveRedirect(Long tenantId, String requested, String defaultPath) {
        if (requested != null && !requested.isBlank()) {
            return redirectUrlValidator.requireAllowedUrl(tenantId, requested, "redirectUrl");
        }
        return redirectUrlValidator.requireAllowedUrl(
                tenantId,
                redirectUrlValidator.defaultPublicUrl(tenantId, defaultPath),
                "redirectUrl"
        );
    }

    private String ensureCustomer(Long tenantId, Long userId, String accountId) {
        return stripeCustomerRepository.findByTenantIdAndUserId(tenantId, userId)
                .map(StripeCustomer::getStripeCustomerId)
                .orElseGet(() -> createCustomerRow(tenantId, userId, accountId));
    }

    private String createCustomerRow(Long tenantId, Long userId, String accountId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
        String customerId = stripeOperations.createCustomer(
                accountId,
                user.getEmail(),
                Map.of(
                        "tenant_id", tenantId.toString(),
                        "user_id", userId.toString()
                )
        );
        StripeCustomer created = new StripeCustomer();
        created.setTenant(tenantRepository.getReferenceById(tenantId));
        created.setUser(user);
        created.setStripeCustomerId(customerId);
        try {
            stripeCustomerRepository.save(created);
            return customerId;
        } catch (DataIntegrityViolationException ex) {
            // Concurrent first checkout for the same user: the unique (tenant_id, user_id)
            // row was inserted by another request after our initial find.
            return stripeCustomerRepository.findByTenantIdAndUserId(tenantId, userId)
                    .map(StripeCustomer::getStripeCustomerId)
                    .orElseThrow(() -> ex);
        }
    }
}
