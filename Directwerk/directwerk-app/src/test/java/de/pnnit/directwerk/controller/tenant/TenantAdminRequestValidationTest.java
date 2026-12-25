package de.pnnit.directwerk.controller.tenant;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import de.pnnit.directwerk.config.DirectwerkCacheNames;
import de.pnnit.directwerk.modules.core.FeatureModuleKeys;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantBranding;
import de.pnnit.directwerk.modules.core.entity.TenantModuleActivation;
import de.pnnit.directwerk.modules.core.entity.TenantStatus;
import de.pnnit.directwerk.modules.core.repository.TenantBrandingRepository;
import de.pnnit.directwerk.modules.core.repository.TenantModuleActivationRepository;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.multitenancy.TenantContext;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.cache.CacheManager;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc(addFilters = false)
@ActiveProfiles("test")
class TenantAdminRequestValidationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private TenantRepository tenantRepository;

    @Autowired
    private TenantModuleActivationRepository tenantModuleActivationRepository;

    @Autowired
    private TenantBrandingRepository tenantBrandingRepository;

    @Autowired
    private CacheManager cacheManager;

    private Tenant tenant;

    @BeforeEach
    void setUpTenantContext() {
        tenant = new Tenant();
        tenant.setSlug("validation-" + UUID.randomUUID().toString().substring(0, 8));
        tenant.setName("Validation Tenant");
        tenant.setStatus(TenantStatus.ACTIVE);
        tenant = tenantRepository.save(tenant);
        TenantContext.setTenantId(tenant.getId());

        TenantModuleActivation activation = new TenantModuleActivation();
        activation.setTenant(tenant);
        activation.setModuleKey(FeatureModuleKeys.WHITELABEL);
        activation.setActive(true);
        tenantModuleActivationRepository.save(activation);
        cacheManager.getCache(DirectwerkCacheNames.TENANT_MODULE_KEYS).evict(tenant.getId());
    }

    @AfterEach
    void clearTenantContext() {
        TenantContext.clear();
    }

    @Test
    @WithMockUser(roles = "TENANT_ADMIN")
    void inviteUserRejectsOverlongName() throws Exception {
        mockMvc.perform(post("/api/v1/tenant/users/invite")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"new-user@example.com\",\"name\":\"" + "a".repeat(256)
                                + "\",\"role\":\"EDITOR\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.errors[0].field").value("name"));
    }

    @Test
    @WithMockUser(roles = "TENANT_ADMIN")
    void updateBrandingRejectsOverlongUmamiHostUrl() throws Exception {
        TenantBranding branding = new TenantBranding();
        branding.setTenant(tenant);
        branding.setUmamiWebsiteId(UUID.randomUUID().toString());
        tenantBrandingRepository.save(branding);

        mockMvc.perform(put("/api/v1/tenant/branding")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"umamiHostUrl\":\"https://" + "a".repeat(505) + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.errors[0].field").value("umamiHostUrl"));
    }
}
