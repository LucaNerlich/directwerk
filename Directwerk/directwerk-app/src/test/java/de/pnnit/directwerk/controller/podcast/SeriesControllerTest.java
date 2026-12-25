package de.pnnit.directwerk.controller.podcast;

import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.service.ModuleGateService;
import de.pnnit.directwerk.modules.podcast.service.RssFeedSnapshotService;
import de.pnnit.directwerk.modules.podcast.entity.PodcastSeries;
import de.pnnit.directwerk.modules.podcast.entity.SeriesStatus;
import de.pnnit.directwerk.modules.podcast.service.SeriesPurgeService;
import de.pnnit.directwerk.modules.podcast.service.SeriesService;
import de.pnnit.directwerk.modules.queue.JobEnqueueMetadata;
import de.pnnit.directwerk.modules.queue.QueueJob;
import de.pnnit.directwerk.modules.queue.QueueNames;
import de.pnnit.directwerk.modules.queue.QueueService;
import de.pnnit.directwerk.multitenancy.TenantContext;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc(addFilters = false)
@ActiveProfiles("test")
class SeriesControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private SeriesService seriesService;

    @MockitoBean
    private SeriesPurgeService seriesPurgeService;

    @MockitoBean
    private ModuleGateService moduleGateService;

    @MockitoBean
    private RssFeedSnapshotService rssFeedSnapshotService;

    @MockitoBean
    private QueueService queueService;

    @BeforeEach
    void allowModuleGates() {
        doNothing().when(moduleGateService).requireModule(org.mockito.ArgumentMatchers.anyString());
    }

    private void rssEnabled() {
        when(rssFeedSnapshotService.publicRssTenantSlug(10L)).thenReturn(Optional.of("alpha"));
    }

    private void rssDisabled() {
        when(rssFeedSnapshotService.publicRssTenantSlug(10L)).thenReturn(Optional.empty());
    }

    @BeforeEach
    void setUpTenantContext() {
        TenantContext.setTenantId(10L);
    }

    @AfterEach
    void clearTenantContext() {
        TenantContext.clear();
    }

    @Test
    @WithMockUser(roles = "EDITOR")
    void listSeriesForwardsANonZeroOffset() throws Exception {
        when(seriesService.listSeries(10L, false, 100, 50)).thenReturn(List.of());

        mockMvc.perform(get("/api/v1/series?offset=50"))
                .andExpect(status().isOk());

        verify(seriesService).listSeries(10L, false, 100, 50);
    }

    @Test
    @WithMockUser(roles = "EDITOR")
    void listSeriesReturnsTenantSeriesForEditor() throws Exception {
        PodcastSeries series = series(7L);
        when(seriesService.listSeries(10L, false, 100, 0)).thenReturn(List.of(series));

        mockMvc.perform(get("/api/v1/series"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].id").value(7))
                .andExpect(jsonPath("$.data[0].slug").value("main-show"))
                .andExpect(jsonPath("$.data[0].title").value("Main Show"))
                .andExpect(jsonPath("$.data[0].availableActions[0]").value("EDIT"))
                .andExpect(jsonPath("$.data[0].availableActions[1]").value("PUBLISH"));

        verify(seriesService).listSeries(10L, false, 100, 0);
    }

    @Test
    @WithMockUser(roles = "EDITOR")
    void listSeriesIncludesRssUrlWhenPodcastRssModuleEnabled() throws Exception {
        PodcastSeries series = series(7L);
        when(seriesService.listSeries(10L, false, 100, 0)).thenReturn(List.of(series));
        rssEnabled();

        mockMvc.perform(get("/api/v1/series"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].rssUrl").value("http://localhost/feeds/alpha/main-show.xml"));
    }

    @Test
    @WithMockUser(roles = "EDITOR")
    void listSeriesRssUrlIsNullWhenPodcastRssModuleDisabled() throws Exception {
        PodcastSeries series = series(7L);
        when(seriesService.listSeries(10L, false, 100, 0)).thenReturn(List.of(series));
        rssDisabled();

        mockMvc.perform(get("/api/v1/series"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].rssUrl").doesNotExist());

    }

    @Test
    @WithMockUser(roles = "EDITOR")
    void createSeriesReturnsCreatedSeries() throws Exception {
        PodcastSeries series = series(8L);
        series.setItunesExplicit(true);
        when(seriesService.createSeries(
                eq(10L),
                eq("main-show"),
                eq("Main Show"),
                eq("<p>About</p>"),
                eq(null),
                eq("de"),
                eq("News"),
                eq(true),
                eq(null)
        )).thenReturn(series);

        mockMvc.perform(post("/api/v1/series")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "slug": "main-show",
                                  "title": "Main Show",
                                  "description": "<p>About</p>",
                                  "language": "de",
                                  "itunesCategory": "News",
                                  "itunesExplicit": true
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.id").value(8))
                .andExpect(jsonPath("$.data.status").value("DRAFT"))
                .andExpect(jsonPath("$.data.itunesExplicit").value(true));

        verify(seriesService).createSeries(
                eq(10L),
                eq("main-show"),
                eq("Main Show"),
                eq("<p>About</p>"),
                eq(null),
                eq("de"),
                eq("News"),
                eq(true),
                eq(null)
        );
    }

    @Test
    @WithMockUser(roles = "EDITOR")
    void createSeriesIncludesRssUrlWhenPodcastRssModuleEnabled() throws Exception {
        PodcastSeries series = series(8L);
        when(seriesService.createSeries(
                eq(10L), eq("main-show"), eq("Main Show"), eq("<p>About</p>"), eq(null), eq("de"), eq("News"), eq(null), eq(null)
        )).thenReturn(series);
        rssEnabled();

        mockMvc.perform(post("/api/v1/series")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "slug": "main-show",
                                  "title": "Main Show",
                                  "description": "<p>About</p>",
                                  "language": "de",
                                  "itunesCategory": "News"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.rssUrl").value("http://localhost/feeds/alpha/main-show.xml"));
    }

    @Test
    @WithMockUser(roles = "EDITOR")
    void createSeriesRssUrlIsNullWhenPodcastRssModuleDisabled() throws Exception {
        PodcastSeries series = series(8L);
        when(seriesService.createSeries(
                eq(10L), eq("main-show"), eq("Main Show"), eq("<p>About</p>"), eq(null), eq("de"), eq("News"), eq(null), eq(null)
        )).thenReturn(series);
        rssDisabled();

        mockMvc.perform(post("/api/v1/series")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "slug": "main-show",
                                  "title": "Main Show",
                                  "description": "<p>About</p>",
                                  "language": "de",
                                  "itunesCategory": "News"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.rssUrl").doesNotExist());

    }

    @Test
    @WithMockUser(roles = "EDITOR")
    void createSeriesReturnsConflictOnDuplicateSlug() throws Exception {
        when(seriesService.createSeries(
                eq(10L), eq("main-show"), eq("Main Show"), eq(null), eq(null), eq(null), eq(null), eq(null), eq(null)
        )).thenThrow(new de.pnnit.directwerk.modules.core.exception.ConflictException(
                        de.pnnit.directwerk.modules.core.exception.ConflictCodes.SERIES_SLUG_EXISTS,
                        "Series slug already exists: main-show"));

        mockMvc.perform(post("/api/v1/series")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "slug": "main-show",
                                  "title": "Main Show"
                                }
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errors[0].code").value("SERIES_SLUG_EXISTS"));
    }

    @Test
    @WithMockUser(roles = "EDITOR")
    void updateSeriesIncludesRssUrlWhenPodcastRssModuleEnabled() throws Exception {
        PodcastSeries series = series(9L);
        when(seriesService.updateSeries(
                eq(10L), eq(9L), eq(null), eq("Renamed Show"), eq(null), eq(null), eq(null), eq(null), eq(null), eq(null), eq(null)
        )).thenReturn(series);
        rssEnabled();

        mockMvc.perform(put("/api/v1/series/{seriesId}", 9L)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Renamed Show"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.rssUrl").value("http://localhost/feeds/alpha/main-show.xml"));
    }

    @Test
    @WithMockUser(roles = "EDITOR")
    void updateSeriesRssUrlIsNullWhenPodcastRssModuleDisabled() throws Exception {
        PodcastSeries series = series(9L);
        when(seriesService.updateSeries(
                eq(10L), eq(9L), eq(null), eq("Renamed Show"), eq(null), eq(null), eq(null), eq(null), eq(null), eq(null), eq(null)
        )).thenReturn(series);
        rssDisabled();

        mockMvc.perform(put("/api/v1/series/{seriesId}", 9L)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Renamed Show"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.rssUrl").doesNotExist());
    }

    @Test
    @WithMockUser(roles = "EDITOR")
    void updateSeriesReturnsConflictOnDuplicateSlug() throws Exception {
        when(seriesService.updateSeries(
                eq(10L), eq(9L), eq("taken-slug"), eq(null), eq(null), eq(null), eq(null), eq(null), eq(null), eq(null), eq(null)
        )).thenThrow(new de.pnnit.directwerk.modules.core.exception.ConflictException(
                        de.pnnit.directwerk.modules.core.exception.ConflictCodes.SERIES_SLUG_EXISTS,
                        "Series slug already exists: taken-slug"));

        mockMvc.perform(put("/api/v1/series/{seriesId}", 9L)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "slug": "taken-slug"
                                }
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errors[0].code").value("SERIES_SLUG_EXISTS"));
    }

    @Test
    @WithMockUser(roles = "EDITOR")
    void previewPurgeReturnsCounts() throws Exception {
        when(seriesPurgeService.preview(10L, 9L)).thenReturn(new SeriesPurgeService.SeriesPurgePreview(
                9L,
                "main-show",
                "Main Show",
                "PUBLISHED",
                3,
                1,
                List.of(new SeriesPurgeService.PurgedAsset(21L, "episode.mp3")),
                List.of(new SeriesPurgeService.PurgedAsset(20L, "shared.jpg")),
                List.of(21L, 20L)
        ));

        mockMvc.perform(get("/api/v1/series/{seriesId}/purge", 9L))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.episodeCount").value(3))
                .andExpect(jsonPath("$.data.assetsToDelete[0].id").value(21))
                .andExpect(jsonPath("$.data.assetsRetained[0].id").value(20))
                .andExpect(jsonPath("$.data.candidateAssetIds").doesNotExist());
    }

    @Test
    void purgeSeriesQueuesBackgroundJob() throws Exception {
        UUID jobId = UUID.randomUUID();
        QueueJob queued = mock(QueueJob.class);
        when(queued.id()).thenReturn(jobId);
        when(queueService.enqueue(
                any(String.class),
                any(JsonNode.class),
                eq(0),
                eq(null),
                eq(null),
                any(JobEnqueueMetadata.class)
        )).thenReturn(queued);

        DirectwerkUserPrincipal principal = editorPrincipal();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
        try {
            mockMvc.perform(post("/api/v1/series/{seriesId}/purge", 9L)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"confirmSlug":"main-show"}
                                    """))
                    .andExpect(status().isAccepted())
                    .andExpect(jsonPath("$.data.jobId").value(jobId.toString()))
                    .andExpect(jsonPath("$.data.seriesId").value(9));
        } finally {
            SecurityContextHolder.clearContext();
        }

        verify(seriesPurgeService).validatePurge(10L, 9L, "main-show");
        verify(queueService).enqueue(
                eq(QueueNames.PODCAST_SERIES_PURGE),
                any(JsonNode.class),
                eq(0),
                eq(null),
                eq(null),
                any(JobEnqueueMetadata.class)
        );
    }

    private static DirectwerkUserPrincipal editorPrincipal() {
        return new DirectwerkUserPrincipal(
                5L,
                "editor@example.test",
                "hash",
                10L,
                List.of(new SimpleGrantedAuthority("ROLE_EDITOR"))
        );
    }

    @Test
    @WithMockUser(roles = "SUBSCRIBER")
    void purgeSeriesRejectsSubscriberRole() throws Exception {
        mockMvc.perform(post("/api/v1/series/{seriesId}/purge", 9L)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"confirmSlug":"main-show"}
                                """))
                .andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(roles = "SUBSCRIBER")
    void listSeriesRejectsSubscriberRole() throws Exception {
        mockMvc.perform(get("/api/v1/series"))
                .andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(roles = "EDITOR")
    void getSeriesIncludesRssUrlWhenPodcastRssModuleEnabled() throws Exception {
        PodcastSeries series = series(9L);
        when(seriesService.requireSeries(10L, 9L)).thenReturn(series);
        rssEnabled();

        mockMvc.perform(get("/api/v1/series/{seriesId}", 9L))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.rssUrl").value("http://localhost/feeds/alpha/main-show.xml"));
    }

    @Test
    @WithMockUser(roles = "EDITOR")
    void getSeriesRssUrlIsNullWhenPodcastRssModuleDisabled() throws Exception {
        PodcastSeries series = series(9L);
        when(seriesService.requireSeries(10L, 9L)).thenReturn(series);
        rssDisabled();

        mockMvc.perform(get("/api/v1/series/{seriesId}", 9L))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.rssUrl").doesNotExist());
    }

    private static PodcastSeries series(Long id) {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");

        PodcastSeries series = new PodcastSeries();
        series.setId(id);
        series.setTenant(tenant);
        series.setSlug("main-show");
        series.setTitle("Main Show");
        series.setDescription("<p>About</p>");
        series.setLanguage("de");
        series.setItunesCategory("News");
        series.setStatus(SeriesStatus.DRAFT);
        series.setCreatedAt(Instant.parse("2026-07-20T12:00:00Z"));
        series.setUpdatedAt(Instant.parse("2026-07-20T12:00:00Z"));
        return series;
    }
}
