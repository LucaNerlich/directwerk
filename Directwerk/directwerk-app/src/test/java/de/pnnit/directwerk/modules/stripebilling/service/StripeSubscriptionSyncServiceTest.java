package de.pnnit.directwerk.modules.stripebilling.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.content.TenantEntitlementsChangedEvent;
import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.core.repository.UserRepository;
import de.pnnit.directwerk.modules.stripebilling.exception.StripeSubscriptionRebindRefusedException;
import de.pnnit.directwerk.modules.subscription.entity.Subscription;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionProduct;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionSource;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus;
import de.pnnit.directwerk.modules.subscription.event.SubscriptionMembershipActivatedEvent;
import de.pnnit.directwerk.modules.subscription.repository.SubscriptionRepository;
import de.pnnit.directwerk.modules.subscription.service.SubscriptionProductService;
import java.lang.reflect.Method;
import java.time.Instant;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.transaction.annotation.Transactional;

@ExtendWith(MockitoExtension.class)
class StripeSubscriptionSyncServiceTest {

    private static final Long TENANT_ID = 1L;
    private static final Long USER_ID = 5L;
    private static final Long PRODUCT_ID = 7L;

    @Mock
    private SubscriptionRepository subscriptionRepository;

    @Mock
    private SubscriptionProductService subscriptionProductService;

    @Mock
    private UserRepository userRepository;

    @Mock
    private TenantRepository tenantRepository;

    @Mock
    private ApplicationEventPublisher eventPublisher;

    @InjectMocks
    private StripeSubscriptionSyncService service;

    @Test
    void stripeUpsertDoesNotOverwriteActiveManualGrant() {
        User user = user();
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        SubscriptionProduct product = product();
        when(subscriptionProductService.requireProduct(TENANT_ID, PRODUCT_ID)).thenReturn(product);
        Subscription manual = subscription(SubscriptionSource.MANUAL, SubscriptionStatus.ACTIVE);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_late"))
                .thenReturn(Optional.empty());
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(TENANT_ID, USER_ID, PRODUCT_ID))
                .thenReturn(Optional.of(manual));
        when(subscriptionRepository.save(manual)).thenReturn(manual);

        Subscription result = service.upsertStripeSubscription(
                TENANT_ID,
                USER_ID,
                PRODUCT_ID,
                "sub_late",
                "cus_1",
                SubscriptionStatus.CANCELED,
                null,
                null, false, false, false
        );

        // The manual grant is preserved, but the Stripe relationship is recorded so later
        // webhooks can find the row.
        assertThat(result).isSameAs(manual);
        assertThat(result.getSource()).isEqualTo(SubscriptionSource.MANUAL);
        assertThat(result.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        assertThat(result.getExternalSubscriptionId()).isEqualTo("sub_late");
        assertThat(result.getStripeCustomerId()).isEqualTo("cus_1");
        verify(subscriptionRepository).save(manual);
        verify(eventPublisher, never()).publishEvent(any(TenantEntitlementsChangedEvent.class));
    }

    @Test
    void stripeUpsertDoesNotOverwriteActiveAccessCodeGrant() {
        User user = user();
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        SubscriptionProduct product = product();
        when(subscriptionProductService.requireProduct(TENANT_ID, PRODUCT_ID)).thenReturn(product);
        Subscription accessCode = subscription(SubscriptionSource.ACCESS_CODE, SubscriptionStatus.ACTIVE);
        Instant endsAt = Instant.parse("2026-02-01T00:00:00Z");
        accessCode.setEndsAt(endsAt);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_old"))
                .thenReturn(Optional.empty());
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(TENANT_ID, USER_ID, PRODUCT_ID))
                .thenReturn(Optional.of(accessCode));

        Subscription result = service.upsertStripeSubscription(
                TENANT_ID,
                USER_ID,
                PRODUCT_ID,
                "sub_old",
                "cus_old",
                SubscriptionStatus.CANCELED,
                Instant.parse("2026-01-15T00:00:00Z"),
                "in_old", false, false, false
        );

        assertThat(result).isSameAs(accessCode);
        assertThat(result.getSource()).isEqualTo(SubscriptionSource.ACCESS_CODE);
        assertThat(result.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        assertThat(result.getEndsAt()).isEqualTo(endsAt);
        assertThat(result.getExternalSubscriptionId()).isNull();
        verify(subscriptionRepository, never()).save(accessCode);
        verify(eventPublisher, never()).publishEvent(any());
    }

    @Test
    void stripeUpsertPreservesAccessCodeGrantFoundByExternalId() {
        User user = user();
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        SubscriptionProduct product = product();
        when(subscriptionProductService.requireProduct(TENANT_ID, PRODUCT_ID)).thenReturn(product);
        Subscription accessCode = subscription(SubscriptionSource.ACCESS_CODE, SubscriptionStatus.ACTIVE);
        accessCode.setExternalSubscriptionId("sub_recorded");
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_recorded"))
                .thenReturn(Optional.of(accessCode));

        Subscription result = service.upsertStripeSubscription(
                TENANT_ID,
                USER_ID,
                PRODUCT_ID,
                "sub_recorded",
                "cus_1",
                SubscriptionStatus.CANCELED,
                null,
                null, false, false, false
        );

        assertThat(result).isSameAs(accessCode);
        assertThat(result.getSource()).isEqualTo(SubscriptionSource.ACCESS_CODE);
        assertThat(result.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        verify(subscriptionRepository, never()).save(accessCode);
    }

    @Test
    void stripeUpsertAdoptsCanceledAccessCodeRow() {
        User user = user();
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        SubscriptionProduct product = product();
        when(subscriptionProductService.requireProduct(TENANT_ID, PRODUCT_ID)).thenReturn(product);
        Subscription expired = subscription(SubscriptionSource.ACCESS_CODE, SubscriptionStatus.CANCELED);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_new"))
                .thenReturn(Optional.empty());
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(TENANT_ID, USER_ID, PRODUCT_ID))
                .thenReturn(Optional.of(expired));
        when(subscriptionRepository.save(expired)).thenReturn(expired);

        Subscription result = service.upsertStripeSubscription(
                TENANT_ID,
                USER_ID,
                PRODUCT_ID,
                "sub_new",
                "cus_1",
                SubscriptionStatus.ACTIVE,
                null,
                null, false, false, false
        );

        assertThat(result.getSource()).isEqualTo(SubscriptionSource.STRIPE);
        assertThat(result.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        assertThat(result.getExternalSubscriptionId()).isEqualTo("sub_new");
    }

    @Test
    void stripeUpsertRefusesToRebindAnExistingStripeSubscription() {
        // #534: the row is keyed by (tenant, user, product), so binding a second Stripe
        // subscription to it would orphan the first — still billed, nothing left to cancel.
        User user = user();
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        SubscriptionProduct product = product();
        when(subscriptionProductService.requireProduct(TENANT_ID, PRODUCT_ID)).thenReturn(product);

        Subscription existing = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.ACTIVE);
        existing.setExternalSubscriptionId("sub_old");
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_new"))
                .thenReturn(Optional.empty());
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(TENANT_ID, USER_ID, PRODUCT_ID))
                .thenReturn(Optional.of(existing));

        assertThatThrownBy(() -> service.upsertStripeSubscription(
                TENANT_ID,
                USER_ID,
                PRODUCT_ID,
                "sub_new",
                "cus_1",
                SubscriptionStatus.ACTIVE,
                null,
                null, false, false, false
        ))
                .isInstanceOf(StripeSubscriptionRebindRefusedException.class)
                .hasMessageContaining("Refusing to rebind")
                .satisfies(ex -> {
                    StripeSubscriptionRebindRefusedException refused =
                            (StripeSubscriptionRebindRefusedException) ex;
                    assertThat(refused.getTenantId()).isEqualTo(TENANT_ID);
                    assertThat(refused.getRefusedExternalSubscriptionId()).isEqualTo("sub_new");
                });

        assertThat(existing.getExternalSubscriptionId()).isEqualTo("sub_old");
    }

    @Test
    void rebindRefusalDoesNotCommitStatusOrPeriodEnd() {
        User user = user();
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        SubscriptionProduct product = product();
        when(subscriptionProductService.requireProduct(TENANT_ID, PRODUCT_ID)).thenReturn(product);

        Subscription existing = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.PAST_DUE);
        existing.setExternalSubscriptionId("sub_old");
        Instant periodEnd = Instant.parse("2026-12-01T00:00:00Z");
        existing.setEndsAt(periodEnd);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_new"))
                .thenReturn(Optional.empty());
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(TENANT_ID, USER_ID, PRODUCT_ID))
                .thenReturn(Optional.of(existing));

        assertThatThrownBy(() -> service.upsertStripeSubscription(
                TENANT_ID,
                USER_ID,
                PRODUCT_ID,
                "sub_new",
                "cus_1",
                SubscriptionStatus.ACTIVE,
                Instant.parse("2027-01-01T00:00:00Z"),
                null, false, false, false
        )).isInstanceOf(StripeSubscriptionRebindRefusedException.class);

        assertThat(existing.getStatus()).isEqualTo(SubscriptionStatus.PAST_DUE);
        assertThat(existing.getEndsAt()).isEqualTo(periodEnd);
        assertThat(existing.getExternalSubscriptionId()).isEqualTo("sub_old");
    }

    @Test
    void stripeUpsertKeepsManualGrantFoundByExternalId() {
        User user = user();
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        SubscriptionProduct product = product();
        when(subscriptionProductService.requireProduct(TENANT_ID, PRODUCT_ID)).thenReturn(product);

        Subscription manual = subscription(SubscriptionSource.MANUAL, SubscriptionStatus.ACTIVE);
        manual.setExternalSubscriptionId("sub_recorded");
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_recorded"))
                .thenReturn(Optional.of(manual));

        Subscription result = service.upsertStripeSubscription(
                TENANT_ID,
                USER_ID,
                PRODUCT_ID,
                "sub_recorded",
                "cus_1",
                SubscriptionStatus.PAST_DUE,
                null,
                null, false, false, false
        );

        assertThat(result).isSameAs(manual);
        assertThat(result.getSource()).isEqualTo(SubscriptionSource.MANUAL);
        assertThat(result.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
    }

    @Test
    void canceledRowActivatesOnlyWithLiveConfirmation() {
        User user = user();
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        SubscriptionProduct product = product();
        when(subscriptionProductService.requireProduct(TENANT_ID, PRODUCT_ID)).thenReturn(product);

        Subscription canceled = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.CANCELED);
        canceled.setExternalSubscriptionId("sub_recorded");
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_recorded"))
                .thenReturn(Optional.of(canceled));
        when(subscriptionRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));

        Subscription refused = service.upsertStripeSubscription(
                TENANT_ID, USER_ID, PRODUCT_ID, "sub_recorded", "cus_1",
                SubscriptionStatus.ACTIVE, null, null, false, false, false);
        assertThat(refused.getStatus()).isEqualTo(SubscriptionStatus.CANCELED);

        Subscription confirmed = service.upsertStripeSubscription(
                TENANT_ID, USER_ID, PRODUCT_ID, "sub_recorded", "cus_1",
                SubscriptionStatus.ACTIVE, null, null, true);
        assertThat(confirmed.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
    }

    @Test
    void firstUpsertOfANewActiveSubscriptionPublishesActivationEvent() {
        User user = user();
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        when(subscriptionProductService.requireProduct(TENANT_ID, PRODUCT_ID)).thenReturn(product());
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_first"))
                .thenReturn(Optional.empty());
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(TENANT_ID, USER_ID, PRODUCT_ID))
                .thenReturn(Optional.empty());
        when(subscriptionRepository.save(any(Subscription.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        Subscription result = service.upsertStripeSubscription(
                TENANT_ID, USER_ID, PRODUCT_ID, "sub_first", "cus_1",
                SubscriptionStatus.ACTIVE, null, null, false, false, false);

        assertThat(result.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        verify(eventPublisher).publishEvent(any(TenantEntitlementsChangedEvent.class));
        verify(eventPublisher).publishEvent(any(SubscriptionMembershipActivatedEvent.class));
    }

    @Test
    void aOneTimeCheckoutWithoutSubscriptionIdReactivatesACanceledRow() {
        User user = user();
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        SubscriptionProduct product = product();
        when(subscriptionProductService.requireProduct(TENANT_ID, PRODUCT_ID)).thenReturn(product);

        Subscription canceled = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.CANCELED);
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(TENANT_ID, USER_ID, PRODUCT_ID))
                .thenReturn(Optional.of(canceled));
        when(subscriptionRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));

        Subscription result = service.upsertStripeSubscription(
                TENANT_ID, USER_ID, PRODUCT_ID, null, "cus_1",
                SubscriptionStatus.ACTIVE, null, null, false, false, false);

        assertThat(result.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
    }

    @Test
    void stripeUpsertRebindsACanceledStripeRowToANewSubscription() {
        // #705: a canceled row is terminal at Stripe, so a returning customer's new
        // subscription must take the row over instead of paying into a void.
        User user = user();
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        SubscriptionProduct product = product();
        when(subscriptionProductService.requireProduct(TENANT_ID, PRODUCT_ID)).thenReturn(product);

        Subscription existing = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.CANCELED);
        existing.setExternalSubscriptionId("sub_old");
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_new"))
                .thenReturn(Optional.empty());
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(TENANT_ID, USER_ID, PRODUCT_ID))
                .thenReturn(Optional.of(existing));
        when(subscriptionRepository.save(any(Subscription.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        Subscription result = service.upsertStripeSubscription(
                TENANT_ID,
                USER_ID,
                PRODUCT_ID,
                "sub_new",
                "cus_1",
                SubscriptionStatus.ACTIVE,
                null,
                null, false, false, false
        );

        assertThat(result.getExternalSubscriptionId()).isEqualTo("sub_new");
        assertThat(result.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
    }

    @Test
    void oneTimeCheckoutClearsAStaleSubscriptionIdOnAReusedRow() {
        // #1410: a CANCELED row reused for a one-time purchase kept sub_old, so the refund path
        // skipped it (it looked like a recurring subscription) and the buyer kept access.
        User user = user();
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        when(subscriptionProductService.requireProduct(TENANT_ID, PRODUCT_ID)).thenReturn(product());
        Subscription canceled = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.CANCELED);
        canceled.setExternalSubscriptionId("sub_old");
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(TENANT_ID, USER_ID, PRODUCT_ID))
                .thenReturn(Optional.of(canceled));
        when(subscriptionRepository.save(any(Subscription.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        Subscription result = service.upsertStripeSubscription(
                TENANT_ID, USER_ID, PRODUCT_ID, null, "cus_1",
                SubscriptionStatus.ACTIVE, null, "pi_new", false, true, false);

        assertThat(result.getExternalSubscriptionId()).isNull();
        assertThat(result.getExternalPaymentId()).isEqualTo("pi_new");
        assertThat(result.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
    }

    @Test
    void aRecurringEventDoesNotRebindAOneTimeRow() {
        User user = user();
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        when(subscriptionProductService.requireProduct(TENANT_ID, PRODUCT_ID)).thenReturn(product());
        Subscription oneTime = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.CANCELED);
        oneTime.setExternalSubscriptionId(null);
        oneTime.setExternalPaymentId("pi_old");
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(TENANT_ID, USER_ID, PRODUCT_ID))
                .thenReturn(Optional.of(oneTime));

        Subscription result = service.upsertStripeSubscription(
                TENANT_ID, USER_ID, PRODUCT_ID, "sub_old", "cus_1",
                SubscriptionStatus.ACTIVE, null, null, false, false, false);

        assertThat(result.getExternalSubscriptionId()).isNull();
        assertThat(result.getExternalPaymentId()).isEqualTo("pi_old");
        assertThat(result.getStatus()).isEqualTo(SubscriptionStatus.CANCELED);
        verify(subscriptionRepository, never()).save(oneTime);
    }

    @Test
    void aCheckoutCompletionMayRebindAOneTimeRowToANewSubscription() {
        User user = user();
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        when(subscriptionProductService.requireProduct(TENANT_ID, PRODUCT_ID)).thenReturn(product());
        Subscription oneTime = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.CANCELED);
        oneTime.setExternalSubscriptionId(null);
        oneTime.setExternalPaymentId("pi_old");
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(TENANT_ID, USER_ID, PRODUCT_ID))
                .thenReturn(Optional.of(oneTime));
        when(subscriptionRepository.save(any(Subscription.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        Subscription result = service.upsertStripeSubscription(
                TENANT_ID, USER_ID, PRODUCT_ID, "sub_new", "cus_1",
                SubscriptionStatus.ACTIVE, null, null, false, false, true);

        assertThat(result.getExternalSubscriptionId()).isEqualTo("sub_new");
        assertThat(result.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
    }

    @Test
    void cancelStripeOneTimeByPaymentIdRevokesTheOneTimeRow() {
        Subscription oneTime = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.ACTIVE);
        oneTime.setExternalSubscriptionId(null);
        oneTime.setExternalPaymentId("pi_new");
        when(subscriptionRepository.findByTenantIdAndExternalPaymentId(TENANT_ID, "pi_new"))
                .thenReturn(Optional.of(oneTime));

        service.cancelStripeOneTimeByPaymentId(TENANT_ID, "pi_new");

        assertThat(oneTime.getStatus()).isEqualTo(SubscriptionStatus.CANCELED);
        verify(subscriptionRepository).save(oneTime);
    }

    @Test
    void cancelStripeOneTimeByPaymentIdLeavesARecurringRowAlone() {
        Subscription recurring = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.ACTIVE);
        recurring.setExternalSubscriptionId("sub_live");
        recurring.setExternalPaymentId("pi_old");
        when(subscriptionRepository.findByTenantIdAndExternalPaymentId(TENANT_ID, "pi_old"))
                .thenReturn(Optional.of(recurring));

        service.cancelStripeOneTimeByPaymentId(TENANT_ID, "pi_old");

        assertThat(recurring.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        verify(subscriptionRepository, never()).save(recurring);
    }

    @Test
    void planChangeMergesIntoAnExistingCanceledRowForTheNewProduct() {
        // #1395: a subscription whose live price moved to another product must not rewrite its
        // product in place, because that violates (tenant, user, product) when a historical row
        // for the new product exists.
        User user = user();
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        SubscriptionProduct newProduct = product(8L);
        when(subscriptionProductService.requireProduct(TENANT_ID, 8L)).thenReturn(newProduct);

        Subscription current = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.ACTIVE);
        current.setExternalSubscriptionId("sub_a");
        Subscription canceledTarget = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.CANCELED);
        canceledTarget.setProduct(newProduct);

        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_a"))
                .thenReturn(Optional.of(current));
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(TENANT_ID, USER_ID, 8L))
                .thenReturn(Optional.of(canceledTarget));
        when(subscriptionRepository.save(any(Subscription.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        Subscription result = service.upsertStripeSubscription(
                TENANT_ID, USER_ID, 8L, "sub_a", "cus_1", SubscriptionStatus.ACTIVE,
                Instant.parse("2027-01-01T00:00:00Z"), null, false, false, false);

        assertThat(result).isSameAs(canceledTarget);
        assertThat(result.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        assertThat(result.getExternalSubscriptionId()).isEqualTo("sub_a");
        assertThat(current.getStatus()).isEqualTo(SubscriptionStatus.CANCELED);
        assertThat(current.getExternalSubscriptionId()).isNull();
    }

    @Test
    void stripeUpsertAdoptsCanceledManualRow() {
        User user = user();
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        SubscriptionProduct product = product();
        when(subscriptionProductService.requireProduct(TENANT_ID, PRODUCT_ID)).thenReturn(product);
        Subscription revoked = subscription(SubscriptionSource.MANUAL, SubscriptionStatus.CANCELED);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_new"))
                .thenReturn(Optional.empty());
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(TENANT_ID, USER_ID, PRODUCT_ID))
                .thenReturn(Optional.of(revoked));
        when(subscriptionRepository.save(revoked)).thenReturn(revoked);

        Subscription result = service.upsertStripeSubscription(
                TENANT_ID,
                USER_ID,
                PRODUCT_ID,
                "sub_new",
                "cus_1",
                SubscriptionStatus.ACTIVE,
                null,
                null, false, false, false
        );

        assertThat(result.getSource()).isEqualTo(SubscriptionSource.STRIPE);
        assertThat(result.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        assertThat(result.getExternalSubscriptionId()).isEqualTo("sub_new");
    }

    @Test
    void externalIdSyncIgnoresPastDueForCanceledRow() {
        Subscription canceled = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.CANCELED);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_c"))
                .thenReturn(Optional.of(canceled));

        service.syncStripeSubscriptionByExternalId(
                TENANT_ID,
                "sub_c",
                SubscriptionStatus.PAST_DUE,
                null
        );

        // Issue #306: a stale invoice.payment_failed after `deleted` must not rewrite CANCELED.
        assertThat(canceled.getStatus()).isEqualTo(SubscriptionStatus.CANCELED);
        verify(subscriptionRepository, never()).save(canceled);
    }

    @Test
    void stripeUpsertIgnoresIncompleteForCanceledRow() {
        User user = user();
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        SubscriptionProduct product = product();
        when(subscriptionProductService.requireProduct(TENANT_ID, PRODUCT_ID)).thenReturn(product);
        Subscription canceled = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.CANCELED);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_x"))
                .thenReturn(Optional.of(canceled));

        Subscription result = service.upsertStripeSubscription(
                TENANT_ID,
                USER_ID,
                PRODUCT_ID,
                "sub_x",
                "cus_1",
                SubscriptionStatus.INCOMPLETE,
                null,
                null, false, false, false
        );

        assertThat(result.getStatus()).isEqualTo(SubscriptionStatus.CANCELED);
        verify(subscriptionRepository, never()).save(canceled);
    }

    @Test
    void markInvoicePaidReactivatesAndRefreshesPeriodEnd() {
        Subscription overdue = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.PAST_DUE);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_9"))
                .thenReturn(Optional.of(overdue));
        when(subscriptionRepository.save(overdue)).thenReturn(overdue);
        Instant endsAt = Instant.parse("2026-10-01T00:00:00Z");

        service.markInvoicePaid(TENANT_ID, "sub_9", endsAt);

        assertThat(overdue.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        assertThat(overdue.getEndsAt()).isEqualTo(endsAt);
        verify(eventPublisher).publishEvent(any(TenantEntitlementsChangedEvent.class));
        verify(eventPublisher).publishEvent(any(SubscriptionMembershipActivatedEvent.class));
    }

    @Test
    void markInvoicePaidKeepsPeriodEndWhenInvoiceHasNone() {
        Subscription overdue = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.INCOMPLETE);
        Instant existingEnd = Instant.parse("2026-09-01T00:00:00Z");
        overdue.setEndsAt(existingEnd);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_9"))
                .thenReturn(Optional.of(overdue));
        when(subscriptionRepository.save(overdue)).thenReturn(overdue);

        service.markInvoicePaid(TENANT_ID, "sub_9", null);

        assertThat(overdue.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        assertThat(overdue.getEndsAt()).isEqualTo(existingEnd);
        verify(eventPublisher).publishEvent(any(SubscriptionMembershipActivatedEvent.class));
    }

    @Test
    void markInvoicePaidNoOpsWhenAlreadyActive() {
        Subscription active = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.ACTIVE);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_9"))
                .thenReturn(Optional.of(active));

        service.markInvoicePaid(TENANT_ID, "sub_9", Instant.parse("2026-10-01T00:00:00Z"));

        verify(subscriptionRepository, never()).save(active);
        verify(eventPublisher, never()).publishEvent(any());
    }

    @Test
    void externalIdSyncDoesNotChangeManualEntitlement() {
        Subscription manual = subscription(SubscriptionSource.MANUAL, SubscriptionStatus.ACTIVE);
        Instant existingEnd = Instant.parse("2027-01-01T00:00:00Z");
        manual.setEndsAt(existingEnd);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_late"))
                .thenReturn(Optional.of(manual));

        service.syncStripeSubscriptionByExternalId(
                TENANT_ID,
                "sub_late",
                SubscriptionStatus.CANCELED,
                Instant.parse("2026-10-01T00:00:00Z")
        );

        assertThat(manual.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        assertThat(manual.getEndsAt()).isEqualTo(existingEnd);
        verify(subscriptionRepository, never()).save(manual);
    }

    @Test
    void externalIdSyncDoesNotChangeAccessCodeEntitlement() {
        Subscription accessCode = subscription(SubscriptionSource.ACCESS_CODE, SubscriptionStatus.ACTIVE);
        Instant existingEnd = Instant.parse("2027-01-01T00:00:00Z");
        accessCode.setEndsAt(existingEnd);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_late"))
                .thenReturn(Optional.of(accessCode));

        service.syncStripeSubscriptionByExternalId(
                TENANT_ID,
                "sub_late",
                SubscriptionStatus.CANCELED,
                Instant.parse("2026-10-01T00:00:00Z")
        );

        assertThat(accessCode.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        assertThat(accessCode.getEndsAt()).isEqualTo(existingEnd);
        verify(subscriptionRepository, never()).save(accessCode);
    }

    private static User user() {
        User user = new User();
        user.setId(USER_ID);
        user.setEmail("user@example.com");
        return user;
    }

    private static SubscriptionProduct product() {
        return product(PRODUCT_ID);
    }

    private static SubscriptionProduct product(Long id) {
        SubscriptionProduct product = new SubscriptionProduct();
        product.setId(id);
        product.setActive(true);
        return product;
    }

    private static Subscription subscription(SubscriptionSource source, SubscriptionStatus status) {
        Subscription subscription = new Subscription();
        subscription.setUser(user());
        subscription.setProduct(product());
        subscription.setSource(source);
        subscription.setStatus(status);
        return subscription;
    }
    @Test
    void upsertDeclaresNoRollbackForRebindRefuse() throws Exception {
        // Guards the webhook write-TX commit path: nested REQUIRED must not mark rollback-only
        // when StripeSubscriptionRebindRefusedException is thrown (#944 review).
        Method method = StripeSubscriptionSyncService.class.getMethod(
                "upsertStripeSubscription",
                Long.class,
                Long.class,
                Long.class,
                String.class,
                String.class,
                SubscriptionStatus.class,
                Instant.class,
                String.class,
                boolean.class,
                boolean.class,
                boolean.class);
        Transactional transactional = method.getAnnotation(Transactional.class);
        assertThat(transactional).isNotNull();
        assertThat(transactional.noRollbackFor())
                .containsExactly(StripeSubscriptionRebindRefusedException.class);
    }


    @Test
    void appliesStatusByProductWhenTheExternalIdMoved() {
        Subscription moved = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.ACTIVE);
        moved.setExternalSubscriptionId("sub_a");
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(
                TENANT_ID, USER_ID, PRODUCT_ID)).thenReturn(Optional.of(moved));
        when(subscriptionRepository.save(any(Subscription.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        service.applyStatusByProductIfExternalIdMatches(
                TENANT_ID, USER_ID, PRODUCT_ID, "sub_a", SubscriptionStatus.CANCELED, null);

        assertThat(moved.getStatus()).isEqualTo(SubscriptionStatus.CANCELED);
    }

    @Test
    void doesNotTouchARowBoundToADifferentSubscription() {
        Subscription reSubscribed = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.ACTIVE);
        reSubscribed.setExternalSubscriptionId("sub_new");
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(
                TENANT_ID, USER_ID, PRODUCT_ID)).thenReturn(Optional.of(reSubscribed));

        service.applyStatusByProductIfExternalIdMatches(
                TENANT_ID, USER_ID, PRODUCT_ID, "sub_old", SubscriptionStatus.CANCELED, null);

        assertThat(reSubscribed.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        verify(subscriptionRepository, never()).save(reSubscribed);
    }

    @Test
    void byProductFallbackLeavesAManualGrantAlone() {
        Subscription manual = subscription(SubscriptionSource.MANUAL, SubscriptionStatus.ACTIVE);
        manual.setExternalSubscriptionId("sub_recorded");
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(
                TENANT_ID, USER_ID, PRODUCT_ID)).thenReturn(Optional.of(manual));

        service.applyStatusByProductIfExternalIdMatches(
                TENANT_ID, USER_ID, PRODUCT_ID, "sub_recorded", SubscriptionStatus.CANCELED, null);

        assertThat(manual.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        verify(subscriptionRepository, never()).save(manual);
    }

    @Test
    void byProductFallbackLeavesAnAccessCodeGrantAlone() {
        Subscription accessCode = subscription(SubscriptionSource.ACCESS_CODE, SubscriptionStatus.ACTIVE);
        accessCode.setExternalSubscriptionId("sub_recorded");
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(
                TENANT_ID, USER_ID, PRODUCT_ID)).thenReturn(Optional.of(accessCode));

        service.applyStatusByProductIfExternalIdMatches(
                TENANT_ID, USER_ID, PRODUCT_ID, "sub_recorded", SubscriptionStatus.CANCELED, null);

        assertThat(accessCode.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        verify(subscriptionRepository, never()).save(accessCode);
    }

    @Test
    void byProductFallbackDoesNotRewriteACanceledRowToPastDue() {
        Subscription canceled = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.CANCELED);
        canceled.setExternalSubscriptionId("sub_recorded");
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(
                TENANT_ID, USER_ID, PRODUCT_ID)).thenReturn(Optional.of(canceled));

        service.applyStatusByProductIfExternalIdMatches(
                TENANT_ID, USER_ID, PRODUCT_ID, "sub_recorded", SubscriptionStatus.PAST_DUE, null);

        assertThat(canceled.getStatus()).isEqualTo(SubscriptionStatus.CANCELED);
        verify(subscriptionRepository, never()).save(canceled);
    }

    @Test
    void cancelIfOpenCancelsAnIncompleteRow() {
        Subscription open = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.INCOMPLETE);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_open"))
                .thenReturn(Optional.of(open));
        when(subscriptionRepository.save(open)).thenReturn(open);

        service.cancelIfOpen(TENANT_ID, "sub_open");

        org.assertj.core.api.Assertions.assertThat(open.getStatus())
                .isEqualTo(SubscriptionStatus.CANCELED);
        org.mockito.Mockito.verify(subscriptionRepository).save(open);
    }

    @Test
    void cancelIfOpenLeavesAnAccessCodeGrantAlone() {
        Subscription accessCode = subscription(SubscriptionSource.ACCESS_CODE, SubscriptionStatus.INCOMPLETE);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_open"))
                .thenReturn(Optional.of(accessCode));

        service.cancelIfOpen(TENANT_ID, "sub_open");

        assertThat(accessCode.getStatus()).isEqualTo(SubscriptionStatus.INCOMPLETE);
        verify(subscriptionRepository, never()).save(accessCode);
    }

    @Test
    void cancelIfOpenLeavesAnActiveRowAlone() {
        Subscription active = subscription(SubscriptionSource.STRIPE, SubscriptionStatus.ACTIVE);
        when(subscriptionRepository.findByTenantIdAndExternalSubscriptionIdForUpdate(TENANT_ID, "sub_active"))
                .thenReturn(Optional.of(active));

        service.cancelIfOpen(TENANT_ID, "sub_active");

        org.assertj.core.api.Assertions.assertThat(active.getStatus())
                .isEqualTo(SubscriptionStatus.ACTIVE);
        org.mockito.Mockito.verify(subscriptionRepository, org.mockito.Mockito.never()).save(active);
    }
}
