package de.pnnit.directwerk.controller.tenant;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.core.service.ModuleGateService;
import de.pnnit.directwerk.modules.newsletter.ArticleRssModule;
import de.pnnit.directwerk.modules.newsletter.feed.ArticleFeed;
import de.pnnit.directwerk.modules.newsletter.service.ArticleFeedService;
import de.pnnit.directwerk.modules.subscription.SubscriptionModule;
import de.pnnit.directwerk.multitenancy.TenantContext;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

/** #1233: the article feed admin list exposes its page bounds and the tenant total. */
@SpringBootTest
@AutoConfigureMockMvc(addFilters = false)
@ActiveProfiles("test")
class TenantArticleFeedControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private ArticleFeedService articleFeedService;

    @MockitoBean
    private ModuleGateService moduleGateService;

    @BeforeEach
    void setUpTenantContext() {
        TenantContext.setTenantId(10L);
    }

    @AfterEach
    void clearTenantContext() {
        TenantContext.clear();
    }

    @Test
    @WithMockUser(roles = "TENANT_ADMIN")
    void listFeedsReturnsOnePageWithTheTenantTotal() throws Exception {
        when(articleFeedService.listTenantFeeds(10L, 1, 25)).thenReturn(List.of(feed(42L)));
        when(articleFeedService.countTenantFeeds(10L)).thenReturn(120L);

        mockMvc.perform(get("/api/v1/tenant/article-feeds")
                        .param("page", "1")
                        .param("size", "25"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].id").value(42))
                .andExpect(jsonPath("$.data[0].userEmail").value("sub@example.test"))
                .andExpect(jsonPath("$.metadata.page").value(1))
                .andExpect(jsonPath("$.metadata.size").value(25))
                .andExpect(jsonPath("$.metadata.totalElements").value(120));

        verify(articleFeedService).listTenantFeeds(10L, 1, 25);
        verify(articleFeedService).countTenantFeeds(10L);
        verify(moduleGateService).requireModules(
                List.of(ArticleRssModule.KEY, SubscriptionModule.MODULE_KEY));
    }

    @Test
    @WithMockUser(roles = "TENANT_ADMIN")
    void listFeedsRejectsAnOutOfRangeSize() throws Exception {
        mockMvc.perform(get("/api/v1/tenant/article-feeds").param("size", "201"))
                .andExpect(status().isBadRequest());
    }

    private static ArticleFeed feed(Long id) {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");

        User user = new User();
        user.setId(7L);
        user.setEmail("sub@example.test");

        ArticleFeed feed = new ArticleFeed();
        feed.setId(id);
        feed.setTenant(tenant);
        feed.setUser(user);
        feed.setFeedToken("token-" + id);
        feed.setTitle("Mein Feed");
        feed.setDefaultFeed(false);
        feed.setEnabled(true);
        feed.setCreatedAt(Instant.parse("2026-07-20T12:00:00Z"));
        feed.setUpdatedAt(Instant.parse("2026-07-20T12:00:00Z"));
        return feed;
    }
}
