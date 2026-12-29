package de.pnnit.directwerk.controller.platform;

import de.pnnit.directwerk.modules.podcast.service.EpisodeService;
import de.pnnit.directwerk.modules.subscription.service.SubscriberDirectoryQueryService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class PlatformTenantStatsService {

    private final EpisodeService episodeService;
    private final SubscriberDirectoryQueryService subscriberDirectoryQueryService;

    public TenantStatsView statsFor(Long tenantId) {
        long episodeCount = episodeService.countEpisodes(tenantId);
        // Issue #311: count the population instead of materializing the whole directory.
        long subscriberCount = subscriberDirectoryQueryService.countSubscribers(tenantId);
        return new TenantStatsView(episodeCount, subscriberCount);
    }

    public record TenantStatsView(long episodeCount, long subscriberCount) {
    }
}
