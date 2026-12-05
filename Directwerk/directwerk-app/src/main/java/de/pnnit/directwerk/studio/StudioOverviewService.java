package de.pnnit.directwerk.studio;

import de.pnnit.directwerk.api.dto.StudioOverviewView;
import de.pnnit.directwerk.api.dto.StudioOverviewView.Counts;
import de.pnnit.directwerk.api.dto.StudioOverviewView.Summary;
import de.pnnit.directwerk.modules.core.content.PublicationSort;
import de.pnnit.directwerk.modules.content.WorkingDraftMaps;
import de.pnnit.directwerk.modules.core.service.ModuleGateService;
import de.pnnit.directwerk.modules.newsletter.entity.Article;
import de.pnnit.directwerk.modules.newsletter.entity.ArticleStatus;
import de.pnnit.directwerk.modules.newsletter.repository.ArticleRepository;
import de.pnnit.directwerk.modules.podcast.entity.Episode;
import de.pnnit.directwerk.modules.podcast.entity.EpisodeStatus;
import de.pnnit.directwerk.modules.podcast.PodcastModule;
import de.pnnit.directwerk.modules.podcast.entity.PodcastSeries;
import de.pnnit.directwerk.modules.podcast.entity.SeriesStatus;
import de.pnnit.directwerk.modules.podcast.repository.EpisodeRepository;
import de.pnnit.directwerk.modules.podcast.repository.PodcastSeriesRepository;
import java.util.List;
import java.util.Map;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Builds the studio dashboard snapshot without walking the paginated content lists.
 */
@Service
public class StudioOverviewService {

    /** The queue is a "what needs attention" sample; counts carry the full totals. */
    static final int QUEUE_LIMIT = 10;

    private final ArticleRepository articleRepository;
    private final EpisodeRepository episodeRepository;
    private final PodcastSeriesRepository seriesRepository;
    private final ModuleGateService moduleGateService;

    public StudioOverviewService(
            ArticleRepository articleRepository,
            EpisodeRepository episodeRepository,
            PodcastSeriesRepository seriesRepository,
            ModuleGateService moduleGateService
    ) {
        this.articleRepository = articleRepository;
        this.episodeRepository = episodeRepository;
        this.seriesRepository = seriesRepository;
        this.moduleGateService = moduleGateService;
    }

    @Transactional(readOnly = true)
    public StudioOverviewView overview(Long tenantId) {
        Counts articles = counts(articleRepository.countByStatus(tenantId));
        boolean podcastActive = moduleGateService.isModuleActive(tenantId, PodcastModule.KEY);
        Counts episodes = podcastActive
                ? counts(episodeRepository.countByStatus(tenantId))
                : new Counts(0, 0, 0, 0);
        Counts series = podcastActive
                ? counts(seriesRepository.countByStatus(tenantId))
                : new Counts(0, 0, 0, 0);

        var queuePage = PageRequest.of(0, QUEUE_LIMIT, PublicationSort.CREATED.toSort());
        List<Summary> articleQueue = articleRepository
                .findSummariesByTenantIdAndStatusIn(
                        tenantId,
                        List.of(ArticleStatus.DRAFT, ArticleStatus.SCHEDULED),
                        queuePage)
                .stream()
                .map(StudioOverviewService::summary)
                .toList();
        List<Summary> episodeQueue = podcastActive
                ? episodeRepository
                        .findSummariesByTenantIdAndStatusIn(
                                tenantId,
                                List.of(EpisodeStatus.DRAFT, EpisodeStatus.SCHEDULED),
                                queuePage)
                        .stream()
                        .map(StudioOverviewService::summary)
                        .toList()
                : List.of();
        List<Summary> seriesQueue = podcastActive
                ? seriesRepository
                        .findByTenantIdAndStatusOrderByTitleAscIdAsc(
                                tenantId, SeriesStatus.DRAFT, PageRequest.of(0, QUEUE_LIMIT))
                        .stream()
                        .map(StudioOverviewService::summary)
                        .toList()
                : List.of();

        return new StudioOverviewView(
                articles,
                episodes,
                series,
                articles.published() > 0 || episodes.published() > 0,
                articleQueue,
                episodeQueue,
                seriesQueue
        );
    }

    private static Counts counts(List<Object[]> rows) {
        long total = 0;
        long draft = 0;
        long scheduled = 0;
        long published = 0;
        for (Object[] row : rows) {
            long count = ((Number) row[1]).longValue();
            total += count;
            switch (String.valueOf(row[0])) {
                case "DRAFT" -> draft += count;
                case "SCHEDULED" -> scheduled += count;
                case "PUBLISHED" -> published += count;
                default -> {
                    // ARCHIVED and any future statuses only contribute to the total.
                }
            }
        }
        return new Counts(total, draft, scheduled, published);
    }

    private static Summary summary(Article article) {
        return new Summary(
                article.getId(),
                displayTitle(article),
                article.getStatus().name(),
                article.getAccessPolicy().name(),
                article.getPublishedAt()
        );
    }

    private static Summary summary(Episode episode) {
        return new Summary(
                episode.getId(),
                displayTitle(episode),
                episode.getStatus().name(),
                episode.getAccessPolicy().name(),
                episode.getPublishedAt()
        );
    }

    private static String displayTitle(Article article) {
        Map<String, Object> draft = article.getWorkingDraft();
        return WorkingDraftMaps.isPresent(draft)
                && WorkingDraftMaps.containsKey(draft, WorkingDraftMaps.TITLE)
                ? WorkingDraftMaps.getString(draft, WorkingDraftMaps.TITLE)
                : article.getTitle();
    }

    private static String displayTitle(Episode episode) {
        Map<String, Object> draft = episode.getWorkingDraft();
        return WorkingDraftMaps.isPresent(draft)
                && WorkingDraftMaps.containsKey(draft, WorkingDraftMaps.TITLE)
                ? WorkingDraftMaps.getString(draft, WorkingDraftMaps.TITLE)
                : episode.getTitle();
    }

    private static Summary summary(PodcastSeries series) {
        return new Summary(
                series.getId(),
                series.getTitle(),
                series.getStatus().name(),
                null,
                null
        );
    }
}
