package de.pnnit.directwerk.modules.podcast.service;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.podcast.entity.Format;
import de.pnnit.directwerk.modules.podcast.job.RssFeedRefreshJobProducer;
import de.pnnit.directwerk.modules.podcast.repository.EpisodeRepository;
import de.pnnit.directwerk.modules.podcast.repository.FormatRepository;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class FormatServiceTest {

    @Mock
    private FormatRepository formatRepository;
    @Mock
    private EpisodeRepository episodeRepository;
    @Mock
    private TenantRepository tenantRepository;
    @Mock
    private PodcastCoverAssetResolver podcastCoverAssetResolver;
    @Mock
    private RssFeedRefreshJobProducer rssFeedRefreshScheduler;

    private FormatService newService() {
        return new FormatService(
                formatRepository,
                episodeRepository,
                tenantRepository,
                podcastCoverAssetResolver,
                rssFeedRefreshScheduler
        );
    }

    @Test
    void updateFormatSortOrderChangeRequestsRssRefresh() {
        FormatService service = newService();
        Format existing = new Format();
        existing.setId(5L);
        existing.setSortOrder(0);
        when(formatRepository.findByIdAndTenantId(5L, 10L)).thenReturn(Optional.of(existing));
        when(formatRepository.save(any(Format.class))).thenAnswer(invocation -> invocation.getArgument(0));

        service.updateFormat(10L, 5L, null, null, null, null, 2, null, null);

        verify(rssFeedRefreshScheduler).requestRefreshAfterCommit(10L);
    }

    @Test
    void updateFormatUnchangedSortOrderDoesNotRequestRssRefresh() {
        FormatService service = newService();
        Format existing = new Format();
        existing.setId(5L);
        existing.setSortOrder(1);
        when(formatRepository.findByIdAndTenantId(5L, 10L)).thenReturn(Optional.of(existing));
        when(formatRepository.save(any(Format.class))).thenAnswer(invocation -> invocation.getArgument(0));

        service.updateFormat(10L, 5L, null, null, null, null, 1, null, null);

        verify(rssFeedRefreshScheduler, never()).requestRefreshAfterCommit(10L);
    }
}
