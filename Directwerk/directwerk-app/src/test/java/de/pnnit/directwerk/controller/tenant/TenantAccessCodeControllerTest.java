package de.pnnit.directwerk.controller.tenant;

import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.service.ModuleGateService;
import de.pnnit.directwerk.modules.subscription.entity.AccessCode;
import de.pnnit.directwerk.modules.subscription.entity.OfferingType;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionProduct;
import de.pnnit.directwerk.modules.subscription.exception.AccessCodeException;
import de.pnnit.directwerk.modules.subscription.service.AccessCodeService;
import de.pnnit.directwerk.multitenancy.TenantContext;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc(addFilters = false)
@ActiveProfiles("test")
class TenantAccessCodeControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private AccessCodeService accessCodeService;

    @MockitoBean
    private ModuleGateService moduleGateService;

    @BeforeEach
    void setUp() {
        TenantContext.setTenantId(10L);
        doNothing().when(moduleGateService).requireModule(anyString());
    }

    @AfterEach
    void clearTenantContext() {
        TenantContext.clear();
    }

    @Test
    @WithMockUser(roles = "TENANT_ADMIN")
    void createCodesReturnsCreatedCodes() throws Exception {
        AccessCode code = accessCode(5L, 30, true);
        when(accessCodeService.createCodes(10L, 7L, 30, 2)).thenReturn(List.of(code));

        mockMvc.perform(post("/api/v1/tenant/access-codes")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"productId": 7, "durationDays": 30, "count": 2}"""))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data[0].id").value(5))
                .andExpect(jsonPath("$.data[0].code").value("ABCD-EFGH-JKLM-NPQR"))
                .andExpect(jsonPath("$.data[0].productId").value(7))
                .andExpect(jsonPath("$.data[0].productTitle").value("Fan"))
                .andExpect(jsonPath("$.data[0].durationDays").value(30))
                .andExpect(jsonPath("$.data[0].active").value(true));

        verify(accessCodeService).createCodes(10L, 7L, 30, 2);
    }

    @Test
    @WithMockUser(roles = "TENANT_ADMIN")
    void createCodesDefaultsCountToOne() throws Exception {
        AccessCode code = accessCode(5L, 30, true);
        when(accessCodeService.createCodes(10L, 7L, 30, 1)).thenReturn(List.of(code));

        mockMvc.perform(post("/api/v1/tenant/access-codes")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"productId": 7, "durationDays": 30}"""))
                .andExpect(status().isCreated());

        verify(accessCodeService).createCodes(10L, 7L, 30, 1);
    }

    @Test
    @WithMockUser(roles = "TENANT_ADMIN")
    void createCodesRejectsOutOfRangeInput() throws Exception {
        mockMvc.perform(post("/api/v1/tenant/access-codes")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"productId": 7, "durationDays": 0, "count": 101}"""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].code").value("VALIDATION_ERROR"));

        verifyNoInteractions(accessCodeService);
    }

    @Test
    @WithMockUser(roles = "TENANT_ADMIN")
    void listCodesReturnsPagingMetadata() throws Exception {
        when(accessCodeService.listCodes(10L, 0, 100)).thenReturn(List.of(accessCode(5L, 30, true)));
        when(accessCodeService.countCodes(10L)).thenReturn(1L);

        mockMvc.perform(get("/api/v1/tenant/access-codes"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].code").value("ABCD-EFGH-JKLM-NPQR"))
                .andExpect(jsonPath("$.metadata.page").value(0))
                .andExpect(jsonPath("$.metadata.size").value(100))
                .andExpect(jsonPath("$.metadata.totalElements").value(1));
    }

    @Test
    @WithMockUser(roles = "TENANT_ADMIN")
    void deactivateCodeReturnsInactiveCode() throws Exception {
        AccessCode code = accessCode(5L, 30, false);
        when(accessCodeService.deactivateCode(10L, 5L)).thenReturn(code);

        mockMvc.perform(delete("/api/v1/tenant/access-codes/5"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.active").value(false));

        verify(accessCodeService).deactivateCode(10L, 5L);
    }

    @Test
    @WithMockUser(roles = "TENANT_ADMIN")
    void deactivateCodeMapsStructuredAccessCodeErrors() throws Exception {
        when(accessCodeService.deactivateCode(10L, 5L)).thenThrow(
                AccessCodeException.conflict(
                        "ACCESS_CODE_ALREADY_REDEEMED",
                        "Redeemed access codes cannot be deactivated"
                ));

        mockMvc.perform(delete("/api/v1/tenant/access-codes/5"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errors[0].code").value("ACCESS_CODE_ALREADY_REDEEMED"));
    }

    private static AccessCode accessCode(Long id, int durationDays, boolean active) {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        SubscriptionProduct product = new SubscriptionProduct();
        product.setId(7L);
        product.setSlug("fan");
        product.setTitle("Fan");
        product.setOfferingType(OfferingType.LEVEL);
        AccessCode code = new AccessCode();
        code.setId(id);
        code.setTenant(tenant);
        code.setProduct(product);
        code.setCode("ABCD-EFGH-JKLM-NPQR");
        code.setDurationDays(durationDays);
        code.setActive(active);
        code.setCreatedAt(Instant.parse("2026-01-01T00:00:00Z"));
        return code;
    }
}
