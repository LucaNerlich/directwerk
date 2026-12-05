package de.pnnit.directwerk.controller.studio;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import de.pnnit.directwerk.api.dto.StudioOverviewView;
import de.pnnit.directwerk.multitenancy.TenantContext;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import de.pnnit.directwerk.studio.StudioOverviewService;
import java.util.List;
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

@SpringBootTest
@AutoConfigureMockMvc(addFilters = false)
@ActiveProfiles("test")
class StudioOverviewControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private StudioOverviewService studioOverviewService;

    @BeforeEach
    void setUp() {
        TenantContext.setTenantId(10L);
        authenticate("EDITOR");
    }

    private void authenticate(String role) {
        DirectwerkUserPrincipal principal = new DirectwerkUserPrincipal(
                5L,
                "user@example.com",
                "hash",
                10L,
                List.of(new SimpleGrantedAuthority("ROLE_" + role)));
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
        SecurityContextHolder.clearContext();
    }

    @Test
    void rejectsSubscribers() throws Exception {
        authenticate("SUBSCRIBER");

        mockMvc.perform(get("/api/v1/studio/overview"))
                .andExpect(status().isForbidden());
    }

    @Test
    void returnsTheOverviewSnapshot() throws Exception {
        when(studioOverviewService.overview(10L)).thenReturn(new StudioOverviewView(
                new StudioOverviewView.Counts(3, 1, 1, 1),
                new StudioOverviewView.Counts(1, 0, 0, 1),
                new StudioOverviewView.Counts(1, 0, 0, 1),
                true,
                List.of(new StudioOverviewView.Summary(7L, "Draft", "DRAFT", "FREE", null)),
                List.of(),
                List.of()
        ));

        mockMvc.perform(get("/api/v1/studio/overview"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.articles.total").value(3))
                .andExpect(jsonPath("$.data.hasPublishedContent").value(true))
                .andExpect(jsonPath("$.data.articleQueue[0].title").value("Draft"));
    }
}
