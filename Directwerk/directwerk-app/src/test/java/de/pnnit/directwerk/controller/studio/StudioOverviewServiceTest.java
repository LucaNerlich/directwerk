package de.pnnit.directwerk.controller.studio;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.api.dto.StudioOverviewView;
import de.pnnit.directwerk.modules.core.FeatureModuleKeys;
import de.pnnit.directwerk.studio.StudioOverviewService;
import de.pnnit.directwerk.modules.content.WorkingDraftMaps;
import de.pnnit.directwerk.modules.core.service.ModuleGateService;
import de.pnnit.directwerk.modules.digital.entity.AccessPolicy;
import de.pnnit.directwerk.modules.newsletter.entity.Article;
import de.pnnit.directwerk.modules.newsletter.entity.ArticleStatus;
import de.pnnit.directwerk.modules.newsletter.repository.ArticleRepository;
import de.pnnit.directwerk.modules.podcast.entity.Episode;
import de.pnnit.directwerk.modules.podcast.entity.EpisodeStatus;
import de.pnnit.directwerk.modules.podcast.entity.PodcastSeries;
import de.pnnit.directwerk.modules.podcast.entity.SeriesStatus;
import de.pnnit.directwerk.modules.podcast.repository.EpisodeRepository;
import de.pnnit.directwerk.modules.podcast.repository.PodcastSeriesRepository;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class StudioOverviewServiceTest {

    private static final Long TENANT_ID = 7L;

    @Mock
    private ArticleRepository articleRepository;

    @Mock
    private EpisodeRepository episodeRepository;

    @Mock
    private PodcastSeriesRepository seriesRepository;

    @Mock
    private ModuleGateService moduleGateService;

    @InjectMocks
    private StudioOverviewService service;

    @Test
    void countsStatusesAndBuildsTheBoundedQueue() {
        when(moduleGateService.isModuleActive(TENANT_ID, FeatureModuleKeys.PODCAST)).thenReturn(true);
        when(articleRepository.countByStatus(TENANT_ID)).thenReturn(List.<Object[]>of(
                new Object[]{ArticleStatus.DRAFT, 2L},
                new Object[]{ArticleStatus.SCHEDULED, 1L},
                new Object[]{ArticleStatus.PUBLISHED, 3L},
                new Object[]{ArticleStatus.ARCHIVED, 1L}
        ));
        when(episodeRepository.countByStatus(TENANT_ID)).thenReturn(List.<Object[]>of(
                new Object[]{EpisodeStatus.PUBLISHED, 4L}
        ));
        when(seriesRepository.countByStatus(TENANT_ID)).thenReturn(List.<Object[]>of(
                new Object[]{SeriesStatus.DRAFT, 1L},
                new Object[]{SeriesStatus.PUBLISHED, 2L}
        ));

        Article article = article(11L, "Draft article", ArticleStatus.DRAFT, Instant.parse("2026-01-01T00:00:00Z"));
        Episode episode = episode(22L, "Draft episode", EpisodeStatus.SCHEDULED);
        PodcastSeries series = series(33L, "Draft show");
        when(articleRepository.findSummariesByTenantIdAndStatusIn(eq(TENANT_ID), any(), any()))
                .thenReturn(List.of(article));
        when(episodeRepository.findSummariesByTenantIdAndStatusIn(eq(TENANT_ID), any(), any()))
                .thenReturn(List.of(episode));
        when(seriesRepository.findByTenantIdAndStatusOrderByTitleAscIdAsc(eq(TENANT_ID), eq(SeriesStatus.DRAFT), any()))
                .thenReturn(List.of(series));

        StudioOverviewView view = service.overview(TENANT_ID);

        assertThat(view.articles()).isEqualTo(new StudioOverviewView.Counts(7, 2, 1, 3));
        assertThat(view.episodes()).isEqualTo(new StudioOverviewView.Counts(4, 0, 0, 4));
        assertThat(view.series()).isEqualTo(new StudioOverviewView.Counts(3, 1, 0, 2));
        assertThat(view.hasPublishedContent()).isTrue();
        assertThat(view.articleQueue()).containsExactly(
                new StudioOverviewView.Summary(11L, "Draft article", "DRAFT", "FREE", article.getPublishedAt()));
        assertThat(view.episodeQueue()).containsExactly(
                new StudioOverviewView.Summary(22L, "Draft episode", "SCHEDULED", "FREE", null));
        assertThat(view.seriesQueue()).containsExactly(
                new StudioOverviewView.Summary(33L, "Draft show", "DRAFT", null, null));
    }

    @Test
    void noPublishedContentWhenOnlyDraftsExist() {
        when(moduleGateService.isModuleActive(TENANT_ID, FeatureModuleKeys.PODCAST)).thenReturn(true);
        when(articleRepository.countByStatus(TENANT_ID)).thenReturn(List.<Object[]>of(
                new Object[]{ArticleStatus.DRAFT, 1L}
        ));
        when(episodeRepository.countByStatus(TENANT_ID)).thenReturn(List.of());
        when(seriesRepository.countByStatus(TENANT_ID)).thenReturn(List.of());
        when(articleRepository.findSummariesByTenantIdAndStatusIn(eq(TENANT_ID), any(), any()))
                .thenReturn(List.of());
        when(episodeRepository.findSummariesByTenantIdAndStatusIn(eq(TENANT_ID), any(), any()))
                .thenReturn(List.of());
        when(seriesRepository.findByTenantIdAndStatusOrderByTitleAscIdAsc(eq(TENANT_ID), eq(SeriesStatus.DRAFT), any()))
                .thenReturn(List.of());

        StudioOverviewView view = service.overview(TENANT_ID);

        assertThat(view.hasPublishedContent()).isFalse();
        assertThat(view.articleQueue()).isEmpty();
    }

    @Test
    void podcastSectionsAreEmptyWhenTheModuleIsInactive() {
        when(moduleGateService.isModuleActive(TENANT_ID, FeatureModuleKeys.PODCAST)).thenReturn(false);
        when(articleRepository.countByStatus(TENANT_ID)).thenReturn(List.<Object[]>of(
                new Object[]{ArticleStatus.DRAFT, 1L}
        ));
        when(articleRepository.findSummariesByTenantIdAndStatusIn(eq(TENANT_ID), any(), any()))
                .thenReturn(List.of());

        StudioOverviewView view = service.overview(TENANT_ID);

        assertThat(view.episodes()).isEqualTo(new StudioOverviewView.Counts(0, 0, 0, 0));
        assertThat(view.series()).isEqualTo(new StudioOverviewView.Counts(0, 0, 0, 0));
        assertThat(view.episodeQueue()).isEmpty();
        assertThat(view.seriesQueue()).isEmpty();
        verifyNoInteractions(episodeRepository, seriesRepository);
    }

    @Test
    void usesTheWorkingDraftTitleInTheQueue() {
        when(moduleGateService.isModuleActive(TENANT_ID, FeatureModuleKeys.PODCAST)).thenReturn(false);
        when(articleRepository.countByStatus(TENANT_ID)).thenReturn(List.<Object[]>of(
                new Object[]{ArticleStatus.DRAFT, 1L}
        ));
        Article article = article(11L, "Base title", ArticleStatus.DRAFT, null);
        article.setWorkingDraft(Map.of(WorkingDraftMaps.TITLE, "Draft title"));
        when(articleRepository.findSummariesByTenantIdAndStatusIn(eq(TENANT_ID), any(), any()))
                .thenReturn(List.of(article));

        StudioOverviewView view = service.overview(TENANT_ID);

        assertThat(view.articleQueue()).containsExactly(
                new StudioOverviewView.Summary(11L, "Draft title", "DRAFT", "FREE", null));
    }

    private static Article article(Long id, String title, ArticleStatus status, Instant publishedAt) {
        Article article = new Article();
        article.setId(id);
        article.setTitle(title);
        article.setStatus(status);
        article.setAccessPolicy(AccessPolicy.FREE);
        article.setPublishedAt(publishedAt);
        return article;
    }

    private static Episode episode(Long id, String title, EpisodeStatus status) {
        Episode episode = new Episode();
        episode.setId(id);
        episode.setTitle(title);
        episode.setStatus(status);
        episode.setAccessPolicy(AccessPolicy.FREE);
        return episode;
    }

    private static PodcastSeries series(Long id, String title) {
        PodcastSeries series = new PodcastSeries();
        series.setId(id);
        series.setTitle(title);
        series.setStatus(SeriesStatus.DRAFT);
        return series;
    }
}
