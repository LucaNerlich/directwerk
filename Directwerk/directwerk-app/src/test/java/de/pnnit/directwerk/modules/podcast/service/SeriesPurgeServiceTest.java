package de.pnnit.directwerk.modules.podcast.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.core.entity.Role;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.service.MembershipPermissionService;
import de.pnnit.directwerk.modules.digital.api.MediaAssetLifecycleApi;
import de.pnnit.directwerk.modules.digital.entity.AssetStatus;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.modules.digital.repository.MediaAssetRepository;
import de.pnnit.directwerk.modules.podcast.entity.Episode;
import de.pnnit.directwerk.modules.podcast.entity.PodcastSeries;
import de.pnnit.directwerk.modules.podcast.entity.SeriesStatus;
import de.pnnit.directwerk.modules.podcast.exception.SeriesPurgeConfirmException;
import de.pnnit.directwerk.modules.podcast.job.RssFeedRefreshJobProducer;
import de.pnnit.directwerk.modules.podcast.repository.EpisodeRepository;
import de.pnnit.directwerk.modules.podcast.repository.PodcastSeriesRepository;
import de.pnnit.directwerk.modules.subscription.entity.ProductAccessRule;
import de.pnnit.directwerk.modules.subscription.entity.ProductAccessScopeType;
import de.pnnit.directwerk.modules.subscription.repository.ProductAccessRuleRepository;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import jakarta.persistence.EntityManager;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

@ExtendWith(MockitoExtension.class)
class SeriesPurgeServiceTest {

    private static final Long TENANT_ID = 10L;
    private static final Long SERIES_ID = 4L;

    @Mock
    private SeriesService seriesService;
    @Mock
    private EpisodeService episodeService;
    @Mock
    private EpisodeRepository episodeRepository;
    @Mock
    private PodcastSeriesRepository podcastSeriesRepository;
    @Mock
    private MediaAssetRepository mediaAssetRepository;
    @Mock
    private MediaAssetLifecycleApi mediaAssetLifecycleApi;
    @Mock
    private ProductAccessRuleRepository productAccessRuleRepository;
    @Mock
    private MembershipPermissionService permissionService;
    @Mock
    private RssFeedRefreshJobProducer rssFeedRefreshScheduler;
    @Mock
    private EntityManager entityManager;

    @AfterEach
    void clearSecurity() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void previewKeepsSharedCoverAndCountsOwnedAudio() {
        PodcastSeries series = series();
        MediaAsset cover = asset(20L, "cover.jpg");
        MediaAsset audio = asset(21L, "episode.mp3");
        series.setCoverAsset(cover);
        Episode episode = episode(7L, audio);
        when(seriesService.requireSeries(TENANT_ID, SERIES_ID)).thenReturn(series);
        when(episodeRepository.findByTenantIdAndSeriesId(TENANT_ID, SERIES_ID)).thenReturn(List.of(episode));
        when(mediaAssetRepository.findIdsByEpisodeIdIn(any())).thenReturn(List.of());
        when(mediaAssetRepository.findAllWithTenantByIdIn(any())).thenReturn(List.of(cover, audio));
        when(mediaAssetRepository.findAttachedReferencesByAssetIds(any())).thenReturn(List.of(
                new Object[] {20L, "SERIES_COVER", 4L},
                new Object[] {20L, "ARTICLE_HERO", 9L},
                new Object[] {21L, "EPISODE_AUDIO", 7L}
        ));
        when(mediaAssetRepository.findWorkingDraftReferencedIdsOutsideSeries(any(), any(), any()))
                .thenReturn(List.of());
        when(productAccessRuleRepository.findByTenantIdAndScopeTypeAndScopeId(
                TENANT_ID, ProductAccessScopeType.PODCAST_SERIES, SERIES_ID)).thenReturn(List.of(new ProductAccessRule()));

        SeriesPurgeService.SeriesPurgePreview preview = service().preview(TENANT_ID, SERIES_ID);

        assertThat(preview.episodeCount()).isEqualTo(1);
        assertThat(preview.accessRuleCount()).isEqualTo(1);
        assertThat(preview.assetsToDelete()).extracting(SeriesPurgeService.PurgedAsset::id).containsExactly(21L);
        assertThat(preview.assetsRetained()).extracting(SeriesPurgeService.PurgedAsset::id).containsExactly(20L);
    }

    @Test
    void previewRetainsAssetNamedByAnotherSeriesDraft() {
        PodcastSeries series = series();
        MediaAsset audio = asset(21L, "episode.mp3");
        Episode episode = episode(7L, audio);
        when(seriesService.requireSeries(TENANT_ID, SERIES_ID)).thenReturn(series);
        when(episodeRepository.findByTenantIdAndSeriesId(TENANT_ID, SERIES_ID)).thenReturn(List.of(episode));
        when(mediaAssetRepository.findIdsByEpisodeIdIn(any())).thenReturn(List.of());
        when(mediaAssetRepository.findAllWithTenantByIdIn(any())).thenReturn(List.of(audio));
        when(mediaAssetRepository.findAttachedReferencesByAssetIds(any())).thenReturn(List.<Object[]>of(
                new Object[] {21L, "EPISODE_AUDIO", 7L}
        ));
        when(mediaAssetRepository.findWorkingDraftReferencedIdsOutsideSeries(any(), any(), any()))
                .thenReturn(List.of(21L));
        when(productAccessRuleRepository.findByTenantIdAndScopeTypeAndScopeId(
                TENANT_ID, ProductAccessScopeType.PODCAST_SERIES, SERIES_ID)).thenReturn(List.of());

        SeriesPurgeService.SeriesPurgePreview preview = service().preview(TENANT_ID, SERIES_ID);

        assertThat(preview.assetsToDelete()).isEmpty();
        assertThat(preview.assetsRetained()).extracting(SeriesPurgeService.PurgedAsset::id).containsExactly(21L);
    }

    @Test
    void purgeRejectsMismatchedSlugBeforeDeleting() {
        PodcastSeries series = series();
        when(seriesService.requireSeries(TENANT_ID, SERIES_ID)).thenReturn(series);

        assertThatThrownBy(() -> service().purge(TENANT_ID, SERIES_ID, "other"))
                .isInstanceOf(SeriesPurgeConfirmException.class);
        verify(episodeService, never()).bulkDelete(any(), any());
        verify(podcastSeriesRepository, never()).delete(any());
    }

    @Test
    void validatePurgeRejectsMismatchedSlug() {
        PodcastSeries series = series();
        when(seriesService.requireSeries(TENANT_ID, SERIES_ID)).thenReturn(series);

        assertThatThrownBy(() -> service().validatePurge(TENANT_ID, SERIES_ID, "other"))
                .isInstanceOf(SeriesPurgeConfirmException.class);
    }

    @Test
    void validatePurgeAcceptsMatchingSlugWithoutDeleting() {
        PodcastSeries series = series();
        when(seriesService.requireSeries(TENANT_ID, SERIES_ID)).thenReturn(series);

        service().validatePurge(TENANT_ID, SERIES_ID, " show ");

        verify(episodeService, never()).bulkDelete(any(), any());
        verify(podcastSeriesRepository, never()).delete(any());
    }

    @Test
    void purgeDeletesSeriesEpisodesAndUnreferencedAudio() {
        authenticate();
        PodcastSeries series = series();
        MediaAsset audio = asset(21L, "episode.mp3");
        Episode episode = episode(7L, audio);
        when(seriesService.requireSeries(TENANT_ID, SERIES_ID)).thenReturn(series);
        when(episodeRepository.findByTenantIdAndSeriesId(TENANT_ID, SERIES_ID)).thenReturn(List.of(episode));
        when(mediaAssetRepository.findIdsByEpisodeIdIn(any())).thenReturn(List.of());
        when(mediaAssetRepository.findAllWithTenantByIdIn(any())).thenReturn(List.of(audio));
        when(mediaAssetRepository.findAttachedReferencesByAssetIds(any())).thenReturn(List.<Object[]>of(
                new Object[] {21L, "EPISODE_AUDIO", 7L}
        ));
        when(mediaAssetRepository.findWorkingDraftReferencedIdsOutsideSeries(any(), any(), any()))
                .thenReturn(List.of());
        when(mediaAssetRepository.findById(21L)).thenReturn(Optional.of(audio));
        when(mediaAssetRepository.hasAttachedReferences(21L)).thenReturn(false);
        when(productAccessRuleRepository.findByTenantIdAndScopeTypeAndScopeId(
                TENANT_ID, ProductAccessScopeType.PODCAST_SERIES, SERIES_ID)).thenReturn(List.of());
        when(episodeService.bulkDelete(TENANT_ID, List.of(7L))).thenReturn(List.of(7L));

        SeriesPurgeService.SeriesPurgeResult result = service().purge(TENANT_ID, SERIES_ID, "show");

        verify(episodeService).bulkDelete(TENANT_ID, List.of(7L));
        verify(podcastSeriesRepository).delete(series);
        verify(entityManager).clear();
        verify(mediaAssetLifecycleApi).delete(any(MediaAssetLifecycleApi.DeleteCommand.class));
        verify(rssFeedRefreshScheduler).requestRefreshAfterCommit(TENANT_ID);
        assertThat(result.deletedEpisodeCount()).isEqualTo(1);
        assertThat(result.deletedAssetIds()).containsExactly(21L);
        assertThat(result.retainedAssetIds()).isEmpty();
    }

    private SeriesPurgeService service() {
        return new SeriesPurgeService(
                seriesService,
                episodeService,
                episodeRepository,
                podcastSeriesRepository,
                mediaAssetRepository,
                mediaAssetLifecycleApi,
                productAccessRuleRepository,
                permissionService,
                rssFeedRefreshScheduler,
                entityManager
        );
    }

    private static PodcastSeries series() {
        Tenant tenant = new Tenant();
        tenant.setId(TENANT_ID);
        PodcastSeries series = new PodcastSeries();
        series.setId(SERIES_ID);
        series.setTenant(tenant);
        series.setSlug("show");
        series.setTitle("Show");
        series.setStatus(SeriesStatus.PUBLISHED);
        series.setCreatedBy(5L);
        return series;
    }

    private static Episode episode(Long id, MediaAsset audio) {
        Episode episode = new Episode();
        episode.setId(id);
        episode.setAudioAsset(audio);
        episode.setCreatedBy(5L);
        return episode;
    }

    private static MediaAsset asset(Long id, String filename) {
        Tenant tenant = new Tenant();
        tenant.setId(TENANT_ID);
        MediaAsset asset = new MediaAsset();
        asset.setId(id);
        asset.setTenant(tenant);
        asset.setOriginalFilename(filename);
        asset.setStatus(AssetStatus.READY);
        return asset;
    }

    private static void authenticate() {
        List<SimpleGrantedAuthority> authorities = Arrays.stream(new Role[] {Role.TENANT_ADMIN})
                .map(role -> new SimpleGrantedAuthority("ROLE_" + role.name()))
                .toList();
        DirectwerkUserPrincipal principal = new DirectwerkUserPrincipal(
                5L, "user@example.com", "hash", TENANT_ID, authorities);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, authorities));
    }
}
