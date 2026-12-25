package de.pnnit.directwerk.modules.digital.repository;

import static org.assertj.core.api.Assertions.assertThat;

import de.pnnit.directwerk.modules.core.entity.Auditable;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantStatus;
import de.pnnit.directwerk.modules.digital.entity.AssetScope;
import de.pnnit.directwerk.modules.digital.entity.AssetStatus;
import de.pnnit.directwerk.modules.digital.entity.AssetType;
import de.pnnit.directwerk.modules.digital.entity.AssetVisibility;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.test.context.ActiveProfiles;

@DataJpaTest
@ActiveProfiles("test")
class MediaAssetRepositoryOrphanScanTest {

    @Autowired
    private MediaAssetRepository mediaAssetRepository;

    @Autowired
    private TestEntityManager entityManager;

    @Test
    void liveS3KeysExcludeTombstonedRowsSoLeftoverObjectsCanBeCleaned() {
        Tenant tenant = new Tenant();
        tenant.setSlug("alpha");
        tenant.setName("Alpha");
        tenant.setStatus(TenantStatus.ACTIVE);
        entityManager.persist(stamp(tenant));

        persistAsset(tenant, "alpha/private/audio/ready.mp3", AssetStatus.READY);
        persistAsset(tenant, "alpha/private/audio/pending.mp3", AssetStatus.PENDING);
        persistAsset(tenant, "alpha/private/audio/pending-delete.mp3", AssetStatus.PENDING_DELETE);
        persistAsset(tenant, "alpha/private/audio/archived.mp3", AssetStatus.ARCHIVED);
        entityManager.flush();

        assertThat(mediaAssetRepository.findLiveS3KeysByTenantId(tenant.getId()))
                .containsExactlyInAnyOrder(
                        "alpha/private/audio/ready.mp3",
                        "alpha/private/audio/pending.mp3"
                );
    }

    private void persistAsset(Tenant tenant, String s3Key, AssetStatus status) {
        MediaAsset asset = new MediaAsset();
        asset.setTenant(tenant);
        asset.setS3Key(s3Key);
        asset.setVisibility(AssetVisibility.PRIVATE);
        asset.setScope(AssetScope.CONTENT);
        asset.setAssetType(AssetType.AUDIO);
        asset.setStatus(status);
        mediaAssetRepository.saveAndFlush(stamp(asset));
    }

    /** {@code @DataJpaTest} does not enable Spring Data auditing, so stamp the audit columns. */
    private static <T extends Auditable> T stamp(T entity) {
        Instant now = Instant.parse("2026-01-01T00:00:00Z");
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);
        return entity;
    }
}
