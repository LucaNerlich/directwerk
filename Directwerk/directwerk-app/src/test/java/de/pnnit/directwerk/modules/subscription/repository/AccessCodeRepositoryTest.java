package de.pnnit.directwerk.modules.subscription.repository;

import static org.assertj.core.api.Assertions.assertThat;

import de.pnnit.directwerk.modules.core.entity.Auditable;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantStatus;
import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.core.entity.UserStatus;
import de.pnnit.directwerk.modules.subscription.entity.AccessCode;
import de.pnnit.directwerk.modules.subscription.entity.OfferingType;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionProduct;
import java.time.Instant;
import org.hibernate.Hibernate;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.ActiveProfiles;

@DataJpaTest
@ActiveProfiles("test")
class AccessCodeRepositoryTest {

    private static final Instant NOW = Instant.parse("2026-01-01T00:00:00Z");

    @Autowired
    private AccessCodeRepository accessCodeRepository;

    @Autowired
    private TestEntityManager entityManager;

    @Test
    void detailedPageHydratesProductAndRedeemerNewestFirst() {
        Tenant tenant = persistTenant("alpha");
        SubscriptionProduct product = persistProduct(tenant);
        User redeemer = persistUser("reader@example.test");
        AccessCode older = persistCode(tenant, product, "ABCD-EFGH-JKLM-NPQR");
        AccessCode newer = persistCode(tenant, product, "WXYZ-2345-6789-ABCD");
        newer.setRedeemedByUser(redeemer);
        newer.setRedeemedAt(NOW);
        entityManager.flush();
        entityManager.clear();

        var page = accessCodeRepository.findDetailedByTenantId(tenant.getId(), PageRequest.of(0, 10));

        assertThat(page).extracting(AccessCode::getId).containsExactly(newer.getId(), older.getId());
        assertThat(page.getFirst().getProduct().getTitle()).isEqualTo("Fan");
        assertThat(page.getFirst().getRedeemedByUser().getEmail()).isEqualTo("reader@example.test");
        assertThat(Hibernate.isInitialized(page.getFirst().getProduct())).isTrue();
        assertThat(Hibernate.isInitialized(page.getFirst().getRedeemedByUser())).isTrue();
        assertThat(accessCodeRepository.countByTenantId(tenant.getId())).isEqualTo(2L);
        assertThat(accessCodeRepository.existsByTenantIdAndCode(tenant.getId(), "ABCD-EFGH-JKLM-NPQR"))
                .isTrue();
    }

    @Test
    void lockedDetailedLookupHydratesProductAndRedeemer() {
        Tenant tenant = persistTenant("gamma");
        SubscriptionProduct product = persistProduct(tenant);
        User redeemer = persistUser("reader@example.test");
        AccessCode code = persistCode(tenant, product, "ABCD-EFGH-JKLM-NPQR");
        code.setRedeemedByUser(redeemer);
        code.setRedeemedAt(NOW);
        entityManager.flush();
        entityManager.clear();

        AccessCode loaded = accessCodeRepository
                .findDetailedByIdAndTenantIdForUpdate(code.getId(), tenant.getId())
                .orElseThrow();

        assertThat(loaded.getProduct().getTitle()).isEqualTo("Fan");
        assertThat(loaded.getRedeemedByUser().getEmail()).isEqualTo("reader@example.test");
        assertThat(Hibernate.isInitialized(loaded.getProduct())).isTrue();
        assertThat(Hibernate.isInitialized(loaded.getRedeemedByUser())).isTrue();
    }

    @Test
    void lockedLookupInitializesProductForRedemption() {
        Tenant tenant = persistTenant("beta");
        SubscriptionProduct product = persistProduct(tenant);
        AccessCode code = persistCode(tenant, product, "WXYZ-2345-6789-ABCD");
        entityManager.flush();
        entityManager.clear();

        AccessCode loaded = accessCodeRepository
                .findByTenantIdAndCodeForUpdate(tenant.getId(), code.getCode())
                .orElseThrow();

        assertThat(loaded.getProduct().getTitle()).isEqualTo("Fan");
        assertThat(Hibernate.isInitialized(loaded.getProduct())).isTrue();
    }

    private Tenant persistTenant(String slug) {
        Tenant tenant = new Tenant();
        tenant.setSlug(slug);
        tenant.setName(slug);
        tenant.setStatus(TenantStatus.ACTIVE);
        return entityManager.persist(stamp(tenant));
    }

    private SubscriptionProduct persistProduct(Tenant tenant) {
        SubscriptionProduct product = new SubscriptionProduct();
        product.setTenant(tenant);
        product.setSlug("fan");
        product.setTitle("Fan");
        product.setOfferingType(OfferingType.LEVEL);
        return entityManager.persist(stamp(product));
    }

    private User persistUser(String email) {
        User user = new User();
        user.setEmail(email);
        user.setPasswordHash("hash");
        user.setStatus(UserStatus.ACTIVE);
        return entityManager.persist(stamp(user));
    }

    private AccessCode persistCode(Tenant tenant, SubscriptionProduct product, String code) {
        AccessCode accessCode = new AccessCode();
        accessCode.setTenant(tenant);
        accessCode.setProduct(product);
        accessCode.setCode(code);
        accessCode.setDurationDays(30);
        accessCode.setActive(true);
        return entityManager.persist(stamp(accessCode));
    }

    private static <T extends Auditable> T stamp(T entity) {
        entity.setCreatedAt(NOW);
        entity.setUpdatedAt(NOW);
        return entity;
    }
}
