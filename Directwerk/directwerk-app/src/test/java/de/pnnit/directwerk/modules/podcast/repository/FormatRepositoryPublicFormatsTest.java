package de.pnnit.directwerk.modules.podcast.repository;

import static org.assertj.core.api.Assertions.assertThat;

import de.pnnit.directwerk.modules.core.entity.Auditable;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantStatus;
import de.pnnit.directwerk.modules.podcast.entity.Episode;
import de.pnnit.directwerk.modules.podcast.entity.EpisodeStatus;
import de.pnnit.directwerk.modules.podcast.entity.Format;
import de.pnnit.directwerk.modules.podcast.entity.PodcastSeries;
import de.pnnit.directwerk.modules.podcast.entity.SeriesStatus;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.ActiveProfiles;

/**
 * The public feed-builder catalog must not list formats left orphaned by a series purge.
 */
@DataJpaTest
@ActiveProfiles("test")
class FormatRepositoryPublicFormatsTest {

    private static final Instant NOW = Instant.parse("2026-01-01T00:00:00Z");

    @Autowired
    private FormatRepository formatRepository;

    @Autowired
    private TestEntityManager entityManager;

    @Test
    void listsOnlyActiveFormatsWithPublishedEpisodesInPublishedSeriesForTheTenant() {
        Tenant tenant = persistTenant("alpha");
        Tenant other = persistTenant("beta");
        PodcastSeries published = persistSeries(tenant, "published-show", SeriesStatus.PUBLISHED);
        PodcastSeries draft = persistSeries(tenant, "draft-show", SeriesStatus.DRAFT);

        Format listed = persistFormat(tenant, "listed", 1, true);
        Format draftEpisode = persistFormat(tenant, "draft-episode", 2, true);
        Format draftSeries = persistFormat(tenant, "draft-series", 3, true);
        Format orphan = persistFormat(tenant, "orphan", 4, true);
        Format inactive = persistFormat(tenant, "inactive", 5, false);
        Format otherTenant = persistFormat(other, "other", 6, true);

        persistEpisode(tenant, published, "ep-1", EpisodeStatus.PUBLISHED, listed);
        persistEpisode(tenant, published, "ep-2", EpisodeStatus.DRAFT, draftEpisode);
        persistEpisode(tenant, draft, "ep-3", EpisodeStatus.PUBLISHED, draftSeries);
        persistEpisode(tenant, published, "ep-4", EpisodeStatus.PUBLISHED, inactive);
        persistEpisode(other, persistSeries(other, "other-show", SeriesStatus.PUBLISHED),
                "ep-5", EpisodeStatus.PUBLISHED, otherTenant);
        entityManager.flush();
        entityManager.clear();

        assertThat(formatRepository.findPublicFormatsByTenantId(
                tenant.getId(), EpisodeStatus.PUBLISHED, SeriesStatus.PUBLISHED, PageRequest.of(0, 50)))
                .extracting(Format::getSlug)
                .containsExactly("listed");
        assertThat(orphan.getId()).isNotNull();
        assertThat(draft.getId()).isNotNull();
    }

    private Tenant persistTenant(String slug) {
        Tenant tenant = new Tenant();
        tenant.setSlug(slug);
        tenant.setName(slug);
        tenant.setStatus(TenantStatus.ACTIVE);
        return entityManager.persist(stamp(tenant));
    }

    private PodcastSeries persistSeries(Tenant tenant, String slug, SeriesStatus status) {
        PodcastSeries series = new PodcastSeries();
        series.setTenant(tenant);
        series.setSlug(slug);
        series.setTitle(slug);
        series.setStatus(status);
        return entityManager.persist(stamp(series));
    }

    private Format persistFormat(Tenant tenant, String slug, int sortOrder, boolean active) {
        Format format = new Format();
        format.setTenant(tenant);
        format.setSlug(slug);
        format.setName(slug);
        format.setSortOrder(sortOrder);
        format.setActive(active);
        return entityManager.persist(stamp(format));
    }

    private void persistEpisode(Tenant tenant, PodcastSeries series, String slug, EpisodeStatus status, Format format) {
        Episode episode = new Episode();
        episode.setTenant(tenant);
        episode.setSeries(series);
        episode.setSlug(slug);
        episode.setTitle(slug);
        episode.setStatus(status);
        episode.getFormats().add(format);
        entityManager.persist(stamp(episode));
    }

    private static <T extends Auditable> T stamp(T entity) {
        entity.setCreatedAt(NOW);
        entity.setUpdatedAt(NOW);
        return entity;
    }
}
