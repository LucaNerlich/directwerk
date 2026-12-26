package de.pnnit.directwerk.controller.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import de.pnnit.directwerk.modules.core.audit.PlatformAuditActions;
import de.pnnit.directwerk.modules.core.entity.FeatureModule;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantModuleActivation;
import de.pnnit.directwerk.modules.core.entity.TenantStatus;
import de.pnnit.directwerk.modules.core.repository.FeatureModuleRepository;
import de.pnnit.directwerk.modules.core.repository.PlatformAuditEventRepository;
import de.pnnit.directwerk.modules.core.repository.TenantModuleActivationRepository;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.testsupport.PlatformAdminApiTestSupport;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;

/**
 * Platform admin CRUD/branding/limits coverage. Authenticates as a real platform admin through
 * {@link PlatformAdminApiTestSupport} because {@code PlatformAdminGuardFilter} re-checks the grant
 * against the DB on every {@code /api/v1/platform/**} request.
 */
class PlatformTenantControllerTest extends PlatformAdminApiTestSupport {

    @Autowired
    private TenantRepository tenantRepository;

    @Autowired
    private PlatformAuditEventRepository platformAuditEventRepository;

    @Autowired
    private FeatureModuleRepository featureModuleRepository;

    @Autowired
    private TenantModuleActivationRepository tenantModuleActivationRepository;

    private Tenant tenant;
    private Tenant otherTenant;

    @BeforeEach
    void seedTenants() {
        tenant = new Tenant();
        tenant.setSlug("acme-" + UUID.randomUUID().toString().substring(0, 8));
        tenant.setName("Acme");
        tenant.setStatus(TenantStatus.ACTIVE);
        tenant = tenantRepository.save(tenant);

        otherTenant = new Tenant();
        otherTenant.setSlug("globex-" + UUID.randomUUID().toString().substring(0, 8));
        otherTenant.setName("Globex");
        otherTenant.setStatus(TenantStatus.ACTIVE);
        otherTenant = tenantRepository.save(otherTenant);
    }

    @Test
    void listTenantsReturnsOnePageWithMetadata() throws Exception {
        // #438: the endpoint returned the first 1000 tenants with no way to reach the rest.
        mockMvc.perform(get("/api/v1/platform/tenants")
                        .param("page", "0")
                        .param("size", "1")
                        .header("Authorization", "Bearer " + platformAdminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.content.length()").value(1))
                .andExpect(jsonPath("$.metadata.page").value(0))
                .andExpect(jsonPath("$.metadata.size").value(1))
                .andExpect(jsonPath("$.metadata.totalElements").value(greaterThanOrEqualTo(2)));
    }

    @Test
    void listTenantsPageTwoReturnsDifferentTenantsThanPageOne() throws Exception {
        String pageOne = mockMvc.perform(get("/api/v1/platform/tenants")
                        .param("page", "0")
                        .param("size", "1")
                        .header("Authorization", "Bearer " + platformAdminToken))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String pageTwo = mockMvc.perform(get("/api/v1/platform/tenants")
                        .param("page", "1")
                        .param("size", "1")
                        .header("Authorization", "Bearer " + platformAdminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.metadata.page").value(1))
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertThat(pageTwo).isNotEqualTo(pageOne);
    }

    @Test
    void getTenantReturnsDetailsWithoutModulePreset() throws Exception {
        mockMvc.perform(get("/api/v1/platform/tenants/{id}", tenant.getId())
                        .with(asPlatformAdmin()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.tenant.slug").value(tenant.getSlug()))
                .andExpect(jsonPath("$.data.episodeCount").value(0))
                .andExpect(jsonPath("$.data.subscriberCount").value(0));
    }

    @Test
    void getBrandingReturnsUmamiConfig() throws Exception {
        mockMvc.perform(get("/api/v1/platform/tenants/{id}/branding", tenant.getId())
                        .with(asPlatformAdmin()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data").exists());
    }

    @Test
    void createTenantWithFullModulePresetPrimaryDomainAndAdminEmail() throws Exception {
        // This profile disables Flyway (H2 create-drop from JPA entities only), so the
        // feature_modules catalog rows Flyway normally seeds in production don't exist here —
        // seed the ones the FULL preset needs so applyPreset's catalog check has something to find.
        seedFeatureModuleCatalogForFullPreset();

        String uuid = UUID.randomUUID().toString().replace("-", "");
        String slug = "luca-test-" + uuid.substring(0, 12);
        String primaryDomain = "test-" + uuid.substring(0, 8) + ".localhost";
        String adminEmail = "test-admin-" + uuid.substring(0, 8) + "@example.com";
        String body = """
                {
                  "name": "Luca Test",
                  "slug": "%s",
                  "primaryDomain": "%s",
                  "modulePreset": "FULL",
                  "adminEmail": "%s",
                  "adminName": "Test Admin"
                }
                """.formatted(slug, primaryDomain, adminEmail);

        mockMvc.perform(post("/api/v1/platform/tenants")
                        .with(asPlatformAdmin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.name").value("Luca Test"))
                .andExpect(jsonPath("$.data.slug").value(slug))
                .andExpect(jsonPath("$.data.adminInvitation.email").value(adminEmail))
                .andExpect(jsonPath("$.data.adminInvitation.status").value("INVITED"));

        Tenant created = tenantRepository.findBySlug(slug).orElseThrow();
        assertThat(tenantModuleActivationRepository.findByTenantIdAndActiveTrue(created.getId()))
                .extracting(TenantModuleActivation::getModuleKey)
                .containsExactlyInAnyOrder(
                        "DIGITAL_CONTENT", "SUBSCRIPTION", "EMAIL_NOTIFY",
                        "WHITELABEL", "PODCAST", "PODCAST_RSS", "BONUS_CONTENT");
        assertThat(platformAuditEventRepository.findAll()).anySatisfy(event -> {
            assertThat(event.getAction()).isEqualTo(PlatformAuditActions.TENANT_CREATED);
            assertThat(event.getTenantId()).isEqualTo(created.getId());
        });
    }

    @Test
    void createTenantReturnsConflictOnDuplicateSlug() throws Exception {
        String body = """
                {
                  "name": "Duplicate Slug Tenant",
                  "slug": "%s",
                  "modulePreset": "FULL",
                  "adminEmail": "dup-admin@example.com",
                  "adminName": "Dup Admin"
                }
                """.formatted(tenant.getSlug());

        mockMvc.perform(post("/api/v1/platform/tenants")
                        .with(asPlatformAdmin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errors[0].code").value("TENANT_SLUG_EXISTS"));
    }

    @Test
    void updateTenantReturnsUpdatedDetails() throws Exception {
        mockMvc.perform(patch("/api/v1/platform/tenants/{id}", tenant.getId())
                        .with(asPlatformAdmin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Renamed Tenant\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.name").value("Renamed Tenant"));
    }

    @Test
    void updateUploadLimitsPersistsOverridesAndResetsOthersToDefault() throws Exception {
        mockMvc.perform(put("/api/v1/platform/tenants/{id}/upload-limits", tenant.getId())
                        .with(asPlatformAdmin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"maxAudioBytes\":104857600,\"maxDocumentBytes\":52428800}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.maxAudioBytes").value(104857600))
                .andExpect(jsonPath("$.data.maxDocumentBytes").value(52428800));

        Tenant reloaded = tenantRepository.findById(tenant.getId()).orElseThrow();
        assertThat(reloaded.getMaxAudioBytes()).isEqualTo(104857600L);
        assertThat(reloaded.getMaxImageBytes()).isNull();
        assertThat(reloaded.getMaxVideoBytes()).isNull();
        assertThat(reloaded.getMaxDocumentBytes()).isEqualTo(52428800L);
    }

    @Test
    void updateUploadLimitsRejectsOutOfRangeOverride() throws Exception {
        mockMvc.perform(put("/api/v1/platform/tenants/{id}/upload-limits", tenant.getId())
                        .with(asPlatformAdmin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"maxAudioBytes\":0}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void getTenantExposesUploadLimits() throws Exception {
        tenant.setMaxAudioBytes(104857600L);
        tenantRepository.save(tenant);

        mockMvc.perform(get("/api/v1/platform/tenants/{id}", tenant.getId())
                        .with(asPlatformAdmin()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.tenant.uploadLimits.maxAudioBytes").value(104857600));
    }

    @Test
    void updateTenantReturnsConflictOnDuplicateSlug() throws Exception {
        mockMvc.perform(patch("/api/v1/platform/tenants/{id}", otherTenant.getId())
                        .with(asPlatformAdmin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"slug\":\"" + tenant.getSlug() + "\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errors[0].code").value("TENANT_SLUG_EXISTS"));
    }

    @Test
    void updateTenantAllowsOwnCurrentSlug() throws Exception {
        mockMvc.perform(patch("/api/v1/platform/tenants/{id}", tenant.getId())
                        .with(asPlatformAdmin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Renamed Tenant\",\"slug\":\"" + tenant.getSlug() + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.slug").value(tenant.getSlug()));
    }

    @Test
    void updateTenantWithBlankSlugLeavesSlugUnchanged() throws Exception {
        mockMvc.perform(patch("/api/v1/platform/tenants/{id}", tenant.getId())
                        .with(asPlatformAdmin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"slug\":\"\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.slug").value(tenant.getSlug()));
    }

    @Test
    void updateTenantRejectsInvalidSlugPattern() throws Exception {
        mockMvc.perform(patch("/api/v1/platform/tenants/{id}", tenant.getId())
                        .with(asPlatformAdmin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"slug\":\"Invalid Slug!\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].code").value("VALIDATION_ERROR"));
    }

    @Test
    void updateTenantRejectsNameExceedingMaxLength() throws Exception {
        String tooLongName = "a".repeat(256);
        mockMvc.perform(patch("/api/v1/platform/tenants/{id}", tenant.getId())
                        .with(asPlatformAdmin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"" + tooLongName + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].code").value("VALIDATION_ERROR"));
    }

    @Test
    void createTenantRejectsNameExceedingMaxLength() throws Exception {
        String tooLongName = "a".repeat(256);
        mockMvc.perform(post("/api/v1/platform/tenants")
                        .with(asPlatformAdmin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"" + tooLongName + "\",\"slug\":\"toolong-" + UUID.randomUUID().toString().substring(0, 8) + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.statusCode").value(400))
                .andExpect(jsonPath("$.errors[0].code").value("VALIDATION_ERROR"));
    }

    @Test
    void createTenantRejectsAdminEmailExceedingMaxLength() throws Exception {
        // Passes @Email (labels <= 63 chars) but exceeds users.email VARCHAR(255); must be 400, not 409.
        String overlongAdminEmail = "a".repeat(64) + "@" + "b".repeat(60) + "." + "c".repeat(60)
                + "." + "d".repeat(60) + "." + "e".repeat(60) + ".example.com";
        assertThat(overlongAdminEmail.length()).isGreaterThan(255);
        String slug = "overlong-mail-" + UUID.randomUUID().toString().substring(0, 8);
        String body = """
                {
                  "name": "Overlong Mail Tenant",
                  "slug": "%s",
                  "adminEmail": "%s"
                }
                """.formatted(slug, overlongAdminEmail);

        mockMvc.perform(post("/api/v1/platform/tenants")
                        .with(asPlatformAdmin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.statusCode").value(400))
                .andExpect(jsonPath("$.errors[0].code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.errors[0].field").value("adminEmail"));
        assertThat(tenantRepository.findBySlug(slug)).isEmpty();
    }

    @Test
    @WithMockUser(roles = "TENANT_ADMIN")
    void updateTenantRejectsNonPlatformUser() throws Exception {
        mockMvc.perform(patch("/api/v1/platform/tenants/{id}", tenant.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Renamed Tenant\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void updateTenantRejectsAnonymous() throws Exception {
        mockMvc.perform(patch("/api/v1/platform/tenants/{id}", tenant.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Renamed Tenant\"}"))
                .andExpect(status().isUnauthorized());
    }

    private void seedFeatureModuleCatalogForFullPreset() {
        for (String key : List.of(
                "DIGITAL_CONTENT", "SUBSCRIPTION", "EMAIL_NOTIFY", "WHITELABEL", "PODCAST", "PODCAST_RSS", "BONUS_CONTENT")) {
            if (featureModuleRepository.findByModuleKey(key).isPresent()) {
                continue;
            }
            FeatureModule module = new FeatureModule();
            module.setModuleKey(key);
            module.setName(key);
            module.setDependsOn(List.of());
            featureModuleRepository.save(module);
        }
    }
}
