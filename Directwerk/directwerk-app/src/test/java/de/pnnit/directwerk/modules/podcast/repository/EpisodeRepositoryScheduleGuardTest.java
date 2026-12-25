package de.pnnit.directwerk.modules.podcast.repository;

import static org.assertj.core.api.Assertions.assertThat;

import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantStatus;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.podcast.entity.Episode;
import de.pnnit.directwerk.modules.podcast.entity.EpisodeStatus;
import de.pnnit.directwerk.modules.podcast.entity.Format;
import de.pnnit.directwerk.modules.podcast.entity.PodcastSeries;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.test.context.ActiveProfiles;

@DataJpaTest
@ActiveProfiles("test")
class EpisodeRepositoryScheduleGuardTest {

    private static final Instant NOW = Instant.parse("2026-01-01T00:00:00Z");

    @Autowired
    private EpisodeRepository episodeRepository;

    @Autowired
    private PodcastSeriesRepository podcastSeriesRepository;

    @Autowired
    private FormatRepository formatRepository;

    @Autowired
    private TenantRepository tenantRepository;

    @Autowired
    private TestEntityManager entityManager;

    @Test
    void findsScheduledEpisodeWithoutFormat() {
        Tenant tenant = persistTenant("alpha");
        PodcastSeries series = persistSeries(tenant);
        persistEpisode(tenant, series, "scheduled-empty", EpisodeStatus.SCHEDULED, null);
        Format format = persistFormat(tenant);
        persistEpisode(tenant, series, "scheduled-formatted", EpisodeStatus.SCHEDULED, format);
        persistEpisode(tenant, series, "draft-empty", EpisodeStatus.DRAFT, null);
        entityManager.flush();

        assertThat(episodeRepository.existsByTenantIdAndStatusAndFormatsEmpty(
                tenant.getId(), EpisodeStatus.SCHEDULED)).isTrue();
        assertThat(episodeRepository.existsByTenantIdAndStatusAndFormatsEmpty(
                tenant.getId(), EpisodeStatus.DRAFT)).isTrue();
    }

    @Test
    void ignoresScheduledEpisodeWithFormat() {
        Tenant tenant = persistTenant("beta");
        PodcastSeries series = persistSeries(tenant);
        Format format = persistFormat(tenant);
        persistEpisode(tenant, series, "scheduled-formatted", EpisodeStatus.SCHEDULED, format);
        entityManager.flush();

        assertThat(episodeRepository.existsByTenantIdAndStatusAndFormatsEmpty(
                tenant.getId(), EpisodeStatus.SCHEDULED)).isFalse();
    }

    @Test
    void guardsMatchScheduledEpisodesBySeriesAndFormatWithinTenant() {
        Tenant tenant = persistTenant("delta");
        Tenant otherTenant = persistTenant("epsilon");
        PodcastSeries series = persistSeries(tenant);
        PodcastSeries otherSeries = persistSeries(otherTenant);
        Format format = persistFormat(tenant);
        Format otherFormat = persistFormat(otherTenant);
        persistEpisode(tenant, series, "scheduled", EpisodeStatus.SCHEDULED, format);
        persistEpisode(tenant, series, "draft", EpisodeStatus.DRAFT, format);
        persistEpisode(otherTenant, otherSeries, "other-scheduled", EpisodeStatus.SCHEDULED, otherFormat);
        entityManager.flush();

        assertThat(episodeRepository.existsByTenantIdAndSeriesIdAndStatus(
                tenant.getId(), series.getId(), EpisodeStatus.SCHEDULED)).isTrue();
        assertThat(episodeRepository.existsByTenantIdAndSeriesIdAndStatus(
                tenant.getId(), series.getId(), EpisodeStatus.PUBLISHED)).isFalse();
        assertThat(episodeRepository.existsByTenantIdAndSeriesIdAndStatus(
                tenant.getId(), otherSeries.getId(), EpisodeStatus.SCHEDULED)).isFalse();
        assertThat(episodeRepository.existsByTenantIdAndFormatsIdAndStatus(
                tenant.getId(), format.getId(), EpisodeStatus.SCHEDULED)).isTrue();
        assertThat(episodeRepository.existsByTenantIdAndFormatsIdAndStatus(
                tenant.getId(), format.getId(), EpisodeStatus.PUBLISHED)).isFalse();
        assertThat(episodeRepository.existsByTenantIdAndFormatsIdAndStatus(
                tenant.getId(), otherFormat.getId(), EpisodeStatus.SCHEDULED)).isFalse();
    }

    @Test
    void resolvesAndLocksScheduleParents() {
        Tenant tenant = persistTenant("gamma");
        PodcastSeries series = persistSeries(tenant);
        Format format = persistFormat(tenant);
        Episode saved = persistEpisode(tenant, series, "scheduled-formatted", EpisodeStatus.SCHEDULED, format);
        entityManager.flush();
        entityManager.clear();

        assertThat(episodeRepository.findSeriesIdByIdAndTenantId(saved.getId(), tenant.getId()))
                .contains(series.getId());
        assertThat(episodeRepository.findFormatIdsByIdAndTenantId(saved.getId(), tenant.getId()))
                .containsExactly(format.getId());
        assertThat(podcastSeriesRepository.findByIdAndTenantIdForUpdate(series.getId(), tenant.getId()))
                .isPresent();
        assertThat(formatRepository.findByIdAndTenantIdForUpdate(format.getId(), tenant.getId()))
                .isPresent();
    }

    private Tenant persistTenant(String slug) {
        Tenant tenant = new Tenant();
        tenant.setSlug(slug);
        tenant.setName(slug);
        tenant.setStatus(TenantStatus.ACTIVE);
        tenant.setCreatedAt(NOW);
        tenant.setUpdatedAt(NOW);
        return tenantRepository.save(tenant);
    }

    private PodcastSeries persistSeries(Tenant tenant) {
        PodcastSeries series = new PodcastSeries();
        series.setTenant(tenant);
        series.setSlug("show");
        series.setTitle("Show");
        series.setCreatedAt(NOW);
        series.setUpdatedAt(NOW);
        return podcastSeriesRepository.save(series);
    }

    private Format persistFormat(Tenant tenant) {
        Format format = new Format();
        format.setTenant(tenant);
        format.setSlug("main");
        format.setName("Main");
        format.setSortOrder(0);
        format.setActive(true);
        format.setCreatedAt(NOW);
        format.setUpdatedAt(NOW);
        return entityManager.persist(format);
    }

    private Episode persistEpisode(Tenant tenant, PodcastSeries series, String slug, EpisodeStatus status, Format format) {
        Episode episode = new Episode();
        episode.setTenant(tenant);
        episode.setSeries(series);
        episode.setSlug(slug);
        episode.setTitle(slug);
        episode.setStatus(status);
        if (format != null) {
            episode.getFormats().add(format);
        }
        episode.setCreatedAt(NOW);
        episode.setUpdatedAt(NOW);
        return episodeRepository.save(episode);
    }
}
