package de.pnnit.directwerk.testsupport;

import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantModuleActivation;
import de.pnnit.directwerk.modules.core.repository.TenantDomainRepository;
import de.pnnit.directwerk.modules.core.repository.TenantMembershipRepository;
import de.pnnit.directwerk.modules.core.repository.TenantModuleActivationRepository;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.core.repository.UserRepository;
import de.pnnit.directwerk.modules.digital.entity.AssetScope;
import de.pnnit.directwerk.modules.digital.entity.AssetStatus;
import de.pnnit.directwerk.modules.digital.entity.AssetType;
import de.pnnit.directwerk.modules.digital.entity.AssetVisibility;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.modules.digital.repository.MediaAssetRepository;
import de.pnnit.directwerk.multitenancy.TenantContext;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Testcontainers;

/** Shared full-stack MockMvc + real-Postgres harness for tenant-scoped API tests. */
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
@ActiveProfiles("flyway-validate")
public abstract class FullStackApiTestSupport {

    @Autowired
    protected MockMvc mockMvc;

    @Autowired
    protected JwtEncoder jwtEncoder;

    @Autowired
    protected TenantRepository tenantRepository;

    @Autowired
    protected TenantDomainRepository tenantDomainRepository;

    @Autowired
    protected TenantModuleActivationRepository tenantModuleActivationRepository;

    @Autowired
    protected TenantMembershipRepository tenantMembershipRepository;

    @Autowired
    protected UserRepository userRepository;

    @Autowired
    protected MediaAssetRepository mediaAssetRepository;

    @Autowired
    protected TransactionTemplate transactionTemplate;

    @DynamicPropertySource
    static void registerSecrets(DynamicPropertyRegistry registry) {
        registry.add("directwerk.queue.enabled", () -> "false");
        registry.add("spring.quartz.auto-startup", () -> "false");
    }

    @AfterEach
    void clearContext() {
        TenantContext.clear();
    }

    protected void activateModule(Tenant tenant, String moduleKey) {
        TenantModuleActivation activation = new TenantModuleActivation();
        activation.setTenant(tenant);
        activation.setModuleKey(moduleKey);
        activation.setActive(true);
        tenantModuleActivationRepository.saveAndFlush(activation);
    }

    protected MediaAsset asset(Tenant tenant, AssetType type, AssetVisibility visibility, String s3Key) {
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

    protected String mintTenantToken(long tenantId, long userId, String... roles) {
        JwtClaimsSet.Builder claims = baseClaims(userId)
                .claim("tenant_id", tenantId)
                .claim("roles", List.of(roles))
                .claim("email", "tenant-admin-" + userId + "@example.test");
        return encode(claims.build());
    }

    protected String mintPlatformAdminToken(long userId) {
        JwtClaimsSet claims = baseClaims(userId)
                .claim("roles", List.of("PLATFORM_ADMIN"))
                .claim("email", "platform-admin-" + userId + "@example.test")
                .build();
        return encode(claims);
    }

    private static JwtClaimsSet.Builder baseClaims(long userId) {
        Instant now = Instant.now();
        return JwtClaimsSet.builder()
                .issuer("http://localhost:8080")
                .audience(List.of("directwerk-api"))
                .subject(String.valueOf(userId))
                .issuedAt(now)
                .expiresAt(now.plusSeconds(300));
    }

    private String encode(JwtClaimsSet claims) {
        return jwtEncoder.encode(
                JwtEncoderParameters.from(JwsHeader.with(SignatureAlgorithm.RS256).build(), claims))
                .getTokenValue();
    }

    /**
     * Sets the request's server name directly (rather than relying on MockMvc's URL/Host-header
     * parsing) so {@code TenantContextFilter}'s {@code request.getServerName()} lookup resolves
     * to the seeded tenant's domain deterministically.
     */
    protected static RequestPostProcessor hostHeader(String host) {
        return request -> {
            request.setServerName(host);
            request.addHeader("Host", host);
            return request;
        };
    }

    protected static String suffix() {
        return UUID.randomUUID().toString().substring(0, 8);
    }
}
