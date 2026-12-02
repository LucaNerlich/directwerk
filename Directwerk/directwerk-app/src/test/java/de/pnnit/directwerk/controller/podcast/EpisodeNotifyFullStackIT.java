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
import de.pnnit.directwerk.modules.podcast.PodcastModule;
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
 * Regression test for the notify-retry response mapping (#1383).
 *
 * <p>{@code PublicationWorkflow.notifyContentNow} clears the notification claim with a
 * {@code clearAutomatically} bulk update, then returned {@code save(entity)}: a merge
 * result whose associations are lazy proxies. Controllers map it with
 * {@code open-in-view=false}, so the retry committed and enqueued the notification but
 * answered {@code 500 INTERNAL_ERROR} with a {@code LazyInitializationException}. The
 * fixture publishes the episode directly (publish is covered by
 * {@code EpisodePublishFullStackIT}) so the test isolates the notify path.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
@ActiveProfiles("flyway-validate")
class EpisodeNotifyFullStackIT {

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
        // The notify gate requires a delivery-ready email transport; the flyway-validate
        // profile defaults to `none`. The addresses/URLs are already set by that profile.
        registry.add("directwerk.email.provider", () -> "smtp");
    }

    @AfterEach
    void clearContext() {
        TenantContext.clear();
    }

    @Test
    void notifyRetryMapsTheStoredEpisode() throws Exception {
        String slug = "notify-" + UUID.randomUUID().toString().substring(0, 8);
        String host = slug + ".test";
        long[] ids = new long[5];

        transactionTemplate.executeWithoutResult(status -> {
            Tenant tenant = new Tenant();
            tenant.setSlug(slug);
            tenant.setName("Notify IT");
            tenant.setStatus(TenantStatus.ACTIVE);
            tenant = tenantRepository.saveAndFlush(tenant);
            ids[0] = tenant.getId();

            TenantDomain domain = new TenantDomain();
            domain.setTenant(tenant);
            domain.setHost(host);
            domain.setVerified(true);
            domain.setPrimary(true);
            tenantDomainRepository.saveAndFlush(domain);

            TenantContext.setTenantId(tenant.getId());
            try {
                activate(tenant, PodcastModule.KEY);
                activate(tenant, FeatureModuleKeys.EMAIL_NOTIFY);

                MediaAsset cover = asset(tenant, AssetType.IMAGE, AssetVisibility.PUBLIC,
                        slug + "/public/images/show-cover.jpg");
                MediaAsset audio = asset(tenant, AssetType.AUDIO, AssetVisibility.PRIVATE,
                        slug + "/private/audio/episode.mp3");

                PodcastSeries series = new PodcastSeries();
                series.setTenant(tenant);
                series.setSlug(slug);
                series.setTitle("Notify IT");
                series.setCoverAsset(cover);
                series.setStatus(SeriesStatus.PUBLISHED);
                series = seriesRepository.saveAndFlush(series);
                ids[1] = series.getId();

                Format format = new Format();
                format.setTenant(tenant);
                format.setSlug(slug);
                format.setName("Notify IT");
                format.setSortOrder(1);
                format = formatRepository.saveAndFlush(format);
                ids[2] = format.getId();

                Episode episode = new Episode();
                episode.setTenant(tenant);
                episode.setSeries(series);
                episode.setSlug(slug);
                episode.setTitle("Published episode");
                episode.setAudioAsset(audio);
                episode.setAccessPolicy(AccessPolicy.PAID);
                episode.setStatus(EpisodeStatus.PUBLISHED);
                episode.setPublishedAt(Instant.parse("2024-12-24T10:00:00Z"));
                episode.setFormats(Set.of(format));
                episode = episodeRepository.saveAndFlush(episode);
                ids[3] = episode.getId();

                User user = new User();
                user.setEmail("notify-" + slug + "@example.test");
                user = userRepository.saveAndFlush(user);

                TenantMembership membership = new TenantMembership();
                membership.setUser(user);
                membership.setTenant(tenant);
                membership.setRoles(EnumSet.of(Role.TENANT_ADMIN));
                membership.setStatus(MembershipStatus.ACTIVE);
                tenantMembershipRepository.saveAndFlush(membership);

                ids[3] = episode.getId();
                ids[4] = user.getId();
            } finally {
                TenantContext.clear();
            }
        });

        String token = mintTenantAdminToken(ids[0], ids[4]);

        mockMvc.perform(post("/api/v1/episodes/{id}/notify", ids[3])
                        .with(hostHeader(host))
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PUBLISHED"))
                .andExpect(jsonPath("$.data.seriesSlug").value(slug));
    }

    private void activate(Tenant tenant, String moduleKey) {
        TenantModuleActivation activation = new TenantModuleActivation();
        activation.setTenant(tenant);
        activation.setModuleKey(moduleKey);
        activation.setActive(true);
        tenantModuleActivationRepository.saveAndFlush(activation);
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
}
