package de.pnnit.directwerk.studio;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.api.dto.StudioOverviewView;
import de.pnnit.directwerk.modules.core.FeatureModuleKeys;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantStatus;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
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
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.test.context.ActiveProfiles;

/**
 * Executes the overview JPQL against the database: tenant isolation, the bounded queue,
 * and the DRAFT/SCHEDULED filter are what the dashboard depends on.
 */
@DataJpaTest
@ActiveProfiles("test")
class StudioOverviewQueryTest {

    private static final Instant NOW = Instant.parse("2026-01-01T00:00:00Z");

    @Autowired
    private ArticleRepository articleRepository;

    @Autowired
    private EpisodeRepository episodeRepository;

    @Autowired
    private PodcastSeriesRepository podcastSeriesRepository;

    @Autowired
    private TenantRepository tenantRepository;

    @Autowired
    private TestEntityManager entityManager;

    @Test
    void countsAndCapsQueuesPerTenant() {
        Tenant tenantA = tenant("overview-a");
        Tenant tenantB = tenant("overview-b");
        PodcastSeries seriesA = series(tenantA, "show-a");
        PodcastSeries seriesB = series(tenantB, "show-b");

        for (int index = 0; index < 11; index += 1) {
            article(tenantA, "draft-a-" + index, "Draft " + index, ArticleStatus.DRAFT,
                    NOW.plusSeconds(index));
        }
        article(tenantA, "scheduled-a", "Scheduled", ArticleStatus.SCHEDULED, NOW.plusSeconds(20));
        article(tenantA, "published-a", "Published", ArticleStatus.PUBLISHED, NOW.plusSeconds(21));
        article(tenantB, "draft-b", "Other tenant draft", ArticleStatus.DRAFT, NOW);
        episode(tenantA, seriesA, "draft-episode-a", "Draft episode", EpisodeStatus.DRAFT);
        episode(tenantB, seriesB, "draft-episode-b", "Other tenant episode", EpisodeStatus.DRAFT);
        entityManager.flush();
        entityManager.clear();

        ModuleGateService moduleGateService = mock(ModuleGateService.class);
        when(moduleGateService.isModuleActive(tenantA.getId(), FeatureModuleKeys.PODCAST)).thenReturn(true);
        when(moduleGateService.isModuleActive(tenantB.getId(), FeatureModuleKeys.PODCAST)).thenReturn(true);
        StudioOverviewService service = new StudioOverviewService(
                articleRepository, episodeRepository, podcastSeriesRepository, moduleGateService);

        StudioOverviewView viewA = service.overview(tenantA.getId());

        assertThat(viewA.articles()).isEqualTo(new StudioOverviewView.Counts(13, 11, 1, 1));
        assertThat(viewA.articleQueue()).hasSize(10);
        assertThat(viewA.articleQueue())
                .allMatch(item -> item.status().equals("DRAFT") || item.status().equals("SCHEDULED"));
        assertThat(viewA.episodes()).isEqualTo(new StudioOverviewView.Counts(1, 1, 0, 0));
        assertThat(viewA.episodeQueue()).extracting(StudioOverviewView.Summary::title)
                .containsExactly("Draft episode");
        assertThat(viewA.series()).isEqualTo(new StudioOverviewView.Counts(1, 1, 0, 0));
        assertThat(viewA.seriesQueue()).extracting(StudioOverviewView.Summary::title)
                .containsExactly("show-a");
        assertThat(viewA.hasPublishedContent()).isTrue();

        StudioOverviewView viewB = service.overview(tenantB.getId());

        assertThat(viewB.articles()).isEqualTo(new StudioOverviewView.Counts(1, 1, 0, 0));
        assertThat(viewB.articleQueue()).extracting(StudioOverviewView.Summary::title)
                .containsExactly("Other tenant draft");
        assertThat(viewB.episodes().total()).isEqualTo(1);
        assertThat(viewB.hasPublishedContent()).isFalse();
    }

    private Tenant tenant(String slug) {
        Tenant tenant = new Tenant();
        tenant.setSlug(slug);
        tenant.setName(slug);
        tenant.setStatus(TenantStatus.ACTIVE);
        tenant.setCreatedAt(NOW);
        tenant.setUpdatedAt(NOW);
        return tenantRepository.save(tenant);
    }

    private PodcastSeries series(Tenant tenant, String slug) {
        PodcastSeries series = new PodcastSeries();
        series.setTenant(tenant);
        series.setSlug(slug);
        series.setTitle(slug);
        series.setStatus(SeriesStatus.DRAFT);
        series.setCreatedAt(NOW);
        series.setUpdatedAt(NOW);
        return podcastSeriesRepository.save(series);
    }

    private void article(Tenant tenant, String slug, String title, ArticleStatus status, Instant createdAt) {
        Article article = new Article();
        article.setTenant(tenant);
        article.setSlug(slug);
        article.setTitle(title);
        article.setStatus(status);
        article.setAccessPolicy(AccessPolicy.FREE);
        article.setCreatedAt(createdAt);
        article.setUpdatedAt(createdAt);
        articleRepository.save(article);
    }

    private void episode(Tenant tenant, PodcastSeries series, String slug, String title, EpisodeStatus status) {
        Episode episode = new Episode();
        episode.setTenant(tenant);
        episode.setSeries(series);
        episode.setSlug(slug);
        episode.setTitle(title);
        episode.setStatus(status);
        episode.setAccessPolicy(AccessPolicy.FREE);
        episode.setCreatedAt(NOW);
        episode.setUpdatedAt(NOW);
        episodeRepository.save(episode);
    }
}
