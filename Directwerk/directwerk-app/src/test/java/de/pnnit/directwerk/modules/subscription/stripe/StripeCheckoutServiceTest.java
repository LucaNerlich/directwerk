package de.pnnit.directwerk.modules.subscription.stripe;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.core.repository.UserRepository;
import de.pnnit.directwerk.modules.stripebilling.BillingRedirectUrlValidator;
import de.pnnit.directwerk.modules.stripebilling.StripeCatalogSyncService;
import de.pnnit.directwerk.modules.stripebilling.StripeCheckoutService;
import de.pnnit.directwerk.modules.stripebilling.StripeConnectService;
import de.pnnit.directwerk.modules.stripebilling.StripeOperations;
import de.pnnit.directwerk.modules.stripebilling.entity.StripeCustomer;
import de.pnnit.directwerk.modules.stripebilling.entity.TenantStripeAccount;
import de.pnnit.directwerk.modules.stripebilling.exception.StripeNotConfiguredException;
import de.pnnit.directwerk.modules.stripebilling.repository.StripeCustomerRepository;
import de.pnnit.directwerk.modules.subscription.entity.Subscription;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus;
import de.pnnit.directwerk.modules.subscription.repository.SubscriptionRepository;
import de.pnnit.directwerk.modules.subscription.entity.BillingInterval;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionProduct;
import de.pnnit.directwerk.modules.subscription.service.SubscriptionProductService;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

@ExtendWith(MockitoExtension.class)
class StripeCheckoutServiceTest {

    private static final Long TENANT_ID = 10L;
    private static final Long USER_ID = 99L;

    @Mock
    private StripeOperations stripeOperations;

    @Mock
    private StripeConnectService stripeConnectService;

    @Mock
    private StripeCatalogSyncService stripeCatalogSyncService;

    @Mock
    private SubscriptionProductService subscriptionProductService;

    @Mock
    private StripeCustomerRepository stripeCustomerRepository;

    @Mock
    private SubscriptionRepository subscriptionRepository;

    @Mock
    private TenantRepository tenantRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private BillingRedirectUrlValidator redirectUrlValidator;

    @Mock
    private PlatformTransactionManager transactionManager;

    private StripeCheckoutService service;

    @BeforeEach
    void setUp() {
        lenient().when(transactionManager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        service = new StripeCheckoutService(
                stripeOperations,
                stripeConnectService,
                stripeCatalogSyncService,
                subscriptionProductService,
                subscriptionRepository,
                stripeCustomerRepository,
                tenantRepository,
                userRepository,
                redirectUrlValidator,
                transactionManager
        );
    }

    @Test
    void createCheckoutSessionRequiresStripeConfiguration() {
        when(stripeOperations.isConfigured()).thenReturn(false);

        assertThatThrownBy(() -> service.createCheckoutSession(
                TENANT_ID,
                USER_ID,
                "premium",
                null,
                null
        )).isInstanceOf(StripeNotConfiguredException.class);
    }

    @Test
    void createCheckoutSessionRejectsInactiveOrUnpricedProducts() {
        when(stripeOperations.isConfigured()).thenReturn(true);
        SubscriptionProduct inactive = pricedProduct(false, 500, "price_123");
        when(subscriptionProductService.requireProductBySlug(TENANT_ID, "premium")).thenReturn(inactive);

        assertThatThrownBy(() -> service.createCheckoutSession(TENANT_ID, USER_ID, "premium", null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("not active");

        SubscriptionProduct free = pricedProduct(true, 0, "price_123");
        when(subscriptionProductService.requireProductBySlug(TENANT_ID, "free")).thenReturn(free);

        assertThatThrownBy(() -> service.createCheckoutSession(TENANT_ID, USER_ID, "free", null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("not priced");
    }

    @Test
    void createCheckoutSessionRejectsASecondSubscriptionForTheSameProduct() {
        // #534: the single (tenant, user, product) row cannot represent two Stripe
        // subscriptions, so a second checkout must not start.
        when(stripeOperations.isConfigured()).thenReturn(true);
        SubscriptionProduct product = pricedProduct(true, 500, "price_123");
        when(subscriptionProductService.requireProductBySlug(TENANT_ID, "premium")).thenReturn(product);

        Subscription active = new Subscription();
        active.setStatus(SubscriptionStatus.ACTIVE);
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(
                TENANT_ID, USER_ID, product.getId())).thenReturn(java.util.Optional.of(active));
        when(stripeConnectService.requireChargeableAccount(TENANT_ID)).thenReturn(stripeAccount());

        assertThatThrownBy(() -> service.createCheckoutSession(TENANT_ID, USER_ID, "premium", null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("already exists");

        verify(stripeOperations, never()).createCheckoutSession(any());
    }

    @Test
    void createCheckoutSessionAllowsANewPurchaseAfterAnExpiredActiveRow() {
        // #1425: the entitlement gate treats an ACTIVE row past endsAt as inactive, so checkout
        // must not block the customer forever on the same stale row.
        when(stripeOperations.isConfigured()).thenReturn(true);
        SubscriptionProduct product = pricedProduct(true, 500, "price_123");
        when(subscriptionProductService.requireProductBySlug(TENANT_ID, "premium")).thenReturn(product);
        Subscription expired = new Subscription();
        expired.setStatus(SubscriptionStatus.ACTIVE);
        expired.setEndsAt(java.time.Instant.now().minusSeconds(60));
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductId(
                TENANT_ID, USER_ID, product.getId())).thenReturn(java.util.Optional.of(expired));
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(
                TENANT_ID, USER_ID, product.getId())).thenReturn(java.util.Optional.of(expired));

        TenantStripeAccount account = org.mockito.Mockito.mock(TenantStripeAccount.class);
        when(account.getStripeAccountId()).thenReturn("acct_123");
        when(stripeConnectService.requireChargeableAccount(TENANT_ID)).thenReturn(account);
        StripeCustomer existingCustomer = org.mockito.Mockito.mock(StripeCustomer.class);
        when(existingCustomer.getStripeCustomerId()).thenReturn("cus_existing");
        when(stripeCustomerRepository.findByTenantIdAndUserId(TENANT_ID, USER_ID))
                .thenReturn(java.util.Optional.of(existingCustomer));
        when(redirectUrlValidator.defaultPublicUrl(TENANT_ID, "/checkout/success"))
                .thenReturn("https://podcast.example.com/checkout/success");
        when(redirectUrlValidator.defaultPublicUrl(TENANT_ID, "/checkout/cancel"))
                .thenReturn("https://podcast.example.com/checkout/cancel");
        when(stripeOperations.createCheckoutSession(any())).thenReturn(
                new StripeOperations.CheckoutSessionResult("cs_123", "https://checkout.stripe.test/cs_123"));

        String url = service.createCheckoutSession(TENANT_ID, USER_ID, "premium", null, null);

        assertThat(url).isEqualTo("https://checkout.stripe.test/cs_123");
        verify(stripeOperations).createCheckoutSession(any());
    }

    @Test
    void closesAnExpiredStripeRowBeforeAllowingCheckout() {
        when(stripeOperations.isConfigured()).thenReturn(true);
        SubscriptionProduct product = pricedProduct(true, 500, "price_123");
        when(subscriptionProductService.requireProductBySlug(TENANT_ID, "premium")).thenReturn(product);
        Subscription expired = new Subscription();
        expired.setStatus(SubscriptionStatus.ACTIVE);
        expired.setSource(de.pnnit.directwerk.modules.subscription.entity.SubscriptionSource.STRIPE);
        expired.setExternalSubscriptionId("sub_old");
        expired.setEndsAt(java.time.Instant.now().minusSeconds(60));
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductId(TENANT_ID, USER_ID, product.getId()))
                .thenReturn(java.util.Optional.of(expired));
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(
                TENANT_ID, USER_ID, product.getId())).thenReturn(java.util.Optional.of(expired));
        TenantStripeAccount account = org.mockito.Mockito.mock(TenantStripeAccount.class);
        when(account.getStripeAccountId()).thenReturn("acct_123");
        when(stripeConnectService.requireChargeableAccount(TENANT_ID)).thenReturn(account);
        when(stripeOperations.retrieveSubscriptionStatus("acct_123", "sub_old")).thenReturn("canceled");
        StripeCustomer existingCustomer = org.mockito.Mockito.mock(StripeCustomer.class);
        when(existingCustomer.getStripeCustomerId()).thenReturn("cus_existing");
        when(stripeCustomerRepository.findByTenantIdAndUserId(TENANT_ID, USER_ID))
                .thenReturn(java.util.Optional.of(existingCustomer));
        when(redirectUrlValidator.defaultPublicUrl(TENANT_ID, "/checkout/success"))
                .thenReturn("https://podcast.example.com/checkout/success");
        when(redirectUrlValidator.defaultPublicUrl(TENANT_ID, "/checkout/cancel"))
                .thenReturn("https://podcast.example.com/checkout/cancel");
        when(stripeOperations.createCheckoutSession(any())).thenReturn(
                new StripeOperations.CheckoutSessionResult("cs_123", "https://checkout.stripe.test/cs_123"));

        assertThat(service.createCheckoutSession(TENANT_ID, USER_ID, "premium", null, null))
                .isEqualTo("https://checkout.stripe.test/cs_123");
        assertThat(expired.getStatus()).isEqualTo(SubscriptionStatus.CANCELED);
    }

    @Test
    void refusesWhenARowExpiresBetweenTheSnapshotAndTheLock() {
        // #1425 review: the unlocked read sees a still-active row, so the expired path is not
        // taken; the locked read must not then return silently with an expired ACTIVE row open.
        when(stripeOperations.isConfigured()).thenReturn(true);
        SubscriptionProduct product = pricedProduct(true, 500, "price_123");
        when(subscriptionProductService.requireProductBySlug(TENANT_ID, "premium")).thenReturn(product);
        Subscription snapshot = new Subscription();
        snapshot.setStatus(SubscriptionStatus.ACTIVE);
        snapshot.setExternalSubscriptionId("sub_old");
        snapshot.setEndsAt(java.time.Instant.now().plusSeconds(600));
        Subscription locked = new Subscription();
        locked.setStatus(SubscriptionStatus.ACTIVE);
        locked.setExternalSubscriptionId("sub_old");
        locked.setEndsAt(java.time.Instant.now().minusSeconds(60));
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductId(
                TENANT_ID, USER_ID, product.getId())).thenReturn(java.util.Optional.of(snapshot));
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(
                TENANT_ID, USER_ID, product.getId())).thenReturn(java.util.Optional.of(locked));
        when(stripeConnectService.requireChargeableAccount(TENANT_ID)).thenReturn(stripeAccount());

        assertThatThrownBy(() -> service.createCheckoutSession(TENANT_ID, USER_ID, "premium", null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("active subscription");

        verify(stripeOperations, never()).createCheckoutSession(any());
    }

    @Test
    void treatsAMissingStripeSubscriptionAsDead() {
        // #1425 review: an orphaned id that Stripe no longer knows must not lock checkout forever.
        when(stripeOperations.isConfigured()).thenReturn(true);
        SubscriptionProduct product = pricedProduct(true, 500, "price_123");
        when(subscriptionProductService.requireProductBySlug(TENANT_ID, "premium")).thenReturn(product);
        Subscription expired = new Subscription();
        expired.setStatus(SubscriptionStatus.ACTIVE);
        expired.setExternalSubscriptionId("sub_gone");
        expired.setEndsAt(java.time.Instant.now().minusSeconds(60));
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductId(
                TENANT_ID, USER_ID, product.getId())).thenReturn(java.util.Optional.of(expired));
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(
                TENANT_ID, USER_ID, product.getId())).thenReturn(java.util.Optional.of(expired));
        when(stripeConnectService.requireChargeableAccount(TENANT_ID)).thenReturn(stripeAccount());
        when(stripeOperations.retrieveSubscriptionStatus("acct_123", "sub_gone"))
                .thenThrow(new RuntimeException("resource_missing: No such subscription"));
        StripeCustomer existingCustomer = new StripeCustomer();
        existingCustomer.setStripeCustomerId("cus_existing");
        when(stripeCustomerRepository.findByTenantIdAndUserId(TENANT_ID, USER_ID))
                .thenReturn(java.util.Optional.of(existingCustomer));
        when(redirectUrlValidator.defaultPublicUrl(TENANT_ID, "/checkout/success"))
                .thenReturn("https://podcast.example.com/checkout/success");
        when(redirectUrlValidator.defaultPublicUrl(TENANT_ID, "/checkout/cancel"))
                .thenReturn("https://podcast.example.com/checkout/cancel");
        when(stripeOperations.createCheckoutSession(any())).thenReturn(
                new StripeOperations.CheckoutSessionResult("cs_123", "https://checkout.stripe.test/cs_123"));

        assertThat(service.createCheckoutSession(TENANT_ID, USER_ID, "premium", null, null))
                .isEqualTo("https://checkout.stripe.test/cs_123");
        assertThat(expired.getStatus()).isEqualTo(SubscriptionStatus.CANCELED);
    }

    @Test
    void keepsBlockingCheckoutWhenTheExpiredStripeSubscriptionIsStillLive() {
        when(stripeOperations.isConfigured()).thenReturn(true);
        SubscriptionProduct product = pricedProduct(true, 500, "price_123");
        when(subscriptionProductService.requireProductBySlug(TENANT_ID, "premium")).thenReturn(product);
        Subscription expired = new Subscription();
        expired.setStatus(SubscriptionStatus.ACTIVE);
        expired.setSource(de.pnnit.directwerk.modules.subscription.entity.SubscriptionSource.STRIPE);
        expired.setExternalSubscriptionId("sub_old");
        expired.setEndsAt(java.time.Instant.now().minusSeconds(60));
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductId(TENANT_ID, USER_ID, product.getId()))
                .thenReturn(java.util.Optional.of(expired));
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(
                TENANT_ID, USER_ID, product.getId())).thenReturn(java.util.Optional.of(expired));
        TenantStripeAccount account = org.mockito.Mockito.mock(TenantStripeAccount.class);
        when(account.getStripeAccountId()).thenReturn("acct_123");
        when(stripeConnectService.requireChargeableAccount(TENANT_ID)).thenReturn(account);
        when(stripeOperations.retrieveSubscriptionStatus("acct_123", "sub_old")).thenReturn("active");

        assertThatThrownBy(() -> service.createCheckoutSession(TENANT_ID, USER_ID, "premium", null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("active subscription");

        verify(stripeOperations, never()).createCheckoutSession(any());
    }

    @Test
    void createCheckoutSessionRejectsAnOpenNonActiveStripeSubscription() {
        // #705 review: a PAST_DUE / INCOMPLETE row keeps its Stripe id, so the inbound webhook
        // refuses the rebind — checkout must refuse first instead of charging into a void.
        when(stripeOperations.isConfigured()).thenReturn(true);
        SubscriptionProduct product = pricedProduct(true, 500, "price_123");
        when(subscriptionProductService.requireProductBySlug(TENANT_ID, "premium")).thenReturn(product);

        Subscription pastDue = new Subscription();
        pastDue.setStatus(SubscriptionStatus.PAST_DUE);
        pastDue.setSource(de.pnnit.directwerk.modules.subscription.entity.SubscriptionSource.STRIPE);
        pastDue.setExternalSubscriptionId("sub_old");
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(
                TENANT_ID, USER_ID, product.getId())).thenReturn(java.util.Optional.of(pastDue));
        when(stripeConnectService.requireChargeableAccount(TENANT_ID)).thenReturn(stripeAccount());

        assertThatThrownBy(() -> service.createCheckoutSession(TENANT_ID, USER_ID, "premium", null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("open Stripe subscription");

        verify(stripeOperations, never()).createCheckoutSession(any());
    }

    @Test
    void createCheckoutSessionUsesExistingCustomerAndReturnsSessionUrl() {
        SubscriptionProduct product = pricedProduct(true, 500, "price_123");
        TenantStripeAccount account = stripeAccount();
        StripeCustomer existingCustomer = new StripeCustomer();
        existingCustomer.setStripeCustomerId("cus_existing");

        when(stripeOperations.isConfigured()).thenReturn(true);
        when(subscriptionProductService.requireProductBySlug(TENANT_ID, "premium")).thenReturn(product);
        when(stripeConnectService.requireChargeableAccount(TENANT_ID)).thenReturn(account);
        when(stripeCustomerRepository.findByTenantIdAndUserId(TENANT_ID, USER_ID))
                .thenReturn(Optional.of(existingCustomer));
        when(redirectUrlValidator.defaultPublicUrl(TENANT_ID, "/checkout/success"))
                .thenReturn("https://podcast.example.com/checkout/success");
        when(redirectUrlValidator.defaultPublicUrl(TENANT_ID, "/checkout/cancel"))
                .thenReturn("https://podcast.example.com/checkout/cancel");
        when(redirectUrlValidator.requireAllowedUrl(
                eq(TENANT_ID),
                eq("https://podcast.example.com/checkout/success"),
                eq("redirectUrl")
        )).thenReturn("https://podcast.example.com/checkout/success");
        when(redirectUrlValidator.requireAllowedUrl(
                eq(TENANT_ID),
                eq("https://podcast.example.com/checkout/cancel"),
                eq("redirectUrl")
        )).thenReturn("https://podcast.example.com/checkout/cancel");
        when(stripeOperations.createCheckoutSession(any())).thenReturn(
                new StripeOperations.CheckoutSessionResult("cs_123", "https://checkout.stripe.test/cs_123")
        );

        String url = service.createCheckoutSession(TENANT_ID, USER_ID, "premium", null, null);

        assertThat(url).isEqualTo("https://checkout.stripe.test/cs_123");
        org.mockito.ArgumentCaptor<StripeOperations.CheckoutSessionCommand> command =
                org.mockito.ArgumentCaptor.forClass(StripeOperations.CheckoutSessionCommand.class);
        verify(stripeOperations).createCheckoutSession(command.capture());
        assertThat(command.getValue().accountId()).isEqualTo("acct_123");
        assertThat(command.getValue().customerId()).isEqualTo("cus_existing");
        assertThat(command.getValue().priceId()).isEqualTo("price_123");
        assertThat(command.getValue().interval()).isEqualTo(BillingInterval.MONTH);
        assertThat(command.getValue().successUrl())
                .isEqualTo("https://podcast.example.com/checkout/success?session_id={CHECKOUT_SESSION_ID}");
        assertThat(command.getValue().cancelUrl())
                .isEqualTo("https://podcast.example.com/checkout/cancel");
        assertThat(command.getValue().metadata()).containsEntry("product_slug", "premium");
        // #1397: a deterministic key so concurrent/retried checkouts collapse to one session.
        assertThat(command.getValue().idempotencyKey())
                .startsWith("checkout-" + TENANT_ID + "-" + USER_ID + "-" + product.getId() + "-");
    }

    @Test
    void checkoutIdempotencyKeyFollowsTheIntentNotTheClock() {
        when(stripeOperations.isConfigured()).thenReturn(true);
        SubscriptionProduct product = pricedProduct(true, 500, "price_123");
        when(subscriptionProductService.requireProductBySlug(TENANT_ID, "premium")).thenReturn(product);
        when(stripeConnectService.requireChargeableAccount(TENANT_ID)).thenReturn(stripeAccount());
        StripeCustomer customer = org.mockito.Mockito.mock(StripeCustomer.class);
        when(customer.getStripeCustomerId()).thenReturn("cus_existing");
        when(stripeCustomerRepository.findByTenantIdAndUserId(TENANT_ID, USER_ID))
                .thenReturn(java.util.Optional.of(customer));
        when(redirectUrlValidator.defaultPublicUrl(TENANT_ID, "/checkout/success"))
                .thenReturn("https://podcast.example.com/checkout/success");
        when(redirectUrlValidator.defaultPublicUrl(TENANT_ID, "/checkout/cancel"))
                .thenReturn("https://podcast.example.com/checkout/cancel");
        when(stripeOperations.createCheckoutSession(any())).thenReturn(
                new StripeOperations.CheckoutSessionResult("cs_123", "https://checkout.stripe.test/cs_123"));

        service.createCheckoutSession(TENANT_ID, USER_ID, "premium", null, null, "intent-a");
        service.createCheckoutSession(TENANT_ID, USER_ID, "premium", null, null, "intent-a");
        service.createCheckoutSession(TENANT_ID, USER_ID, "premium", null, null, "intent-b");

        org.mockito.ArgumentCaptor<StripeOperations.CheckoutSessionCommand> commands =
                org.mockito.ArgumentCaptor.forClass(StripeOperations.CheckoutSessionCommand.class);
        verify(stripeOperations, org.mockito.Mockito.times(3)).createCheckoutSession(commands.capture());
        java.util.List<String> keys = commands.getAllValues().stream()
                .map(StripeOperations.CheckoutSessionCommand::idempotencyKey)
                .toList();
        assertThat(keys.get(0)).isEqualTo(keys.get(1));
        assertThat(keys.get(2)).isNotEqualTo(keys.get(0));
        assertThat(keys.get(0)).contains("intent-a");
    }

    @Test
    void createCheckoutSessionSyncsCatalogAndCreatesCustomerWhenMissing() {
        SubscriptionProduct product = pricedProduct(true, 500, null);
        product.setId(20L);
        SubscriptionProduct synced = pricedProduct(true, 500, "price_synced");
        synced.setId(20L);
        TenantStripeAccount account = stripeAccount();
        User user = new User();
        user.setId(USER_ID);
        user.setEmail("subscriber@example.com");
        Tenant tenant = new Tenant();
        tenant.setId(TENANT_ID);

        when(stripeOperations.isConfigured()).thenReturn(true);
        when(subscriptionProductService.requireProductBySlug(TENANT_ID, "premium")).thenReturn(product);
        when(stripeConnectService.requireChargeableAccount(TENANT_ID)).thenReturn(account);
        when(stripeCatalogSyncService.syncProduct(TENANT_ID, 20L)).thenReturn(synced);
        when(stripeCustomerRepository.findByTenantIdAndUserId(TENANT_ID, USER_ID)).thenReturn(Optional.empty());
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        when(stripeOperations.createCustomer(eq("acct_123"), eq("subscriber@example.com"), any()))
                .thenReturn("cus_new");
        when(tenantRepository.getReferenceById(TENANT_ID)).thenReturn(tenant);
        when(redirectUrlValidator.requireAllowedUrl(
                TENANT_ID,
                "https://podcast.example.com/success",
                "redirectUrl"
        )).thenReturn("https://podcast.example.com/success");
        when(redirectUrlValidator.requireAllowedUrl(
                TENANT_ID,
                "https://podcast.example.com/cancel",
                "redirectUrl"
        )).thenReturn("https://podcast.example.com/cancel");
        when(stripeOperations.createCheckoutSession(any())).thenReturn(
                new StripeOperations.CheckoutSessionResult("cs_456", "https://checkout.stripe.test/cs_456")
        );

        String url = service.createCheckoutSession(
                TENANT_ID,
                USER_ID,
                "premium",
                "https://podcast.example.com/success",
                "https://podcast.example.com/cancel"
        );

        assertThat(url).isEqualTo("https://checkout.stripe.test/cs_456");
        verify(stripeCatalogSyncService).syncProduct(TENANT_ID, 20L);
        verify(stripeCustomerRepository).save(any(StripeCustomer.class));
        verify(redirectUrlValidator).requireAllowedUrl(
                TENANT_ID,
                "https://podcast.example.com/success",
                "redirectUrl"
        );
    }

    private static SubscriptionProduct pricedProduct(boolean active, int priceCents, String stripePriceId) {
        SubscriptionProduct product = new SubscriptionProduct();
        product.setId(20L);
        product.setSlug("premium");
        product.setActive(active);
        product.setPriceCents(priceCents);
        product.setStripePriceId(stripePriceId);
        product.setBillingInterval(BillingInterval.MONTH);
        return product;
    }

    private static TenantStripeAccount stripeAccount() {
        TenantStripeAccount account = new TenantStripeAccount();
        account.setStripeAccountId("acct_123");
        return account;
    }
}
