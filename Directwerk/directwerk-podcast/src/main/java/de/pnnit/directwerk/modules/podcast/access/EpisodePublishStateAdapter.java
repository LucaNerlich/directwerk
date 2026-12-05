package de.pnnit.directwerk.modules.podcast.access;

import de.pnnit.directwerk.modules.content.EpisodePublishStateApi;
import de.pnnit.directwerk.modules.podcast.entity.EpisodeStatus;
import de.pnnit.directwerk.modules.podcast.entity.SeriesStatus;
import de.pnnit.directwerk.modules.podcast.repository.EpisodeRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Implements the shared published-episode port for the podcast module. */
@Component
@RequiredArgsConstructor
public class EpisodePublishStateAdapter implements EpisodePublishStateApi {

    private final EpisodeRepository episodeRepository;

    @Override
    @Transactional
    public void clearEmailNotificationClaim(Long tenantId, Long episodeId) {
        episodeRepository.clearEmailNotification(tenantId, episodeId);
    }

    @Override
    @Transactional(readOnly = true)
    public boolean isPublished(Long tenantId, Long episodeId) {
        return episodeRepository.findByIdAndTenantId(episodeId, tenantId)
                .map(episode -> episode.getStatus() == EpisodeStatus.PUBLISHED
                        && episode.getSeries() != null
                        && episode.getSeries().getStatus() == SeriesStatus.PUBLISHED)
                .orElse(false);
    }
}
