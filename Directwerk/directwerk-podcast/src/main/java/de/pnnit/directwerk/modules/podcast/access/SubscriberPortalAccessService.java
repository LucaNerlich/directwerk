package de.pnnit.directwerk.modules.podcast.access;

import de.pnnit.directwerk.modules.content.api.EntitlementApi;
import de.pnnit.directwerk.modules.core.service.ModuleGateService;
import de.pnnit.directwerk.modules.digital.BonusContentModule;
import de.pnnit.directwerk.modules.digital.api.AssetAccessApi;
import de.pnnit.directwerk.modules.digital.api.MediaAssetQueryApi;
import de.pnnit.directwerk.modules.digital.entity.AssetStatus;
import de.pnnit.directwerk.modules.digital.entity.DigitalPublication;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.modules.digital.service.DigitalPublicationService;
import de.pnnit.directwerk.modules.podcast.PodcastModule;
import de.pnnit.directwerk.modules.podcast.access.PublishedPlayableEpisodeGuard.PlaybackSurface;
import de.pnnit.directwerk.modules.podcast.entity.Episode;
import de.pnnit.directwerk.modules.podcast.service.SubscriberEpisodeService;
import de.pnnit.directwerk.modules.subscription.SubscriptionModule;
import de.pnnit.directwerk.multitenancy.TenantContext;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import de.pnnit.directwerk.security.RoleConstants;
import java.net.URL;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * JWT subscriber portal access: Episode streams, library listing, MediaAsset downloads.
 * Complements {@link SubscriberFeedAccess} (tokenized RSS/enclosure paths).
 */
@Service
@RequiredArgsConstructor
public class SubscriberPortalAccessService {

    private static final int MAX_DOWNLOADS = 50;

    private final SubscriberEpisodeService subscriberEpisodeService;
    private final AssetAccessApi assetAccessApi;
    private final MediaAssetQueryApi mediaAssetQueryApi;
    private final ModuleGateService moduleGateService;
    private final EntitlementApi entitlementApi;
    private final SubscriberPlaybackService subscriberPlaybackService;
    private final PublishedPlayableEpisodeGuard publishedPlayableEpisodeGuard;
    private final DigitalPublicationService digitalPublicationService;

    public record EpisodeStream(Episode episode, URL url) {
    }

    public record AssetDownload(MediaAsset asset, URL url, String title) {
        public AssetDownload(MediaAsset asset, URL url) {
            this(asset, url, null);
        }
    }

    @Transactional(readOnly = true)
    public EpisodeStream resolveStream(DirectwerkUserPrincipal user, String episodeSlug) {
        Long tenantId = TenantContext.requireTenantId();
        moduleGateService.requireModule(PodcastModule.KEY);

        Episode episode = publishedPlayableEpisodeGuard.requirePlayable(
                tenantId,
                episodeSlug,
                PlaybackSurface.PORTAL_STREAM
        );
        return new EpisodeStream(
                episode,
                subscriberPlaybackService.resolvePortalPlayback(episode.getAudioAsset(), episode, user)
        );
    }

    /**
     * First page of the download library; see {@link #listDownloads(DirectwerkUserPrincipal, int, int)}.
     *
     * @param user the signed-in subscriber
     * @return up to {@value #MAX_DOWNLOADS} downloads
     */
    @Transactional(readOnly = true)
    public List<AssetDownload> listDownloads(DirectwerkUserPrincipal user) {
        return listDownloads(user, 0, MAX_DOWNLOADS);
    }

    /**
     * Published bonus publications (per-publication FREE/LEVEL policy) plus PACKAGE-entitled
     * standalone assets, unified through the fail-closed gate in
     * {@link AssetAccessApi#resolveDownloadUrls}: the publication policy and the asset gate
     * are the SAME evaluation, so a policy grant always produces a URL and a policy denial
     * never does. Pages the candidates before resolving URLs so the tail of a large entitled
     * library is reachable instead of being silently dropped.
     *
     * @param user   the signed-in subscriber
     * @param offset zero-based offset
     * @param limit  page size, capped at {@value #MAX_DOWNLOADS}
     * @return the page of downloads and whether more candidates follow it (#1368)
     */
    @Transactional(readOnly = true)
    public DownloadPage listDownloadPage(DirectwerkUserPrincipal user, int offset, int limit) {
        int pageSize = Math.max(1, Math.min(limit, MAX_DOWNLOADS));
        int pageOffset = Math.max(0, offset);
        moduleGateService.requireModule(BonusContentModule.KEY);
        moduleGateService.requireModule(SubscriptionModule.MODULE_KEY);

        Long tenantId = user.tenantId();
        Map<Long, String> titlesByAssetId = new LinkedHashMap<>();
        List<MediaAsset> candidates = new ArrayList<>();

        for (DigitalPublication publication : digitalPublicationService.listPublished(tenantId)) {
            MediaAsset asset = publication.getAsset();
            if (asset == null || asset.getStatus() != AssetStatus.READY) {
                continue;
            }
            if (!titlesByAssetId.containsKey(asset.getId())) {
                titlesByAssetId.put(asset.getId(), publication.getTitle());
                candidates.add(asset);
            }
        }

        List<Long> entitledIds = entitlementApi.listEntitledDigitalAssetIds(tenantId, user.userId());
        for (Long assetId : entitledIds) {
            if (titlesByAssetId.containsKey(assetId)) {
                continue;
            }
            mediaAssetQueryApi.findById(assetId)
                    .filter(asset -> asset.getStatus() == AssetStatus.READY)
                    .ifPresent(asset -> {
                        titlesByAssetId.put(asset.getId(), null);
                        candidates.add(asset);
                    });
        }

        // Judged on the candidates, not the resolved page: the entitlement gate can drop rows
        // from a page, so a short page is not an end marker.
        boolean hasMore = candidates.size() > (long) pageOffset + pageSize;
        List<MediaAsset> page = candidates.stream()
                .skip(pageOffset)
                .limit(pageSize)
                .toList();
        List<AssetDownload> downloads = assetAccessApi.resolveDownloadUrls(page, user).stream()
                .map(resolved -> new AssetDownload(
                        resolved.asset(),
                        resolved.url(),
                        titlesByAssetId.get(resolved.asset().getId())
                ))
                .toList();
        return new DownloadPage(downloads, hasMore);
    }

    /** One page of the download library plus whether more candidates exist after it. */
    public record DownloadPage(List<AssetDownload> downloads, boolean hasMore) {
    }

    /** Page-only view of {@link #listDownloadPage} for callers that do not need the flag. */
    @Transactional(readOnly = true)
    public List<AssetDownload> listDownloads(DirectwerkUserPrincipal user, int offset, int limit) {
        return listDownloadPage(user, offset, limit).downloads();
    }

    @Transactional(readOnly = true)
    public List<EpisodeStream> listMyEpisodes(DirectwerkUserPrincipal user) {
        Long tenantId = TenantContext.requireTenantId();
        moduleGateService.requireModule(PodcastModule.KEY);

        List<Episode> episodes = RoleConstants.isEditorOrTenantAdmin(user)
                ? subscriberEpisodeService.listPublishedEpisodes(tenantId)
                : subscriberEpisodeService.listEntitledEpisodes(tenantId, user.userId());
        return episodes.stream()
                .map(episode -> new EpisodeStream(
                        episode,
                        playableUrlIfReady(episode.getAudioAsset(), episode, user)))
                .toList();
    }

    private URL playableUrlIfReady(MediaAsset audioAsset, Episode episode, DirectwerkUserPrincipal user) {
        if (!publishedPlayableEpisodeGuard.hasReadyAudio(audioAsset)) {
            return null;
        }
        return subscriberPlaybackService.resolvePortalPlayback(audioAsset, episode, user);
    }
}
