package de.pnnit.directwerk.modules.podcast.access;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.podcast.entity.EpisodeStatus;
import de.pnnit.directwerk.modules.podcast.entity.SeriesStatus;
import de.pnnit.directwerk.modules.podcast.repository.EpisodeRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class EpisodePublishStateAdapterTest {

    @Mock
    private EpisodeRepository episodeRepository;

    @Test
    void checksPublishedStateWithScalarExistsQuery() {
        when(episodeRepository.existsByIdAndTenantIdAndStatusAndSeriesStatus(
                3L, 10L, EpisodeStatus.PUBLISHED, SeriesStatus.PUBLISHED)).thenReturn(true);
        EpisodePublishStateAdapter adapter = new EpisodePublishStateAdapter(episodeRepository);

        assertThat(adapter.isPublished(10L, 3L)).isTrue();
        verify(episodeRepository, never()).findByIdAndTenantId(3L, 10L);
    }
}
