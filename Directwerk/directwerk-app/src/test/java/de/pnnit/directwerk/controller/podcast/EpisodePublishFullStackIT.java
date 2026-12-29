package de.pnnit.directwerk.controller.podcast;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import de.pnnit.directwerk.modules.core.FeatureModuleKeys;
import de.pnnit.directwerk.modules.core.entity.MembershipStatus;
import de.pnnit.directwerk.modules.core.entity.Role;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantDomain;
import de.pnnit.directwerk.modules.core.entity.TenantMembership;
import de.pnnit.directwerk.modules.core.entity.TenantModuleActivation;
import de.pnnit.directwerk.modules.core.entity.TenantStatus;
import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.core.repository.TenantDomainRepository;
import de.pnnit.directwerk.modules.core.repository.TenantMembershipRepository;
import de.pnnit.directwerk.modules.core.repository.TenantModuleActivationRepository;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.core.repository.UserRepository;
import de.pnnit.directwerk.modules.digital.entity.AccessPolicy;
import de.pnnit.directwerk.modules.digital.entity.AssetScope;
import de.pnnit.directwerk.modules.digital.entity.AssetStatus;
import de.pnnit.directwerk.modules.digital.entity.AssetType;
import de.pnnit.directwerk.modules.digital.entity.AssetVisibility;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.modules.digital.repository.MediaAssetRepository;
import de.pnnit.directwerk.modules.podcast.entity.Episode;
import de.pnnit.directwerk.modules.podcast.entity.EpisodeStatus;
import de.pnnit.directwerk.modules.podcast.entity.Format;
import de.pnnit.directwerk.modules.podcast.entity.PodcastSeries;
import de.pnnit.directwerk.modules.podcast.entity.SeriesStatus;
import de.pnnit.directwerk.modules.podcast.repository.EpisodeRepository;
import de.pnnit.directwerk.modules.podcast.repository.FormatRepository;
import de.pnnit.directwerk.modules.podcast.repository.PodcastSeriesRepository;
import de.pnnit.directwerk.multitenancy.TenantContext;
import java.time.Instant;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Regression tests for the publish response mapping.
 *
 * <p>Preparing an episode for publish attaches its audio through
 * {@code EpisodeMediaService.attachEpisode}, whose bulk update clears the persistence
 * context. The workflow then returned a merge result whose series cover was an
 * uninitialized proxy, and controllers map it with {@code open-in-view=false}: the
 * episode was committed as PUBLISHED, but the response answered
 * {@code 500 INTERNAL_ERROR} with a {@code LazyInitializationException}. The artwork
 * fallback only runs when the series carries a cover, so the fixture includes one.
 * Bulk publish returned the same broken instances, and over-unpublishing a working
 * draft attaches audio the same way.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
@ActiveProfiles("flyway-validate")
class EpisodePublishFullStackIT {

    @Container
    @ServiceConnection
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:19beta2-alpine");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtEncoder jwtEncoder;

    @Autowired
    private TenantRepository tenantRepository;

    @Autowired
    private TenantDomainRepository tenantDomainRepository;

    @Autowired
    private TenantModuleActivationRepository tenantModuleActivationRepository;

    @Autowired
    private TenantMembershipRepository tenantMembershipRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private MediaAssetRepository mediaAssetRepository;

    @Autowired
    private PodcastSeriesRepository seriesRepository;

    @Autowired
    private FormatRepository formatRepository;

    @Autowired
    private EpisodeRepository episodeRepository;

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
    void publishMapsTheSeriesCoverOfTheStoredEpisode() throws Exception {
        Fixture fixture = seedShow();
        long episodeId = createDraftEpisode(fixture, "single");

        mockMvc.perform(post("/api/v1/episodes/{id}/publish", episodeId)
                        .with(hostHeader(fixture.host()))
                        .header("Authorization", "Bearer " + fixture.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"notifySubscribers\":false,\"publishedAt\":\"2024-12-24T10:00:00Z\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PUBLISHED"))
                .andExpect(jsonPath("$.data.publishedAt").value("2024-12-24T10:00:00Z"))
                .andExpect(jsonPath("$.data.seriesSlug").value(fixture.slug()));
    }

    @Test
    void bulkPublishMapsEveryStoredEpisode() throws Exception {
        Fixture fixture = seedShow();
        long first = createDraftEpisode(fixture, "bulk-a");
        long second = createDraftEpisode(fixture, "bulk-b");

        mockMvc.perform(post("/api/v1/episodes/bulk/publish")
                        .with(hostHeader(fixture.host()))
                        .header("Authorization", "Bearer " + fixture.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ids\":[%d,%d],\"notifySubscribers\":false}".formatted(first, second)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(2))
                .andExpect(jsonPath("$.data[0].status").value("PUBLISHED"))
                .andExpect(jsonPath("$.data[1].status").value("PUBLISHED"))
                .andExpect(jsonPath("$.data[0].seriesSlug").value(fixture.slug()));
    }

    @Test
    void unpublishMapsTheEpisodeAfterApplyingTheWorkingDraft() throws Exception {
        Fixture fixture = seedShow();
        long episodeId = createDraftEpisode(fixture, "unpublish");
        long replacementAudio = createReadyAudio(fixture, "unpublish-replacement");

        publish(fixture, episodeId);
        attachAudio(fixture, episodeId, replacementAudio);

        mockMvc.perform(post("/api/v1/episodes/{id}/unpublish", episodeId)
                        .with(hostHeader(fixture.host()))
                        .header("Authorization", "Bearer " + fixture.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("DRAFT"))
                .andExpect(jsonPath("$.data.seriesSlug").value(fixture.slug()));
    }

    @Test
    void bulkUnpublishMapsEveryEpisodeAfterApplyingWorkingDrafts() throws Exception {
        Fixture fixture = seedShow();
        long first = createDraftEpisode(fixture, "bulk-unpublish-a");
        long second = createDraftEpisode(fixture, "bulk-unpublish-b");

        mockMvc.perform(post("/api/v1/episodes/bulk/publish")
                        .with(hostHeader(fixture.host()))
                        .header("Authorization", "Bearer " + fixture.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ids\":[%d,%d],\"notifySubscribers\":false}".formatted(first, second)))
                .andExpect(status().isOk());

        attachAudio(fixture, first, createReadyAudio(fixture, "bulk-unpublish-audio-a"));
        attachAudio(fixture, second, createReadyAudio(fixture, "bulk-unpublish-audio-b"));

        mockMvc.perform(post("/api/v1/episodes/bulk/unpublish")
                        .with(hostHeader(fixture.host()))
                        .header("Authorization", "Bearer " + fixture.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ids\":[%d,%d]}".formatted(first, second)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(2))
                .andExpect(jsonPath("$.data[0].status").value("DRAFT"))
                .andExpect(jsonPath("$.data[1].status").value("DRAFT"))
                .andExpect(jsonPath("$.data[0].seriesSlug").value(fixture.slug()));
    }

    private void publish(Fixture fixture, long episodeId) throws Exception {
        mockMvc.perform(post("/api/v1/episodes/{id}/publish", episodeId)
                        .with(hostHeader(fixture.host()))
                        .header("Authorization", "Bearer " + fixture.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"notifySubscribers\":false}"))
                .andExpect(status().isOk());
    }

    private void attachAudio(Fixture fixture, long episodeId, long audioAssetId) throws Exception {
        mockMvc.perform(post("/api/v1/episodes/{id}/audio", episodeId)
                        .with(hostHeader(fixture.host()))
                        .header("Authorization", "Bearer " + fixture.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"audioAssetId\":%d}".formatted(audioAssetId)))
                .andExpect(status().isOk());
    }

    private long createReadyAudio(Fixture fixture, String label) {
        return transactionTemplate.execute(status -> {
            TenantContext.setTenantId(fixture.tenantId());
            try {
                Tenant tenant = tenantRepository.getReferenceById(fixture.tenantId());
                return asset(tenant, AssetType.AUDIO, AssetVisibility.PRIVATE,
                        fixture.slug() + "/private/audio/" + label + ".mp3").getId();
            } finally {
                TenantContext.clear();
            }
        });
    }

    private Fixture seedShow() {
        String slug = "publish-" + UUID.randomUUID().toString().substring(0, 8);
        long[] ids = new long[4];

        transactionTemplate.executeWithoutResult(status -> {
            Tenant tenant = new Tenant();
            tenant.setSlug(slug);
            tenant.setName("Publish IT");
            tenant.setStatus(TenantStatus.ACTIVE);
            tenant = tenantRepository.saveAndFlush(tenant);
            ids[0] = tenant.getId();

            TenantDomain domain = new TenantDomain();
            domain.setTenant(tenant);
            domain.setHost(slug + ".test");
            domain.setVerified(true);
            domain.setPrimary(true);
            tenantDomainRepository.saveAndFlush(domain);

            TenantContext.setTenantId(tenant.getId());
            try {
                TenantModuleActivation activation = new TenantModuleActivation();
                activation.setTenant(tenant);
                activation.setModuleKey(FeatureModuleKeys.PODCAST);
                activation.setActive(true);
                tenantModuleActivationRepository.saveAndFlush(activation);

                MediaAsset cover = asset(tenant, AssetType.IMAGE, AssetVisibility.PUBLIC,
                        slug + "/public/images/show-cover.jpg");

                PodcastSeries series = new PodcastSeries();
                series.setTenant(tenant);
                series.setSlug(slug);
                series.setTitle("Publish IT");
                series.setCoverAsset(cover);
                series.setStatus(SeriesStatus.PUBLISHED);
                series = seriesRepository.saveAndFlush(series);
                ids[1] = series.getId();

                Format format = new Format();
                format.setTenant(tenant);
                format.setSlug(slug);
                format.setName("Publish IT");
                format.setSortOrder(1);
                format = formatRepository.saveAndFlush(format);
                ids[2] = format.getId();

                User user = new User();
                user.setEmail("publish-" + slug + "@example.test");
                user = userRepository.saveAndFlush(user);
                ids[3] = user.getId();

                TenantMembership membership = new TenantMembership();
                membership.setUser(user);
                membership.setTenant(tenant);
                membership.setRoles(EnumSet.of(Role.TENANT_ADMIN));
                membership.setStatus(MembershipStatus.ACTIVE);
                tenantMembershipRepository.saveAndFlush(membership);
            } finally {
                TenantContext.clear();
            }
        });

        String token = mintTenantAdminToken(ids[0], ids[3]);
        return new Fixture(ids[0], ids[3], slug + ".test", slug, ids[1], ids[2], token);
    }

    private long createDraftEpisode(Fixture fixture, String label) {
        return transactionTemplate.execute(status -> {
            TenantContext.setTenantId(fixture.tenantId());
            try {
                Tenant tenant = tenantRepository.getReferenceById(fixture.tenantId());
                MediaAsset audio = asset(tenant, AssetType.AUDIO, AssetVisibility.PRIVATE,
                        fixture.slug() + "/private/audio/" + label + ".mp3");

                Episode episode = new Episode();
                episode.setTenant(tenant);
                episode.setSeries(seriesRepository.getReferenceById(fixture.seriesId()));
                episode.setSlug(fixture.slug() + "-" + label);
                episode.setTitle("Episode " + label);
                episode.setAudioAsset(audio);
                episode.setAccessPolicy(AccessPolicy.PAID);
                episode.setStatus(EpisodeStatus.DRAFT);
                episode.setFormats(Set.of(formatRepository.getReferenceById(fixture.formatId())));
                return episodeRepository.saveAndFlush(episode).getId();
            } finally {
                TenantContext.clear();
            }
        });
    }

    private MediaAsset asset(Tenant tenant, AssetType type, AssetVisibility visibility, String s3Key) {
        MediaAsset asset = new MediaAsset();
        asset.setTenant(tenant);
        asset.setAssetType(type);
        asset.setVisibility(visibility);
        asset.setScope(visibility == AssetVisibility.PUBLIC ? AssetScope.TENANT_PUBLIC : AssetScope.CONTENT);
        asset.setStatus(AssetStatus.READY);
        asset.setS3Key(s3Key);
        asset.setMimeType(type == AssetType.AUDIO ? "audio/mpeg" : "image/jpeg");
        asset.setOriginalFilename(s3Key.substring(s3Key.lastIndexOf('/') + 1));
        asset.setSizeBytes(1024L);
        return mediaAssetRepository.saveAndFlush(asset);
    }

    private String mintTenantAdminToken(long tenantId, long userId) {
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer("http://localhost:8080")
                .audience(List.of("directwerk-api"))
                .subject(String.valueOf(userId))
                .issuedAt(now)
                .expiresAt(now.plusSeconds(300))
                .claim("tenant_id", tenantId)
                .claim("roles", List.of("TENANT_ADMIN"))
                .claim("email", "tenant-admin-" + userId + "@example.test")
                .build();
        Jwt jwt = jwtEncoder.encode(
                JwtEncoderParameters.from(JwsHeader.with(SignatureAlgorithm.RS256).build(), claims));
        return jwt.getTokenValue();
    }

    private static RequestPostProcessor hostHeader(String host) {
        return request -> {
            request.setServerName(host);
            request.addHeader("Host", host);
            return request;
        };
    }

    private record Fixture(long tenantId, long userId, String host, String slug, long seriesId, long formatId,
                           String token) {
    }
}
