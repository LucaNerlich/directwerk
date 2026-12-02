package de.pnnit.directwerk.modules.podcast.repository;

import static org.assertj.core.api.Assertions.assertThat;

import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantStatus;
import de.pnnit.directwerk.modules.digital.entity.AssetScope;
import de.pnnit.directwerk.modules.digital.entity.AssetStatus;
import de.pnnit.directwerk.modules.digital.entity.AssetType;
import de.pnnit.directwerk.modules.digital.entity.AssetVisibility;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.modules.digital.repository.MediaAssetRepository;
import de.pnnit.directwerk.modules.podcast.entity.Format;
import java.time.Instant;
import org.hibernate.Hibernate;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.test.context.ActiveProfiles;

/**
 * #1193: the episode mapper resolves a format cover through {@code resolveLoaded}, which
 * dereferences the asset's tenant. Formats attached by {@code resolveFormats} come from this
 * lookup, so it must initialize the cover and its tenant like the episode graphs do.
 */
@DataJpaTest
@ActiveProfiles("test")
class FormatRepositoryCoverGraphTest {

    @Autowired
    private FormatRepository formatRepository;

    @Autowired
    private MediaAssetRepository mediaAssetRepository;

    @Autowired
    private TestEntityManager entityManager;

    @Test
    void findByIdAndTenantIdInitializesTheCoverAndItsTenant() {
        Tenant tenant = persistTenant();
        MediaAsset cover = persistCover(tenant);
        Format format = persistFormat(tenant, cover);
        entityManager.flush();
        entityManager.clear();

        Format loaded = formatRepository.findByIdAndTenantId(format.getId(), tenant.getId()).orElseThrow();

        assertThat(Hibernate.isInitialized(loaded.getCoverAsset())).isTrue();
        assertThat(loaded.getCoverAsset().getTenant().getSlug()).isEqualTo("alpha");
    }

    private Tenant persistTenant() {
        Tenant tenant = new Tenant();
        tenant.setSlug("alpha");
        tenant.setName("Alpha");
        tenant.setStatus(TenantStatus.ACTIVE);
        return entityManager.persist(stamp(tenant));
    }

    private MediaAsset persistCover(Tenant tenant) {
        MediaAsset asset = new MediaAsset();
        asset.setTenant(tenant);
        asset.setS3Key("alpha/public/cover.jpg");
        asset.setVisibility(AssetVisibility.PUBLIC);
        asset.setScope(AssetScope.TENANT_PUBLIC);
        asset.setAssetType(AssetType.IMAGE);
        asset.setStatus(AssetStatus.READY);
        return mediaAssetRepository.saveAndFlush(stamp(asset));
    }

    private Format persistFormat(Tenant tenant, MediaAsset cover) {
        Format format = new Format();
        format.setTenant(tenant);
        format.setSlug("main");
        format.setName("Main");
        format.setSortOrder(0);
        format.setActive(true);
        format.setCoverAsset(cover);
        return entityManager.persist(stamp(format));
    }

    /** {@code @DataJpaTest} does not enable Spring Data auditing, so stamp the audit columns. */
    private static <T extends de.pnnit.directwerk.modules.core.entity.Auditable> T stamp(T entity) {
        Instant now = Instant.parse("2026-01-01T00:00:00Z");
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);
        return entity;
    }
}
