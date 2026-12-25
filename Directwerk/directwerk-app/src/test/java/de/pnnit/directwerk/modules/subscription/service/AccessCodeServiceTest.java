package de.pnnit.directwerk.modules.subscription.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.content.TenantEntitlementsChangedEvent;
import de.pnnit.directwerk.modules.core.entity.MembershipStatus;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantMembership;
import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.core.repository.TenantMembershipRepository;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.core.repository.UserRepository;
import de.pnnit.directwerk.modules.subscription.entity.AccessCode;
import de.pnnit.directwerk.modules.subscription.entity.OfferingType;
import de.pnnit.directwerk.modules.subscription.entity.Subscription;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionProduct;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionSource;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus;
import de.pnnit.directwerk.modules.subscription.exception.AccessCodeException;
import de.pnnit.directwerk.modules.subscription.repository.AccessCodeRepository;
import de.pnnit.directwerk.modules.subscription.repository.SubscriptionRepository;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Pageable;

@ExtendWith(MockitoExtension.class)
class AccessCodeServiceTest {

    private static final Long TENANT_ID = 10L;
    private static final Long USER_ID = 5L;
    private static final Long PRODUCT_ID = 7L;
    private static final String CODE = "ABCD-EFGH-JKLM-NPQR";

    @Mock
    private AccessCodeRepository accessCodeRepository;

    @Mock
    private SubscriptionRepository subscriptionRepository;

    @Mock
    private SubscriptionProductService subscriptionProductService;

    @Mock
    private TenantRepository tenantRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private TenantMembershipRepository tenantMembershipRepository;

    @Mock
    private ApplicationEventPublisher eventPublisher;

    private AccessCodeService service;

    @BeforeEach
    void setUp() {
        service = new AccessCodeService(
                accessCodeRepository,
                subscriptionRepository,
                subscriptionProductService,
                tenantRepository,
                userRepository,
                tenantMembershipRepository,
                eventPublisher
        );
    }

    @Test
    void createCodesGeneratesRequestedNumberOfUniqueCodesForActiveLevel() {
        SubscriptionProduct product = levelProduct(true);
        Tenant tenant = new Tenant();
        when(subscriptionProductService.requireProduct(TENANT_ID, PRODUCT_ID)).thenReturn(product);
        when(tenantRepository.getReferenceById(TENANT_ID)).thenReturn(tenant);
        when(accessCodeRepository.existsByTenantIdAndCode(eq(TENANT_ID), any())).thenReturn(false);
        when(accessCodeRepository.saveAll(any())).thenAnswer(invocation -> invocation.getArgument(0));

        List<AccessCode> created = service.createCodes(TENANT_ID, PRODUCT_ID, 30, 3);

        assertThat(created).hasSize(3);
        assertThat(created).allSatisfy(code -> {
            assertThat(code.getCode()).matches("^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$");
            assertThat(AccessCodeCodes.normalize(code.getCode())).isEqualTo(code.getCode());
            assertThat(code.getDurationDays()).isEqualTo(30);
            assertThat(code.isActive()).isTrue();
            assertThat(code.getProduct()).isSameAs(product);
            assertThat(code.getTenant()).isSameAs(tenant);
        });
        assertThat(created.stream().map(AccessCode::getCode).distinct()).hasSize(3);
    }

    @Test
    void createCodesRejectsPackageOrInactiveProduct() {
        SubscriptionProduct packageProduct = levelProduct(true);
        packageProduct.setOfferingType(OfferingType.PACKAGE);
        when(subscriptionProductService.requireProduct(TENANT_ID, PRODUCT_ID)).thenReturn(packageProduct);

        assertThatThrownBy(() -> service.createCodes(TENANT_ID, PRODUCT_ID, 30, 1))
                .isInstanceOf(AccessCodeException.class)
                .hasMessageContaining("active level product");

        SubscriptionProduct inactive = levelProduct(false);
        when(subscriptionProductService.requireProduct(TENANT_ID, PRODUCT_ID)).thenReturn(inactive);

        assertThatThrownBy(() -> service.createCodes(TENANT_ID, PRODUCT_ID, 30, 1))
                .isInstanceOf(AccessCodeException.class);
        verify(accessCodeRepository, never()).saveAll(any());
    }

    @Test
    void createCodesRejectsInvalidCountAndDuration() {
        assertThatThrownBy(() -> service.createCodes(TENANT_ID, PRODUCT_ID, 30, 0))
                .isInstanceOf(AccessCodeException.class)
                .hasMessageContaining("between 1 and 100");
        assertThatThrownBy(() -> service.createCodes(TENANT_ID, PRODUCT_ID, 30, 101))
                .isInstanceOf(AccessCodeException.class);
        assertThatThrownBy(() -> service.createCodes(TENANT_ID, PRODUCT_ID, 0, 1))
                .isInstanceOf(AccessCodeException.class)
                .hasMessageContaining("between 1 and 3650");
    }

    @Test
    void normalizationAcceptsLowercaseAndSeparators() {
        assertThat(AccessCodeCodes.normalize("abcd efgh-jklm npqr")).isEqualTo(CODE);
        assertThat(AccessCodeCodes.normalize("ABCD-EFGH-JKLM-NPQI")).isNull();
        assertThat(AccessCodeCodes.normalize("short")).isNull();
    }

    @Test
    void listCodesPassesOffsetAndCountIsDelegated() {
        when(accessCodeRepository.findDetailedByTenantId(eq(TENANT_ID), any(Pageable.class)))
                .thenReturn(List.of(new AccessCode()));
        when(accessCodeRepository.countByTenantId(TENANT_ID)).thenReturn(4L);
        ArgumentCaptor<Pageable> page = ArgumentCaptor.forClass(Pageable.class);

        assertThat(service.listCodes(TENANT_ID, 2, 25)).hasSize(1);
        assertThat(service.countCodes(TENANT_ID)).isEqualTo(4L);

        verify(accessCodeRepository).findDetailedByTenantId(eq(TENANT_ID), page.capture());
        assertThat(page.getValue().getOffset()).isEqualTo(50);
        assertThat(page.getValue().getPageSize()).isEqualTo(25);
    }

    @Test
    void deactivateCodeMarksUnredeemedCodeInactive() {
        AccessCode accessCode = accessCode(true, null);
        accessCode.setId(3L);
        when(accessCodeRepository.findDetailedByIdAndTenantIdForUpdate(3L, TENANT_ID))
                .thenReturn(Optional.of(accessCode));
        when(accessCodeRepository.save(accessCode)).thenReturn(accessCode);

        AccessCode result = service.deactivateCode(TENANT_ID, 3L);

        assertThat(result.isActive()).isFalse();
        verify(accessCodeRepository, never()).findDetailedByIdAndTenantId(3L, TENANT_ID);
        verify(accessCodeRepository).save(accessCode);
    }

    @Test
    void deactivateRejectsRedeemedCode() {
        AccessCode accessCode = accessCode(true, Instant.parse("2026-01-01T00:00:00Z"));
        when(accessCodeRepository.findDetailedByIdAndTenantIdForUpdate(3L, TENANT_ID))
                .thenReturn(Optional.of(accessCode));

        assertThatThrownBy(() -> service.deactivateCode(TENANT_ID, 3L))
                .isInstanceOf(AccessCodeException.class)
                .hasMessageContaining("Redeemed");
        verify(accessCodeRepository, never()).save(accessCode);
    }

    @Test
    void redeemCreatesTimedAccessCodeSubscriptionAndConsumesCode() {
        mockRedeemable(accessCode(true, null));
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(TENANT_ID, USER_ID, PRODUCT_ID))
                .thenReturn(Optional.empty());
        when(subscriptionRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        when(accessCodeRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));

        Instant before = Instant.now();
        AccessCodeService.Redemption redemption = service.redeem(TENANT_ID, USER_ID, CODE.toLowerCase());
        Instant after = Instant.now();

        ArgumentCaptor<Subscription> saved = ArgumentCaptor.forClass(Subscription.class);
        verify(subscriptionRepository).save(saved.capture());
        Subscription subscription = saved.getValue();
        assertThat(subscription.getSource()).isEqualTo(SubscriptionSource.ACCESS_CODE);
        assertThat(subscription.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        assertThat(subscription.getProduct().getId()).isEqualTo(PRODUCT_ID);
        assertThat(subscription.getEndsAt())
                .isAfterOrEqualTo(before.plus(Duration.ofDays(30)))
                .isBeforeOrEqualTo(after.plus(Duration.ofDays(30)));
        assertThat(redemption.productTitle()).isEqualTo("Fan");
        assertThat(redemption.accessUntil()).isEqualTo(subscription.getEndsAt());

        ArgumentCaptor<AccessCode> savedCode = ArgumentCaptor.forClass(AccessCode.class);
        verify(accessCodeRepository).save(savedCode.capture());
        assertThat(savedCode.getValue().getRedeemedAt()).isNotNull();
        assertThat(savedCode.getValue().getRedeemedByUser().getId()).isEqualTo(USER_ID);
        verify(eventPublisher).publishEvent(any(TenantEntitlementsChangedEvent.class));
    }

    @Test
    void redeemExtendsExistingActiveAccessCodeSubscription() {
        AccessCode accessCode = accessCode(true, null);
        mockRedeemable(accessCode);
        Instant existingEnd = Instant.now().plus(Duration.ofDays(5));
        Subscription existing = new Subscription();
        existing.setId(2L);
        existing.setTenant(new Tenant());
        existing.setUser(new User());
        existing.setProduct(accessCode.getProduct());
        existing.setSource(SubscriptionSource.ACCESS_CODE);
        existing.setStatus(SubscriptionStatus.ACTIVE);
        existing.setEndsAt(existingEnd);
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(TENANT_ID, USER_ID, PRODUCT_ID))
                .thenReturn(Optional.of(existing));
        when(subscriptionRepository.save(existing)).thenReturn(existing);
        when(accessCodeRepository.save(accessCode)).thenReturn(accessCode);

        AccessCodeService.Redemption redemption = service.redeem(TENANT_ID, USER_ID, CODE);

        assertThat(existing.getEndsAt()).isEqualTo(existingEnd.plus(Duration.ofDays(30)));
        assertThat(redemption.accessUntil()).isEqualTo(existing.getEndsAt());
        assertThat(existing.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
    }

    @Test
    void redeemRejectsInvalidInactiveAndAlreadyRedeemedCodes() {
        assertThatThrownBy(() -> service.redeem(TENANT_ID, USER_ID, "not-a-code"))
                .isInstanceOf(AccessCodeException.class)
                .hasMessageContaining("invalid");

        mockMembershipAndUser();
        when(accessCodeRepository.findByTenantIdAndCodeForUpdate(TENANT_ID, CODE))
                .thenReturn(Optional.of(accessCode(false, null)));
        assertThatThrownBy(() -> service.redeem(TENANT_ID, USER_ID, CODE))
                .isInstanceOf(AccessCodeException.class)
                .hasMessageContaining("invalid");

        when(accessCodeRepository.findByTenantIdAndCodeForUpdate(TENANT_ID, CODE))
                .thenReturn(Optional.of(accessCode(true, Instant.parse("2026-01-01T00:00:00Z"))));
        assertThatThrownBy(() -> service.redeem(TENANT_ID, USER_ID, CODE))
                .isInstanceOf(AccessCodeException.class)
                .hasMessageContaining("already been redeemed");
        verify(subscriptionRepository, never()).save(any());
    }

    @Test
    void redeemRejectsWhenUserAlreadyHasActiveAccessForProduct() {
        AccessCode accessCode = accessCode(true, null);
        mockRedeemable(accessCode);
        Subscription active = new Subscription();
        active.setSource(SubscriptionSource.MANUAL);
        active.setStatus(SubscriptionStatus.ACTIVE);
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(TENANT_ID, USER_ID, PRODUCT_ID))
                .thenReturn(Optional.of(active));

        assertThatThrownBy(() -> service.redeem(TENANT_ID, USER_ID, CODE))
                .isInstanceOf(AccessCodeException.class)
                .hasMessageContaining("already have active access");
        verify(accessCodeRepository, never()).save(any());
    }

    @Test
    void redeemReusesTerminalNonStripeRowAndClearsCanceledStripeIds() {
        AccessCode accessCode = accessCode(true, null);
        mockRedeemable(accessCode);
        Subscription canceled = new Subscription();
        canceled.setTenant(new Tenant());
        canceled.setUser(new User());
        canceled.setProduct(accessCode.getProduct());
        canceled.setSource(SubscriptionSource.STRIPE);
        canceled.setStatus(SubscriptionStatus.CANCELED);
        canceled.setExternalSubscriptionId("sub_old");
        canceled.setExternalPaymentId("in_old");
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(TENANT_ID, USER_ID, PRODUCT_ID))
                .thenReturn(Optional.of(canceled));
        when(subscriptionRepository.save(canceled)).thenReturn(canceled);
        when(accessCodeRepository.save(accessCode)).thenReturn(accessCode);

        service.redeem(TENANT_ID, USER_ID, CODE);

        assertThat(canceled.getSource()).isEqualTo(SubscriptionSource.ACCESS_CODE);
        assertThat(canceled.getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        assertThat(canceled.getExternalSubscriptionId()).isNull();
        assertThat(canceled.getExternalPaymentId()).isNull();
        assertThat(canceled.getEndsAt()).isAfter(Instant.now().plus(Duration.ofDays(29)));
    }

    @Test
    void redeemRejectsNonCanceledStripeRelationship() {
        AccessCode accessCode = accessCode(true, null);
        mockRedeemable(accessCode);
        Subscription pastDue = new Subscription();
        pastDue.setSource(SubscriptionSource.STRIPE);
        pastDue.setStatus(SubscriptionStatus.PAST_DUE);
        pastDue.setExternalSubscriptionId("sub_live");
        when(subscriptionRepository.findByTenantIdAndUserIdAndProductIdForUpdate(TENANT_ID, USER_ID, PRODUCT_ID))
                .thenReturn(Optional.of(pastDue));

        assertThatThrownBy(() -> service.redeem(TENANT_ID, USER_ID, CODE))
                .isInstanceOf(AccessCodeException.class)
                .hasMessageContaining("billing relationship");
    }

    private void mockRedeemable(AccessCode accessCode) {
        mockMembershipAndUser();
        when(accessCodeRepository.findByTenantIdAndCodeForUpdate(TENANT_ID, CODE))
                .thenReturn(Optional.of(accessCode));
    }

    private void mockMembershipAndUser() {
        TenantMembership membership = new TenantMembership();
        membership.setStatus(MembershipStatus.ACTIVE);
        org.mockito.Mockito.lenient()
                .when(tenantMembershipRepository.findByUserIdAndTenantId(USER_ID, TENANT_ID))
                .thenReturn(Optional.of(membership));
        User user = new User();
        user.setId(USER_ID);
        org.mockito.Mockito.lenient()
                .when(userRepository.findById(USER_ID))
                .thenReturn(Optional.of(user));
        Tenant tenant = new Tenant();
        tenant.setId(TENANT_ID);
        org.mockito.Mockito.lenient()
                .when(tenantRepository.getReferenceById(TENANT_ID))
                .thenReturn(tenant);
    }

    private AccessCode accessCode(boolean active, Instant redeemedAt) {
        AccessCode accessCode = new AccessCode();
        accessCode.setId(1L);
        accessCode.setCode(CODE);
        accessCode.setDurationDays(30);
        accessCode.setActive(active);
        accessCode.setRedeemedAt(redeemedAt);
        accessCode.setProduct(levelProduct(true));
        return accessCode;
    }

    private SubscriptionProduct levelProduct(boolean active) {
        SubscriptionProduct product = new SubscriptionProduct();
        product.setId(PRODUCT_ID);
        product.setSlug("fan");
        product.setTitle("Fan");
        product.setOfferingType(OfferingType.LEVEL);
        product.setActive(active);
        return product;
    }
}
