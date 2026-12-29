package de.pnnit.directwerk.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.api.dto.EpisodeView;
import de.pnnit.directwerk.modules.content.LifecycleAction;
import de.pnnit.directwerk.modules.digital.service.EpisodeMediaService;
import de.pnnit.directwerk.modules.digital.entity.AccessPolicy;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.modules.digital.service.CategoryService;
import de.pnnit.directwerk.modules.podcast.entity.Episode;
import de.pnnit.directwerk.modules.podcast.entity.EpisodeStatus;
import de.pnnit.directwerk.modules.podcast.entity.Format;
import de.pnnit.directwerk.modules.podcast.entity.PodcastSeries;
import de.pnnit.directwerk.modules.podcast.repository.FormatRepository;
import de.pnnit.directwerk.modules.podcast.service.EpisodeCoverResolver;
import java.net.URI;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Studio cover images follow the RSS artwork rule (episode → format → series)
 * with the public-only URL policy: private covers stay null.
 */
@ExtendWith(MockitoExtension.class)
@org.mockito.junit.jupiter.MockitoSettings(strictness = org.mockito.quality.Strictness.LENIENT)
class PublicEpisodeViewMapperTest {

    @Mock
    private EpisodeMediaService episodeMediaApi;

    @Mock
    private CategoryService categoryService;

    @Mock
    private FormatRepository formatRepository;

    @Spy
    private EpisodeCoverResolver episodeCoverResolver = new EpisodeCoverResolver();

    @InjectMocks
    private PublicEpisodeViewMapper mapper;

    @Test
    void publicViewExposesPublicCoverUrl() throws Exception {
        MediaAsset cover = coverAsset(12L);
        Episode episode = episode(cover, Set.of());
        when(episode.getAccessPolicy()).thenReturn(AccessPolicy.FREE);
        when(episodeMediaApi.publicCdnUrlLoaded(cover))
                .thenReturn(Optional.of(URI.create("https://cdn.test/covers/ep.jpg").toURL()));

        assertThat(mapper.toPublicView(episode).coverImageUrl())
                .isEqualTo("https://cdn.test/covers/ep.jpg");
    }

    @Test
    void portalViewExposesPublicCoverUrl() throws Exception {
        MediaAsset cover = coverAsset(12L);
        Episode episode = episode(cover, Set.of());
        when(episodeMediaApi.publicCdnUrlLoaded(cover))
                .thenReturn(Optional.of(URI.create("https://cdn.test/covers/ep.jpg").toURL()));

        assertThat(mapper.toPortalView(episode, null).coverImageUrl())
                .isEqualTo("https://cdn.test/covers/ep.jpg");
    }

    @Test
    void studioViewExposesPublicEpisodeCoverUrl() throws Exception {
        MediaAsset cover = coverAsset(12L);
        Episode episode = episode(cover, Set.of());
        when(episodeMediaApi.publicCdnUrlLoaded(cover))
                .thenReturn(Optional.of(URI.create("https://cdn.test/covers/ep.jpg").toURL()));

        EpisodeView view = mapper.toStudioView(episode);

        assertThat(view.coverAssetId()).isEqualTo(12L);
        assertThat(view.coverImageUrl()).isEqualTo("https://cdn.test/covers/ep.jpg");
    }

    @Test
    void studioViewFallsBackToFormatCover() throws Exception {
        MediaAsset formatCover = coverAsset(21L);
        Format format = org.mockito.Mockito.mock(Format.class);
        when(format.getCoverAsset()).thenReturn(formatCover);
        when(format.getSortOrder()).thenReturn(0);
        when(format.getId()).thenReturn(7L);
        Episode episode = episode(null, Set.of(format));
        when(episodeMediaApi.publicCdnUrlLoaded(formatCover))
                .thenReturn(Optional.of(URI.create("https://cdn.test/covers/format.jpg").toURL()));

        EpisodeView view = mapper.toStudioView(episode);

        assertThat(view.coverAssetId()).isNull();
        assertThat(view.coverImageUrl()).isEqualTo("https://cdn.test/covers/format.jpg");
    }

    @Test
    void studioViewKeepsPrivateCoversNull() {
        MediaAsset cover = coverAsset(12L);
        Episode episode = episode(cover, Set.of());
        when(episodeMediaApi.publicCdnUrlLoaded(cover)).thenReturn(Optional.empty());

        EpisodeView view = mapper.toStudioView(episode);

        assertThat(view.coverAssetId()).isEqualTo(12L);
        assertThat(view.coverImageUrl()).isNull();
    }

    @Test
    void coverUrlsComeFromTheAssetLoadedByTheQueryGraph() throws Exception {
        MediaAsset cover = coverAsset(12L);
        Episode episode = episode(cover, Set.of());
        when(episodeMediaApi.publicCdnUrlLoaded(cover))
                .thenReturn(Optional.of(URI.create("https://cdn.test/covers/ep.jpg").toURL()));

        mapper.toStudioView(episode);

        verify(episodeMediaApi).publicCdnUrlLoaded(cover);
        verify(episodeMediaApi, never()).publicCdnUrl(any());
    }

    @Test
    void studioViewHasNullCoverWithoutAnyArtwork() {
        Episode episode = episode(null, Set.of());

        EpisodeView view = mapper.toStudioView(episode);

        assertThat(view.coverImageUrl()).isNull();
    }

    private static MediaAsset coverAsset(Long id) {
        MediaAsset asset = org.mockito.Mockito.mock(MediaAsset.class);
        when(asset.getId()).thenReturn(id);
        return asset;
    }

    @Test
    void studioViewExposesStateValidActions() {
        EpisodeView view = mapper.toStudioView(episode(null, Set.of()));

        assertThat(view.availableActions())
                .containsExactly(
                        LifecycleAction.EDIT,
                        LifecycleAction.PUBLISH,
                        LifecycleAction.SCHEDULE,
                        LifecycleAction.DELETE);
    }

    private static Episode episode(MediaAsset cover, Set<Format> formats) {
        PodcastSeries series = org.mockito.Mockito.mock(PodcastSeries.class);
        when(series.getId()).thenReturn(7L);
        when(series.getSlug()).thenReturn("main-show");
        when(series.getCoverAsset()).thenReturn(null);
        Episode episode = org.mockito.Mockito.mock(Episode.class);
        when(episode.getId()).thenReturn(5L);
        when(episode.getSeries()).thenReturn(series);
        when(episode.getEpisodeNumber()).thenReturn(1);
        when(episode.getSlug()).thenReturn("folge-1");
        when(episode.getTitle()).thenReturn("Folge 1");
        when(episode.getDescription()).thenReturn(null);
        when(episode.getAudioAsset()).thenReturn(null);
        when(episode.getCoverAsset()).thenReturn(cover);
        when(episode.getDurationSeconds()).thenReturn(null);
        when(episode.getAccessPolicy()).thenReturn(AccessPolicy.FREE);
        when(episode.getRequiredLevelSortOrder()).thenReturn(null);
        when(episode.getStatus()).thenReturn(EpisodeStatus.DRAFT);
        when(episode.isEnclosureEnabled()).thenReturn(true);
        when(episode.getPublishedAt()).thenReturn(null);
        when(episode.getScheduledAt()).thenReturn(null);
        when(episode.getFormats()).thenReturn(formats);
        when(episode.getCategories()).thenReturn(Set.of());
        when(episode.getWorkingDraft()).thenReturn(null);
        return episode;
    }
}
