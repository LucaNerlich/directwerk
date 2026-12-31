package de.pnnit.directwerk.search;

import static org.assertj.core.api.Assertions.assertThat;

import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantStatus;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.digital.entity.AssetScope;
import de.pnnit.directwerk.modules.digital.entity.AssetStatus;
import de.pnnit.directwerk.modules.digital.entity.AssetType;
import de.pnnit.directwerk.modules.digital.entity.AssetVisibility;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.modules.digital.repository.MediaAssetRepository;
import de.pnnit.directwerk.modules.newsletter.entity.Article;
import de.pnnit.directwerk.modules.newsletter.entity.ArticleStatus;
import de.pnnit.directwerk.modules.newsletter.repository.ArticleRepository;
import de.pnnit.directwerk.modules.podcast.entity.PodcastSeries;
import de.pnnit.directwerk.modules.podcast.entity.SeriesStatus;
import de.pnnit.directwerk.modules.podcast.repository.PodcastSeriesRepository;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.ActiveProfiles;

@DataJpaTest
@ActiveProfiles("test")
class PublicationSearchRepositoryTest {

    private static final Instant NOW = Instant.parse("2026-01-01T00:00:00Z");

    @Autowired
    private ArticleRepository articleRepository;

    @Autowired
    private PodcastSeriesRepository podcastSeriesRepository;

    @Autowired
    private MediaAssetRepository mediaAssetRepository;

    @Autowired
    private TenantRepository tenantRepository;

    @Autowired
    private TestEntityManager entityManager;

    @Test
    void articleSearchMatchesTitleSlugEscapesWildcardsAndScopesTenant() {
        Tenant alpha = tenant("alpha");
        Tenant beta = tenant("beta");
        article(alpha, "batman-arkham", "Batman: Arkham");
        article(alpha, "curses", "Curses");
        article(alpha, "fifty-percent", "50% Off");
        article(beta, "batman-beta", "Batman: Beta");
        entityManager.flush();
        entityManager.clear();

        assertThat(articleRepository.findPublicByIds(
                alpha.getId(),
                articleRepository.searchIdsByTenantId(alpha.getId(), "BATMAN", PageRequest.of(0, 10))))
                .extracting(Article::getSlug)
                .containsExactly("batman-arkham");
        assertThat(articleRepository.findPublicByIds(
                alpha.getId(),
                articleRepository.searchIdsByTenantId(alpha.getId(), "curs", PageRequest.of(0, 10))))
                .extracting(Article::getSlug)
                .containsExactly("curses");
        assertThat(articleRepository.findPublicByIds(
                alpha.getId(),
                articleRepository.searchIdsByTenantId(alpha.getId(), "50!%", PageRequest.of(0, 10))))
                .extracting(Article::getSlug)
                .containsExactly("fifty-percent");
    }

    @Test
    void seriesSearchMatchesTitleSlugAndRespectsPublishedFilter() {
        Tenant alpha = tenant("alpha");
        Tenant beta = tenant("beta");
        series(alpha, "batman-show", "Batman Show", SeriesStatus.DRAFT);
        series(alpha, "curses-show", "Curses", SeriesStatus.PUBLISHED);
        series(alpha, "fifty-percent", "50% Off", SeriesStatus.PUBLISHED);
        series(beta, "batman-beta", "Batman Beta", SeriesStatus.PUBLISHED);
        entityManager.flush();
        entityManager.clear();

        assertThat(podcastSeriesRepository.searchByTenantId(
                alpha.getId(), "BATMAN", PageRequest.of(0, 10)))
                .extracting(PodcastSeries::getSlug)
                .containsExactly("batman-show");
        assertThat(podcastSeriesRepository.searchByTenantId(
                alpha.getId(), "curs", PageRequest.of(0, 10)))
                .extracting(PodcastSeries::getSlug)
                .containsExactly("curses-show");
        assertThat(podcastSeriesRepository.searchPublishedByTenantId(
                alpha.getId(), "batman", PageRequest.of(0, 10)))
                .isEmpty();
        assertThat(podcastSeriesRepository.searchPublishedByTenantId(
                alpha.getId(), "50!%", PageRequest.of(0, 10)))
                .extracting(PodcastSeries::getSlug)
                .containsExactly("fifty-percent");
    }

    @Test
    void mediaSearchFiltersFilenameInJpqlAndUnreferencedNativeQueries() {
        Tenant tenant = tenant("alpha");
        mediaAsset(tenant, "alpha/private/images/interview-cover.png", "Interview Cover.png");
        mediaAsset(tenant, "alpha/private/images/logo.png", "logo.png");
        mediaAsset(tenant, "alpha/private/documents/fifty.pdf", "50% off.pdf");
        entityManager.flush();
        entityManager.clear();

        assertThat(mediaAssetRepository.findFiltered(
                null, null, "cover", PageRequest.of(0, 10)))
                .extracting(MediaAsset::getOriginalFilename)
                .containsExactly("Interview Cover.png");
        assertThat(mediaAssetRepository.findFiltered(
                null, null, "50!%", PageRequest.of(0, 10)))
                .extracting(MediaAsset::getOriginalFilename)
                .containsExactly("50% off.pdf");
        assertThat(mediaAssetRepository.findFilteredUnreferencedIds(
                tenant.getId(), null, null, "cover", PageRequest.of(0, 10)))
                .containsExactly(mediaAssetRepository.findFiltered(
                        null, null, "cover", PageRequest.of(0, 10)).getFirst().getId());
    }

    private Tenant tenant(String slug) {
        Tenant tenant = new Tenant();
        tenant.setSlug(slug);
        tenant.setName(slug);
        tenant.setStatus(TenantStatus.ACTIVE);
        stamp(tenant);
        return tenantRepository.save(tenant);
    }

    private void article(Tenant tenant, String slug, String title) {
        Article article = new Article();
        article.setTenant(tenant);
        article.setSlug(slug);
        article.setTitle(title);
        article.setStatus(ArticleStatus.DRAFT);
        article.setAccessPolicy(de.pnnit.directwerk.modules.digital.entity.AccessPolicy.FREE);
        stamp(article);
        articleRepository.save(article);
    }

    private void series(Tenant tenant, String slug, String title, SeriesStatus status) {
        PodcastSeries series = new PodcastSeries();
        series.setTenant(tenant);
        series.setSlug(slug);
        series.setTitle(title);
        series.setStatus(status);
        stamp(series);
        podcastSeriesRepository.save(series);
    }

    private void mediaAsset(Tenant tenant, String s3Key, String filename) {
        MediaAsset asset = new MediaAsset();
        asset.setTenant(tenant);
        asset.setS3Key(s3Key);
        asset.setVisibility(AssetVisibility.PRIVATE);
        asset.setScope(AssetScope.CONTENT);
        asset.setAssetType(AssetType.IMAGE);
        asset.setStatus(AssetStatus.READY);
        asset.setOriginalFilename(filename);
        stamp(asset);
        mediaAssetRepository.save(asset);
    }

    private static <T extends de.pnnit.directwerk.modules.core.entity.Auditable> void stamp(T entity) {
        entity.setCreatedAt(NOW);
        entity.setUpdatedAt(NOW);
    }
}
