package de.pnnit.directwerk.controller;

import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import de.pnnit.directwerk.modules.core.service.ModuleGateService;
import de.pnnit.directwerk.modules.podcast.service.SubscriberFeedService;
import de.pnnit.directwerk.multitenancy.TenantContext;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.LongStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Issue #1423 review: exercise the bound through Spring MVC, not only through bean validation
 * metadata. Removing {@code @Valid} from a body endpoint or {@code @Size} from a request param
 * must make these cases fail.
 */
@SpringBootTest
@AutoConfigureMockMvc(addFilters = false)
@ActiveProfiles("test")
class TaxonomyIdBoundsMvcTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private SubscriberFeedService subscriberFeedService;

    @MockitoBean
    private ModuleGateService moduleGateService;

    private static List<Long> tooManyIds() {
        return LongStream.rangeClosed(1, 101).boxed().toList();
    }

    @BeforeEach
    void setUp() {
        TenantContext.setTenantId(10L);
        doNothing().when(moduleGateService).requireModules(anyList());
        DirectwerkUserPrincipal principal = new DirectwerkUserPrincipal(
                5L,
                "editor@example.com",
                "hash",
                10L,
                List.of(new SimpleGrantedAuthority("ROLE_EDITOR")));
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
        SecurityContextHolder.clearContext();
    }

    @Test
    void customFeedBodyRejectsMoreThanTheBound() throws Exception {
        String formatIds = tooManyIds().stream()
                .map(String::valueOf)
                .collect(Collectors.joining(","));
        mockMvc.perform(post("/api/v1/me/feeds")
                        .contentType("application/json")
                        .content("{\"title\":\"Feed\",\"formatIds\":[" + formatIds + "]}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].code").value("VALIDATION_ERROR"));

        verifyNoInteractions(subscriberFeedService);
    }

    @Test
    void feedPreviewParamsRejectMoreThanTheBound() throws Exception {
        mockMvc.perform(get("/api/v1/me/feeds/preview")
                        .param("formatIds",
                                tooManyIds().stream().map(String::valueOf).toArray(String[]::new)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].code").value("VALIDATION_ERROR"));

        verifyNoInteractions(subscriberFeedService);
    }
}
