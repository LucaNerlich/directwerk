package de.pnnit.directwerk.controller.digital;

import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import de.pnnit.directwerk.modules.core.service.ModuleGateService;
import de.pnnit.directwerk.modules.digital.entity.AccessPolicy;
import de.pnnit.directwerk.modules.digital.entity.DigitalPublication;
import de.pnnit.directwerk.modules.digital.entity.DigitalPublicationStatus;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.modules.digital.service.DigitalPublicationService;
import de.pnnit.directwerk.multitenancy.TenantContext;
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
class DigitalPublicationControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private DigitalPublicationService digitalPublicationService;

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
    @WithMockUser(roles = "EDITOR")
    void createAcceptsUppercaseSlugAndNormalizesInService() throws Exception {
        when(digitalPublicationService.createDraft(10L, "My-Bonus", "Bonus", null, 5L, null, null))
                .thenReturn(publication("my-bonus"));

        mockMvc.perform(post("/api/v1/digital-publications")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"slug\":\"My-Bonus\",\"title\":\"Bonus\",\"assetId\":5}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.slug").value("my-bonus"));

        verify(digitalPublicationService).createDraft(10L, "My-Bonus", "Bonus", null, 5L, null, null);
    }

    @Test
    @WithMockUser(roles = "EDITOR")
    void updateAcceptsSlugWithConsecutiveHyphens() throws Exception {
        when(digitalPublicationService.updateDraft(10L, 7L, "My--Bonus", null, null, null, null, null))
                .thenReturn(publication("my--bonus"));

        mockMvc.perform(put("/api/v1/digital-publications/{publicationId}", 7L)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"slug\":\"My--Bonus\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.slug").value("my--bonus"));
    }

    @Test
    @WithMockUser(roles = "EDITOR")
    void createRejectsInvalidSlug() throws Exception {
        mockMvc.perform(post("/api/v1/digital-publications")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"slug\":\"Invalid Slug!\",\"title\":\"Bonus\",\"assetId\":5}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].code").value("VALIDATION_ERROR"));

        verifyNoInteractions(digitalPublicationService);
    }

    private static DigitalPublication publication(String slug) {
        MediaAsset asset = new MediaAsset();
        asset.setId(5L);
        asset.setOriginalFilename("bonus.pdf");
        asset.setMimeType("application/pdf");
        asset.setSizeBytes(1234L);

        DigitalPublication publication = new DigitalPublication();
        publication.setId(7L);
        publication.setSlug(slug);
        publication.setTitle("Bonus");
        publication.setAsset(asset);
        publication.setAccessPolicy(AccessPolicy.FREE);
        publication.setStatus(DigitalPublicationStatus.DRAFT);
        return publication;
    }
}
