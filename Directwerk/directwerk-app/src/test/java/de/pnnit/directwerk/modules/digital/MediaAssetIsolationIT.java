package de.pnnit.directwerk.modules.digital;

import static org.assertj.core.api.Assertions.assertThat;

import de.pnnit.directwerk.modules.core.FeatureModuleKeys;
import de.pnnit.directwerk.modules.core.RequiresModuleAspect;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantModuleActivation;
import de.pnnit.directwerk.modules.core.entity.TenantStatus;
import de.pnnit.directwerk.modules.core.repository.TenantModuleActivationRepository;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.digital.service.AssetAccessService;
import de.pnnit.directwerk.modules.digital.service.EpisodeMediaService;
import de.pnnit.directwerk.modules.digital.service.MediaAssetQueryService;
import de.pnnit.directwerk.modules.digital.entity.AssetScope;
import de.pnnit.directwerk.modules.digital.entity.AssetStatus;
import de.pnnit.directwerk.modules.digital.entity.AssetType;
import de.pnnit.directwerk.modules.digital.entity.AssetVisibility;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.modules.digital.exception.EntitlementDeniedException;
import de.pnnit.directwerk.modules.digital.exception.MediaAssetNotFoundException;
import de.pnnit.directwerk.modules.digital.repository.MediaAssetRepository;
import de.pnnit.directwerk.modules.digital.service.MediaFolderService;
import de.pnnit.directwerk.multitenancy.TenantContext;
import de.pnnit.directwerk.multitenancy.TenantFilters;
import de.pnnit.directwerk.multitenancy.TenantMismatchException;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import de.pnnit.directwerk.security.RoleConstants;
import jakarta.persistence.EntityManager;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.hibernate.Session;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.aop.aspectj.AbstractAspectJAdvice;
import org.springframework.aop.framework.Advised;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest
@Testcontainers(disabledWithoutDocker = true)
@ActiveProfiles("flyway-validate")
class MediaAssetIsolationIT {

    @Container
    @ServiceConnection
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:19beta2-alpine");

    @Autowired
    private TenantRepository tenantRepository;

    @Autowired
    private TenantModuleActivationRepository tenantModuleActivationRepository;

    @Autowired
    private MediaAssetRepository mediaAssetRepository;

    @Autowired
    private MediaAssetQueryService mediaAssetQueryApi;

    @Autowired
    private AssetAccessService assetAccessApi;

    @Autowired
    private EpisodeMediaService episodeMediaService;

    @Autowired
    private MediaFolderService mediaFolderService;

    @Autowired
    private EntityManager entityManager;

    @Autowired
    private TransactionTemplate transactionTemplate;

    @DynamicPropertySource
    static void registerSecrets(DynamicPropertyRegistry registry) {
        registry.add("directwerk.queue.enabled", () -> "false");
        registry.add("spring.quartz.auto-startup", () -> "false");
    }

    @AfterEach
    void clearContext() {
        TenantContext.clear();
    }

    @Test
    void concreteMediaServicesKeepTheirAopAdvisors() {
        for (Object service : List.of(assetAccessApi, mediaAssetQueryApi, episodeMediaService, mediaFolderService)) {
            assertThat(((Advised) service).getAdvisors())
                    .anyMatch(advisor -> advisor.getAdvice() instanceof TransactionInterceptor);
        }
        assertThat(((Advised) mediaFolderService).getAdvisors())
                .anyMatch(advisor -> advisor.getAdvice() instanceof AbstractAspectJAdvice advice
                        && advice.getAspectJAdviceMethod().getDeclaringClass() == RequiresModuleAspect.class);
    }

    @Test
    void findByIdDoesNotLeakAcrossTenantsWhenFilterEnabled() {
        Tenant tenantA = saveTenant("media-a-" + suffix());
        Tenant tenantB = saveTenant("media-b-" + suffix());

        Long foreignId = transactionTemplate.execute(status -> {
            MediaAsset asset = publicAsset(tenantB, tenantB.getSlug() + "/public/images/test.jpg");
            return mediaAssetRepository.saveAndFlush(asset).getId();
        });

        Boolean leaked = transactionTemplate.execute(status -> {
            Session session = entityManager.unwrap(Session.class);
            session.enableFilter(TenantFilters.FILTER_NAME)
                    .setParameter(TenantFilters.PARAM_NAME, tenantA.getId());
            return mediaAssetRepository.findById(foreignId).isPresent();
        });

        Boolean visibleToOwner = transactionTemplate.execute(status -> {
            Session session = entityManager.unwrap(Session.class);
            session.enableFilter(TenantFilters.FILTER_NAME)
                    .setParameter(TenantFilters.PARAM_NAME, tenantB.getId());
            return mediaAssetRepository.findById(foreignId).isPresent();
        });

        assertThat(leaked).isFalse();
        assertThat(visibleToOwner).isTrue();
    }

    @Test
    void queryApiAndAccessApiRespectTenantContext() {
        Tenant tenantA = saveTenant("access-a-" + suffix());
        Tenant tenantB = saveTenant("access-b-" + suffix());

        Long assetBId = transactionTemplate.execute(status -> {
            MediaAsset asset = publicAsset(tenantB, tenantB.getSlug() + "/public/images/cover.jpg");
            return mediaAssetRepository.saveAndFlush(asset).getId();
        });

        try {
            TenantContext.setTenantId(tenantA.getId());
            assertThat(mediaAssetQueryApi.findById(assetBId)).isEmpty();
        } finally {
            TenantContext.clear();
        }

        MediaAsset assetB = transactionTemplate.execute(status -> {
            TenantContext.setTenantId(tenantB.getId());
            return mediaAssetQueryApi.findById(assetBId).orElseThrow();
        });

        try {
            TenantContext.setTenantId(tenantA.getId());
            DirectwerkUserPrincipal principal = new DirectwerkUserPrincipal(
                    1L,
                    "editor@example.com",
                    "hash",
                    tenantA.getId(),
                    List.of(new SimpleGrantedAuthority(RoleConstants.EDITOR))
            );
            // The Hibernate tenant filter (enabled by TenantHibernateFilterEnabler on @Service
            // entry) may hide tenantB's asset before assertTenantMatch runs, producing
            // MediaAssetNotFoundException instead. Both exceptions prove cross-tenant isolation.
            org.assertj.core.api.Assertions.assertThatThrownBy(
                    () -> assetAccessApi.resolveDownloadUrl(assetB, principal)
            ).isInstanceOfAny(TenantMismatchException.class, MediaAssetNotFoundException.class);
        } finally {
            TenantContext.clear();
        }

        try {
            TenantContext.setTenantId(tenantB.getId());
            DirectwerkUserPrincipal principal = new DirectwerkUserPrincipal(
                    2L,
                    "editor-b@example.com",
                    "hash",
                    tenantB.getId(),
                    List.of(new SimpleGrantedAuthority(RoleConstants.EDITOR))
            );
            assertThat(assetAccessApi.resolveDownloadUrl(assetB, principal).toString())
                    .contains(tenantB.getSlug() + "/public/images/cover.jpg");
        } finally {
            TenantContext.clear();
        }
    }

    @Test
    void privateAssetResolveFailsClosed() {
        Tenant tenant = saveTenant("private-a-" + suffix());
        activateDigitalContent(tenant);
        Long assetId = transactionTemplate.execute(status -> {
            TenantContext.setTenantId(tenant.getId());
            MediaAsset asset = new MediaAsset();
            asset.setTenant(tenant);
            asset.setS3Key(tenant.getSlug() + "/private/audio/secret.mp3");
            asset.setVisibility(AssetVisibility.PRIVATE);
            asset.setScope(AssetScope.CONTENT);
            asset.setAssetType(AssetType.AUDIO);
            asset.setStatus(AssetStatus.READY);
            return mediaAssetRepository.saveAndFlush(asset).getId();
        });

        try {
            TenantContext.setTenantId(tenant.getId());
            MediaAsset asset = mediaAssetQueryApi.findById(assetId).orElseThrow();
            DirectwerkUserPrincipal principal = new DirectwerkUserPrincipal(
                    9L,
                    "sub@example.com",
                    "hash",
                    tenant.getId(),
                    List.of(new SimpleGrantedAuthority(RoleConstants.SUBSCRIBER))
            );
            org.assertj.core.api.Assertions.assertThatThrownBy(
                    () -> assetAccessApi.resolveDownloadUrl(asset, principal)
            ).isInstanceOf(EntitlementDeniedException.class);
        } finally {
            TenantContext.clear();
        }
    }

    @Test
    void listExcludesTombstonedAssetsByDefault() {
        Tenant tenant = saveTenant("list-" + suffix());

        transactionTemplate.executeWithoutResult(status -> {
            TenantContext.setTenantId(tenant.getId());
            mediaAssetRepository.saveAndFlush(
                    assetWithStatus(tenant, tenant.getSlug() + "/public/images/ready.jpg", AssetStatus.READY));
            mediaAssetRepository.saveAndFlush(
                    assetWithStatus(tenant, tenant.getSlug() + "/public/images/gone.jpg", AssetStatus.ARCHIVED));
            mediaAssetRepository.saveAndFlush(
                    assetWithStatus(tenant, tenant.getSlug() + "/public/images/deleting.jpg", AssetStatus.PENDING_DELETE));
        });
        TenantContext.clear();

        try {
            TenantContext.setTenantId(tenant.getId());
            assertThat(mediaAssetQueryApi.listInFolder(null, null, null, false, false, false, 50, 0))
                    .extracting(MediaAsset::getStatus)
                    .containsOnly(AssetStatus.READY);

            assertThat(mediaAssetQueryApi.listInFolder(null, AssetStatus.ARCHIVED, null, false, false, false, 50, 0))
                    .extracting(MediaAsset::getStatus)
                    .containsOnly(AssetStatus.ARCHIVED);
        } finally {
            TenantContext.clear();
        }
    }

    private void activateDigitalContent(Tenant tenant) {
        transactionTemplate.executeWithoutResult(status -> {
            TenantContext.setTenantId(tenant.getId());
            TenantModuleActivation activation = new TenantModuleActivation();
            activation.setTenant(tenant);
            activation.setModuleKey(FeatureModuleKeys.DIGITAL_CONTENT);
            activation.setActive(true);
            activation.setSource("TEST");
            tenantModuleActivationRepository.saveAndFlush(activation);
        });
        TenantContext.clear();
    }

    @Test
    void storageSummaryCountsOnlyLiveAssets() {
        // #1421: archived tombstones and rows queued for deletion must not inflate the tenant's
        // storage totals, and another tenant's bytes must never appear.
        Tenant tenant = saveTenant("storage-" + suffix());
        Tenant other = saveTenant("storage-other-" + suffix());

        transactionTemplate.executeWithoutResult(status -> {
            TenantContext.setTenantId(tenant.getId());
            MediaAsset ready = assetWithStatus(
                    tenant, tenant.getSlug() + "/public/images/ready.jpg", AssetStatus.READY);
            ready.setSizeBytes(100L);
            MediaAsset archived = assetWithStatus(
                    tenant, tenant.getSlug() + "/public/images/gone.jpg", AssetStatus.ARCHIVED);
            archived.setSizeBytes(200L);
            MediaAsset deleting = assetWithStatus(
                    tenant, tenant.getSlug() + "/public/images/deleting.jpg", AssetStatus.PENDING_DELETE);
            deleting.setSizeBytes(300L);
            mediaAssetRepository.saveAndFlush(ready);
            mediaAssetRepository.saveAndFlush(archived);
            mediaAssetRepository.saveAndFlush(deleting);
        });
        transactionTemplate.executeWithoutResult(status -> {
            TenantContext.setTenantId(other.getId());
            MediaAsset otherReady = assetWithStatus(
                    other, other.getSlug() + "/public/images/other.jpg", AssetStatus.READY);
            otherReady.setSizeBytes(50L);
            mediaAssetRepository.saveAndFlush(otherReady);
        });
        TenantContext.clear();

        try {
            TenantContext.setTenantId(tenant.getId());
            MediaAssetQueryService.MediaStorageSummary summary =
                    mediaAssetQueryApi.storageSummary(tenant.getId());

            assertThat(summary.totalAssets()).isEqualTo(1);
            assertThat(summary.totalBytes()).isEqualTo(100);
            assertThat(summary.buckets())
                    .extracting(MediaAssetQueryService.MediaStorageBucket::status)
                    .containsOnly(AssetStatus.READY);
        } finally {
            TenantContext.clear();
        }
    }

    @Test
    void archivePendingStagingCreatedBeforeArchivesOnlyAbandonedStagingRows() {
        // #1561: abandoned uploads never get an S3 object, so only the row's created_at can expire it.
        Tenant tenant = saveTenant("sweep-" + suffix());
        Tenant other = saveTenant("sweep-other-" + suffix());
        Instant old = Instant.now().minus(48, ChronoUnit.HOURS);
        Instant cutoff = Instant.now().minus(24, ChronoUnit.HOURS);

        Map<String, Long> ids = new HashMap<>();
        transactionTemplate.executeWithoutResult(status -> {
            TenantContext.setTenantId(tenant.getId());
            ids.put("abandoned", saveAsset(tenant,
                    tenant.getSlug() + "/staging/sess/never-uploaded.mp3", AssetStatus.PENDING, old));
            ids.put("fresh", saveAsset(tenant,
                    tenant.getSlug() + "/staging/sess/fresh.mp3", AssetStatus.PENDING, null));
            ids.put("nonStaging", saveAsset(tenant,
                    tenant.getSlug() + "/public/images/pending.jpg", AssetStatus.PENDING, old));
            ids.put("ready", saveAsset(tenant,
                    tenant.getSlug() + "/staging/sess/confirmed.mp3", AssetStatus.READY, old));
        });
        transactionTemplate.executeWithoutResult(status -> {
            TenantContext.setTenantId(other.getId());
            ids.put("otherAbandoned", saveAsset(other,
                    other.getSlug() + "/staging/sess/never-uploaded.mp3", AssetStatus.PENDING, old));
        });

        Integer archived = transactionTemplate.execute(status -> {
            TenantContext.setTenantId(tenant.getId());
            return mediaAssetRepository.archivePendingStagingCreatedBefore(
                    tenant.getId(), tenant.getSlug() + "/staging/", cutoff);
        });

        assertThat(archived).isEqualTo(1);
        assertThat(statusOf(tenant, ids.get("abandoned"))).isEqualTo(AssetStatus.ARCHIVED);
        assertThat(statusOf(tenant, ids.get("fresh"))).isEqualTo(AssetStatus.PENDING);
        assertThat(statusOf(tenant, ids.get("nonStaging"))).isEqualTo(AssetStatus.PENDING);
        assertThat(statusOf(tenant, ids.get("ready"))).isEqualTo(AssetStatus.READY);
        assertThat(statusOf(other, ids.get("otherAbandoned"))).isEqualTo(AssetStatus.PENDING);
    }

    private Long saveAsset(Tenant tenant, String s3Key, AssetStatus status, Instant createdAt) {
        Long id = mediaAssetRepository.saveAndFlush(assetWithStatus(tenant, s3Key, status)).getId();
        if (createdAt != null) {
            entityManager.createNativeQuery("update media_assets set created_at = :createdAt where id = :id")
                    .setParameter("createdAt", createdAt)
                    .setParameter("id", id)
                    .executeUpdate();
        }
        return id;
    }

    private AssetStatus statusOf(Tenant tenant, Long id) {
        return transactionTemplate.execute(status -> {
            TenantContext.setTenantId(tenant.getId());
            return mediaAssetRepository.findById(id).orElseThrow().getStatus();
        });
    }

    private Tenant saveTenant(String slug) {
        return transactionTemplate.execute(status -> {
            Tenant tenant = new Tenant();
            tenant.setSlug(slug);
            tenant.setName(slug);
            tenant.setStatus(TenantStatus.ACTIVE);
            return tenantRepository.saveAndFlush(tenant);
        });
    }

    private static MediaAsset publicAsset(Tenant tenant, String s3Key) {
        return assetWithStatus(tenant, s3Key, AssetStatus.READY);
    }

    private static MediaAsset assetWithStatus(Tenant tenant, String s3Key, AssetStatus status) {
        MediaAsset asset = new MediaAsset();
        asset.setTenant(tenant);
        asset.setS3Key(s3Key);
        asset.setVisibility(AssetVisibility.PUBLIC);
        asset.setScope(AssetScope.TENANT_PUBLIC);
        asset.setAssetType(AssetType.IMAGE);
        asset.setStatus(status);
        return asset;
    }

    private static String suffix() {
        return UUID.randomUUID().toString().substring(0, 8);
    }
}
