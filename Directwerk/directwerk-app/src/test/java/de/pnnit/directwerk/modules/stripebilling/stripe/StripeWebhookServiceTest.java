package de.pnnit.directwerk.modules.stripebilling.stripe;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.subscription.entity.Subscription;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionProduct;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus;
import de.pnnit.directwerk.modules.stripebilling.StripeConnectService;
import de.pnnit.directwerk.modules.stripebilling.StripeOperations;
import de.pnnit.directwerk.modules.stripebilling.StripeWebhookService;
import de.pnnit.directwerk.modules.stripebilling.entity.TenantStripeAccount;
import de.pnnit.directwerk.modules.stripebilling.exception.StripeSubscriptionRebindRefusedException;
import de.pnnit.directwerk.modules.stripebilling.repository.ProcessedWebhookEventRepository;
import de.pnnit.directwerk.modules.subscription.repository.SubscriptionProductRepository;
import de.pnnit.directwerk.modules.subscription.repository.SubscriptionRepository;
import de.pnnit.directwerk.modules.stripebilling.service.StripeSubscriptionSyncService;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

@ExtendWith(MockitoExtension.class)
class StripeWebhookServiceTest {

    @Mock
    private StripeOperations stripeOperations;

    @Mock
    private StripeConnectService stripeConnectService;

    @Mock
    private StripeSubscriptionSyncService stripeSubscriptionSyncService;

    @Mock
    private SubscriptionProductRepository subscriptionProductRepository;

    @Mock
    private ProcessedWebhookEventRepository processedWebhookEventRepository;

    @Mock
    private SubscriptionRepository subscriptionRepository;

    @Mock
    private PlatformTransactionManager transactionManager;

    private StripeWebhookService service;

    @BeforeEach
    void setUp() {
        when(transactionManager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        // Prefetch may probe local cancellation before event-specific stubs run.
        lenient().when(subscriptionRepository.findByTenantIdAndExternalSubscriptionId(any(), any()))
                .thenReturn(Optional.empty());
        service = new StripeWebhookService(
                stripeOperations,
                stripeConnectService,
                stripeSubscriptionSyncService,
                subscriptionProductRepository,
                processedWebhookEventRepository,
                subscriptionRepository,
                transactionManager
        );
    }

    @Test
    void checkoutCompletedCreatesStripeSubscription() {
        var payload = payload("evt_1", "checkout.session.completed")
                .subscription("sub_1").price("price_1").periodEnd(EVENT_TIME).status("active")
                .tenantMetadata().paymentIntent("pi_1").paymentStatus("paid").build();
        givenAccount();
        givenProduct(11L);

        deliver(payload, "t=1,v1=sig", 1);

        verify(stripeSubscriptionSyncService).upsertStripeSubscription(
                7L,
                3L,
                11L,
                "sub_1",
                "cus_1",
                SubscriptionStatus.ACTIVE,
                Instant.parse("2026-09-01T00:00:00Z"),
                "pi_1",
                false,
                false,
                true
        );
    }

    @Test
    void staleUpdatedDoesNotResurrectCanceledSubscription() {
        var payload = payload("evt_stale", "customer.subscription.updated")
                .subscription("sub_1").price("price_1").periodEnd(EVENT_TIME).status("active")
                .tenantMetadata().build();
        givenAccount();

        Subscription canceled = subscription(SubscriptionStatus.CANCELED);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionId(7L, "sub_1"))
                .thenReturn(Optional.of(canceled));
        // Live Stripe says canceled too — a stale event must not reactivate.
        when(stripeOperations.retrieveSubscriptionStatus("acct_1", "sub_1")).thenReturn("canceled");

        deliver(payload, "t=1,v1=sig", 1);

        verify(stripeSubscriptionSyncService, never()).upsertStripeSubscription(
                any(), any(), any(), any(), any(), any(), any(), any(), anyBoolean()
        );
    }

    @Test
    void updatedAppliesWhenLiveLookupConfirmsActive() {
        var payload = payload("evt_live", "customer.subscription.updated")
                .subscription("sub_2").price("price_1").periodEnd(EVENT_TIME).status("active")
                .tenantMetadata().build();
        givenAccount();
        // The local row is CANCELED; live Stripe confirms active, so the guard must lock the
        // row (after the HTTP call) and let the upsert through.
        Subscription canceled = subscription(SubscriptionStatus.CANCELED);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionId(7L, "sub_2"))
                .thenReturn(Optional.of(canceled));
        when(stripeOperations.retrieveSubscriptionStatus("acct_1", "sub_2")).thenReturn("active");
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(7L, "sub_2"))
                .thenReturn(Optional.of(canceled));

        deliver(payload, "t=1,v1=sig", 1);

        verify(stripeOperations).retrieveSubscriptionStatus("acct_1", "sub_2");
        // Issue #745: the provider HTTP call must finish before the write transaction opens;
        // issue #547: the row lock is taken only after that, inside the short transaction.
        InOrder inOrder = inOrder(subscriptionRepository, stripeOperations, transactionManager);
        inOrder.verify(subscriptionRepository)
                .findByTenantIdAndExternalSubscriptionId(7L, "sub_2");
        inOrder.verify(stripeOperations).retrieveSubscriptionStatus("acct_1", "sub_2");
        inOrder.verify(transactionManager).getTransaction(any());
        inOrder.verify(subscriptionRepository)
                .findByTenantIdAndExternalSubscriptionIdForUpdate(7L, "sub_2");
        verify(stripeSubscriptionSyncService).upsertStripeSubscription(
                eq(7L), eq(3L), eq(11L), eq("sub_2"), eq("cus_1"),
                eq(SubscriptionStatus.ACTIVE),
                eq(Instant.parse("2026-09-01T00:00:00Z")),
                isNull(),
                eq(true)
        );
    }

    @Test
    void replayIsIgnored() {
        var payload = payload("evt_dup", "checkout.session.completed")
                .customer(null).flags(false).paymentStatus("paid").build();

        deliver(payload, "sig", 0);

        verify(stripeSubscriptionSyncService, never()).upsertStripeSubscription(
                any(), any(), any(), any(), any(), any(), any(), any(), anyBoolean()
        );
        verify(stripeSubscriptionSyncService, never()).syncStripeSubscriptionByExternalId(any(), any(), any(), any(), anyBoolean());
    }

    @Test
    void stalePaymentFailedDoesNotDowngradeALiveActiveSubscription() {
        var payload = payload("evt_fail_stale", "invoice.payment_failed")
                .subscription("sub_9").status("past_due").build();
        givenAccount();
        Subscription active = subscription(SubscriptionStatus.ACTIVE);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionId(7L, "sub_9"))
                .thenReturn(Optional.of(active));
        when(stripeOperations.retrieveSubscriptionStatus("acct_1", "sub_9")).thenReturn("active");

        deliver(payload);

        verify(stripeSubscriptionSyncService, never()).syncStripeSubscriptionByExternalId(
                any(), any(), any(), any());
    }

    @Test
    void paymentFailedMarksPastDue() {
        var payload = payload("evt_fail", "invoice.payment_failed")
                .subscription("sub_9").status("past_due").build();
        givenAccount();

        deliver(payload);

        verify(stripeSubscriptionSyncService).syncStripeSubscriptionByExternalId(
                eq(7L),
                eq("sub_9"),
                eq(SubscriptionStatus.PAST_DUE),
                eq(null)
        );
    }

    @Test
    void asyncPaymentFailedClearsTheOpenIncompleteSubscription() {
        var payload = payload("evt_async_fail", "checkout.session.async_payment_failed")
                .subscription("sub_9").status("incomplete").paymentStatus("unpaid").build();
        givenAccount();

        deliver(payload);

        // The status filter now runs under the row lock inside the sync service.
        verify(stripeSubscriptionSyncService).cancelIfOpen(7L, "sub_9");
    }

    @Test
    void incompleteExpiredMapsToCanceled() {
        var payload = payload("evt_expired", "customer.subscription.updated")
                .subscription("sub_9").status("incomplete_expired").build();
        givenAccount();

        deliver(payload);

        verify(stripeSubscriptionSyncService).syncStripeSubscriptionByExternalId(
                eq(7L),
                eq("sub_9"),
                eq(SubscriptionStatus.CANCELED),
                eq(null),
                anyBoolean()
        );
    }

    @Test
    void pausedSubscriptionStatusMapsToPastDue() {
        var payload = payload("evt_paused", "customer.subscription.updated")
                .subscription("sub_9").status("paused").build();
        givenAccount();

        deliver(payload);

        verify(stripeSubscriptionSyncService).syncStripeSubscriptionByExternalId(
                eq(7L),
                eq("sub_9"),
                eq(SubscriptionStatus.PAST_DUE),
                eq(null),
                anyBoolean()
        );
    }

    @Test
    void unknownSubscriptionStatusFailsClosedToPastDue() {
        var payload = payload("evt_unknown", "customer.subscription.updated")
                .subscription("sub_9").status("some_future_status").build();
        givenAccount();

        deliver(payload);

        verify(stripeSubscriptionSyncService).syncStripeSubscriptionByExternalId(
                eq(7L),
                eq("sub_9"),
                eq(SubscriptionStatus.PAST_DUE),
                eq(null),
                anyBoolean()
        );
    }

    @Test
    void invoicePaidOnlyReactivatesOverdueSubscriptions() {
        var payload = payload("evt_invoice", "invoice.paid")
                .subscription("sub_9").periodEnd(Instant.parse("2026-10-01T00:00:00Z")).build();
        givenAccount();

        deliver(payload);

        verify(stripeSubscriptionSyncService).markInvoicePaid(
                7L, "sub_9", Instant.parse("2026-10-01T00:00:00Z"));
        verify(stripeSubscriptionSyncService, never()).syncStripeSubscriptionByExternalId(any(), any(), any(), any(), anyBoolean());
    }

    @Test
    void fullRefundCancelsOneTimeGrant() {
        var payload = payload("evt_ref", "charge.refunded")
                .paymentIntent("pi_refund").fullyRefunded(true).build();
        givenAccount();

        deliver(payload);

        verify(stripeSubscriptionSyncService).cancelStripeOneTimeByPaymentId(7L, "pi_refund");
    }

    @Test
    void partialRefundDoesNotCancelOneTimeGrant() {
        var payload = payload("evt_partial", "charge.refunded")
                .paymentIntent("pi_partial").fullyRefunded(false).build();
        givenAccount();

        deliver(payload);

        verify(stripeSubscriptionSyncService, never()).cancelStripeOneTimeByPaymentId(any(), any());
    }

    @Test
    void checkoutCompletedWithMismatchedTenantMetadataIsIgnored() {
        var payload = payload("evt_xtenant", "checkout.session.completed")
                .subscription("sub_1").price("price_1").periodEnd(EVENT_TIME).status("active")
                .metadata(Map.of("tenant_id", "8", "user_id", "3", "product_id", "11"))
                .paymentIntent("pi_1").paymentStatus("paid").build();
        givenAccount();

        deliver(payload);

        verify(stripeSubscriptionSyncService, never()).upsertStripeSubscription(
                any(), any(), any(), any(), any(), any(), any(), any(), anyBoolean()
        );
        verify(subscriptionProductRepository, never()).findByIdAndTenantId(any(), any());
    }

    @Test
    void subscriptionUpdatedWithGarbledTenantMetadataIsIgnored() {
        var payload = payload("evt_garbled", "customer.subscription.updated")
                .subscription("sub_1").price("price_1").periodEnd(EVENT_TIME).status("active")
                .metadata(Map.of("tenant_id", "not-a-number", "user_id", "3", "product_id", "11")).build();
        givenAccount();

        deliver(payload);

        verify(stripeSubscriptionSyncService, never()).upsertStripeSubscription(
                any(), any(), any(), any(), any(), any(), any(), any(), anyBoolean()
        );
        verify(stripeSubscriptionSyncService, never()).syncStripeSubscriptionByExternalId(any(), any(), any(), any(), anyBoolean());
    }

    @Test
    void subscriptionUpdatedPrefersLivePriceOverStaleMetadata() {
        var payload = payload("evt_downgrade", "customer.subscription.updated")
                .subscription("sub_2").price("price_cheap").periodEnd(EVENT_TIME).status("active")
                .tenantMetadata().build();
        givenAccount();
        SubscriptionProduct cheap = new SubscriptionProduct();
        cheap.setId(22L);
        cheap.setStripePriceId("price_cheap");
        when(subscriptionProductRepository.findFirstByTenantIdAndStripePriceIdOrderByIdAsc(7L, "price_cheap"))
                .thenReturn(Optional.of(cheap));

        deliver(payload);

        // Stale metadata says product 11 (expensive); the live price resolves to 22 (cheap).
        verify(stripeSubscriptionSyncService).upsertStripeSubscription(
                eq(7L), eq(3L), eq(22L), eq("sub_2"), eq("cus_1"),
                eq(SubscriptionStatus.ACTIVE),
                eq(Instant.parse("2026-09-01T00:00:00Z")),
                isNull(),
                eq(false)
        );
    }

    @Test
    void checkoutCompletedUnpaidStaysIncomplete() {
        var payload = payload("evt_unpaid", "checkout.session.completed")
                .subscription("sub_1").price("price_1").periodEnd(EVENT_TIME)
                .tenantMetadata().paymentIntent("pi_1").paymentStatus("unpaid").build();
        givenAccount();
        givenProduct(11L);

        deliver(payload);

        verify(stripeSubscriptionSyncService).upsertStripeSubscription(
                eq(7L),
                eq(3L),
                eq(11L),
                eq("sub_1"),
                eq("cus_1"),
                eq(SubscriptionStatus.INCOMPLETE),
                eq(Instant.parse("2026-09-01T00:00:00Z")),
                eq("pi_1"),
                eq(false),
                eq(false),
                eq(true)
        );
    }

    @Test
    void staleUnpaidCheckoutCompletedDoesNotDowngradeActiveSubscription() {
        var payload = payload("evt_unpaid_stale", "checkout.session.completed")
                .subscription("sub_1").price("price_1").periodEnd(EVENT_TIME)
                .tenantMetadata().paymentIntent("pi_1").paymentStatus("unpaid").build();
        givenAccount();
        givenProduct(11L);
        Subscription active = subscription(SubscriptionStatus.ACTIVE);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionId(7L, "sub_1"))
                .thenReturn(Optional.of(active));
        when(stripeOperations.retrieveSubscriptionStatus("acct_1", "sub_1")).thenReturn("active");

        deliver(payload);

        verify(stripeSubscriptionSyncService, never()).upsertStripeSubscription(
                any(), any(), any(), any(), any(), any(), any(), any(),
                anyBoolean(), anyBoolean(), anyBoolean()
        );
    }

    @Test
    void unpaidOneTimeCheckoutCompletedIsSkippedUntilAsyncPaymentSucceeds() {
        var unpaid = payload("evt_unpaid_one_time", "checkout.session.completed")
                .price("price_1").tenantMetadata().paymentIntent("pi_1").paymentStatus("unpaid").build();
        givenAccount();
        givenProduct(11L);

        deliver(unpaid);

        verify(stripeSubscriptionSyncService, never()).upsertStripeSubscription(
                any(), any(), any(), any(), any(), any(), any(), any(),
                anyBoolean(), anyBoolean(), anyBoolean()
        );

        var paid = payload("evt_paid_one_time", "checkout.session.async_payment_succeeded")
                .price("price_1").tenantMetadata().paymentIntent("pi_2").paymentStatus("paid").build();

        deliver(paid);

        verify(stripeSubscriptionSyncService).upsertStripeSubscription(
                eq(7L),
                eq(3L),
                eq(11L),
                isNull(),
                eq("cus_1"),
                eq(SubscriptionStatus.ACTIVE),
                isNull(),
                eq("pi_2"),
                eq(false),
                eq(true),
                eq(true)
        );
    }

    @Test
    void checkoutCompletedDoesNotResurrectCanceledSubscription() {
        // #536: a paid checkout-completed (or its delayed async_payment_succeeded) used to skip
        // the canceled-row guard entirely and re-grant paid access.
        var payload = payload("evt_checkout_stale", "checkout.session.completed")
                .subscription("sub_1").price("price_1").periodEnd(EVENT_TIME).status("active")
                .tenantMetadata().paymentIntent("pi_1").paymentStatus("paid").build();
        givenAccount();
        givenProduct(11L);

        Subscription canceled = subscription(SubscriptionStatus.CANCELED);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionId(7L, "sub_1"))
                .thenReturn(Optional.of(canceled));
        when(stripeOperations.retrieveSubscriptionStatus("acct_1", "sub_1")).thenReturn("canceled");

        deliver(payload);

        verify(stripeSubscriptionSyncService, never()).upsertStripeSubscription(
                any(), any(), any(), any(), any(), any(), any(), any(), anyBoolean()
        );
    }

    @Test
    void staleUpdatedDoesNotReactivateWhenLiveStatusIsPastDue() {
        var payload = payload("evt_pastdue", "customer.subscription.updated")
                .subscription("sub_1").price("price_1").periodEnd(EVENT_TIME).status("active")
                .tenantMetadata().build();
        givenAccount();

        Subscription canceled = subscription(SubscriptionStatus.CANCELED);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionId(7L, "sub_1"))
                .thenReturn(Optional.of(canceled));
        // Live Stripe is past_due: not in good standing, so it must not re-grant entitlements.
        when(stripeOperations.retrieveSubscriptionStatus("acct_1", "sub_1")).thenReturn("past_due");

        deliver(payload);

        verify(stripeSubscriptionSyncService, never()).upsertStripeSubscription(
                any(), any(), any(), any(), any(), any(), any(), any(), anyBoolean()
        );
    }

    @Test
    void undeserializedHandledEventFailsAndRollsBackProcessedMarker() {
        var payload = payload("evt_deleted_bad", "customer.subscription.deleted")
                .subscription("sub_1").unserialized().build();
        stubWebhook(payload, "sig", 1);
        givenAccount();

        assertThatThrownBy(() -> service.rejectUndeserializedHandledEvent(payload))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("evt_deleted_bad");
        assertThatThrownBy(() -> service.applyParsedEvent(service.parseAndValidate("{}", "sig")))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("evt_deleted_bad");

        verify(transactionManager).rollback(any());
        verify(transactionManager, never()).commit(any());
        verify(stripeSubscriptionSyncService, never()).syncStripeSubscriptionByExternalId(
                any(), any(), any(), any(), anyBoolean());
    }

    @Test
    void undeserializedHandledEventWithoutMappedAccountIsIgnored() {
        var payload = payload("evt_deleted_unmapped", "customer.subscription.deleted")
                .account("acct_unmapped").subscription("sub_1").unserialized().build();
        stubWebhook(payload, "sig", 1);

        service.rejectUndeserializedHandledEvent(payload);
        service.applyParsedEvent(service.parseAndValidate("{}", "sig"));

        verify(transactionManager).commit(any());
        verify(transactionManager, never()).rollback(any());
        verify(stripeSubscriptionSyncService, never()).syncStripeSubscriptionByExternalId(
                any(), any(), any(), any(), anyBoolean());
    }

    @Test
    void accountUpdatedWithUndeserializedDataObjectIsIgnored() {
        var payload = payload("evt_acct_bad", "account.updated")
                .customer(null).unserialized().build();

        deliver(payload);

        verify(stripeConnectService, never())
                .applyAccountUpdate(any(), anyBoolean(), anyBoolean(), anyBoolean());
    }

    @Test
    void accountUpdatedAppliesDeserializedCapabilities() {
        var payload = payload("evt_acct_ok", "account.updated")
                .customer(null).build();

        deliver(payload);

        verify(stripeConnectService).applyAccountUpdate("acct_1", true, true, true);
    }

    @Test
    void checkoutCompletedCancelsOrphanWhenRebindIsRefused() {
        // #944: dual checkout race — second webhook must cancel the unbound Stripe sub and still
        // keep the event processed (do not throw / fail the job).
        var payload = payload("evt_rebind", "checkout.session.completed")
                .subscription("sub_orphan").price("price_1").periodEnd(EVENT_TIME).status("active")
                .tenantMetadata().paymentIntent("pi_1").paymentStatus("paid").build();
        givenAccount();
        givenProduct(11L);
        when(stripeSubscriptionSyncService.upsertStripeSubscription(
                7L,
                3L,
                11L,
                "sub_orphan",
                "cus_1",
                SubscriptionStatus.ACTIVE,
                Instant.parse("2026-09-01T00:00:00Z"),
                "pi_1",
                false,
                false,
                true
        )).thenThrow(new StripeSubscriptionRebindRefusedException(7L, 99L, "sub_old", "sub_orphan"));
        when(stripeOperations.isConfigured()).thenReturn(true);

        deliver(payload);

        verify(stripeOperations).cancelSubscription("acct_1", "sub_orphan");
        verify(transactionManager).commit(any());
        verify(processedWebhookEventRepository, never()).deleteByEventId(any());
    }

    @Test
    void checkoutCompletedUnmarksProcessedWhenOrphanCancelFails() {
        // After processed commit, a Stripe cancel failure must drop the marker so the next
        // job attempt re-enters the refuse path instead of insertIfAbsent==0 skipping cancel.
        var payload = payload("evt_rebind_cancel_fail", "checkout.session.completed")
                .subscription("sub_orphan").price("price_1").periodEnd(EVENT_TIME).status("active")
                .tenantMetadata().paymentIntent("pi_1").paymentStatus("paid").build();
        givenAccount();
        givenProduct(11L);
        when(stripeSubscriptionSyncService.upsertStripeSubscription(
                7L,
                3L,
                11L,
                "sub_orphan",
                "cus_1",
                SubscriptionStatus.ACTIVE,
                Instant.parse("2026-09-01T00:00:00Z"),
                "pi_1",
                false,
                false,
                true
        )).thenThrow(new StripeSubscriptionRebindRefusedException(7L, 99L, "sub_old", "sub_orphan"));
        when(stripeOperations.isConfigured()).thenReturn(true);
        doThrow(new IllegalStateException("stripe down"))
                .when(stripeOperations)
                .cancelSubscription("acct_1", "sub_orphan");

        assertThatThrownBy(() -> deliver(payload))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("stripe down");

        verify(processedWebhookEventRepository).deleteByEventId("evt_rebind_cancel_fail");
    }

    private void stubWebhook(StripeOperations.StripeWebhookPayload payload, String signature, int inserted) {
        when(stripeOperations.parseWebhook("{}", signature)).thenReturn(payload);
        when(processedWebhookEventRepository.insertIfAbsent(
                payload.eventId(), payload.type(), payload.connectedAccountId())).thenReturn(inserted);
    }

    private void deliver(StripeOperations.StripeWebhookPayload payload) {
        deliver(payload, "sig", 1);
    }

    private void deliver(StripeOperations.StripeWebhookPayload payload, String signature, int inserted) {
        stubWebhook(payload, signature, inserted);
        service.applyParsedEvent(service.parseAndValidate("{}", signature));
    }

    private void givenAccount() {
        when(stripeConnectService.findByStripeAccountId("acct_1")).thenReturn(account(7L, "acct_1"));
    }

    private void givenProduct(long productId) {
        SubscriptionProduct product = new SubscriptionProduct();
        product.setId(productId);
        when(subscriptionProductRepository.findByIdAndTenantId(productId, 7L)).thenReturn(Optional.of(product));
    }

    private static Subscription subscription(SubscriptionStatus status) {
        Subscription subscription = new Subscription();
        subscription.setStatus(status);
        return subscription;
    }

    private static final Map<String, String> TENANT_METADATA =
            Map.of("tenant_id", "7", "user_id", "3", "product_id", "11");
    private static final Instant EVENT_TIME = Instant.parse("2026-09-01T00:00:00Z");

    private static PayloadBuilder payload(String eventId, String type) {
        return new PayloadBuilder(eventId, type);
    }

    private static final class PayloadBuilder {
        private final String eventId;
        private final String type;
        private String account = "acct_1";
        private String customer = "cus_1";
        private String subscription;
        private String price;
        private Instant periodEnd;
        private String status;
        private boolean flags = true;
        private boolean deserialized = true;
        private Map<String, String> metadata = Map.of();
        private String paymentIntent;
        private boolean fullyRefunded;
        private String paymentStatus;

        private PayloadBuilder(String eventId, String type) {
            this.eventId = eventId;
            this.type = type;
        }

        PayloadBuilder account(String v) { account = v; return this; }
        PayloadBuilder customer(String v) { customer = v; return this; }
        PayloadBuilder subscription(String v) { subscription = v; return this; }
        PayloadBuilder price(String v) { price = v; return this; }
        PayloadBuilder periodEnd(Instant v) { periodEnd = v; return this; }
        PayloadBuilder status(String v) { status = v; return this; }
        PayloadBuilder flags(boolean v) { flags = v; return this; }
        PayloadBuilder metadata(Map<String, String> v) { metadata = v; return this; }
        PayloadBuilder tenantMetadata() { metadata = TENANT_METADATA; return this; }
        PayloadBuilder paymentIntent(String v) { paymentIntent = v; return this; }
        PayloadBuilder fullyRefunded(boolean v) { fullyRefunded = v; return this; }
        PayloadBuilder paymentStatus(String v) { paymentStatus = v; return this; }
        PayloadBuilder deserialized(boolean v) { deserialized = v; return this; }

        PayloadBuilder unserialized() {
            flags = false;
            deserialized = false;
            return this;
        }

        StripeOperations.StripeWebhookPayload build() {
            return new StripeOperations.StripeWebhookPayload(
                    eventId, type, account, customer, subscription, price, periodEnd, status,
                    flags, flags, flags, metadata, paymentIntent, fullyRefunded, paymentStatus,
                    deserialized
            );
        }
    }

    private static TenantStripeAccount account(Long tenantId, String stripeAccountId) {
        Tenant tenant = new Tenant();
        tenant.setId(tenantId);
        TenantStripeAccount account = new TenantStripeAccount();
        account.setTenant(tenant);
        account.setStripeAccountId(stripeAccountId);
        return account;
    }
}
