package de.pnnit.directwerk.modules.podcast.service;

import de.pnnit.directwerk.modules.content.WorkingDraftMaps;
import de.pnnit.directwerk.modules.core.FeatureModuleKeys;
import de.pnnit.directwerk.modules.core.RequiresModule;
import de.pnnit.directwerk.modules.core.authorization.ContentOperation;
import de.pnnit.directwerk.modules.core.service.MembershipPermissionService;
import de.pnnit.directwerk.modules.digital.api.MediaAssetLifecycleApi;
import de.pnnit.directwerk.modules.digital.entity.AssetStatus;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.modules.digital.repository.MediaAssetRepository;
import de.pnnit.directwerk.modules.podcast.entity.Episode;
import de.pnnit.directwerk.modules.podcast.entity.PodcastSeries;
import de.pnnit.directwerk.modules.podcast.exception.SeriesNotFoundException;
import de.pnnit.directwerk.modules.podcast.exception.SeriesPurgeConfirmException;
import de.pnnit.directwerk.modules.podcast.job.RssFeedRefreshJobProducer;
import de.pnnit.directwerk.modules.podcast.repository.EpisodeRepository;
import de.pnnit.directwerk.modules.podcast.repository.PodcastSeriesRepository;
import de.pnnit.directwerk.modules.subscription.entity.ProductAccessRule;
import de.pnnit.directwerk.modules.subscription.entity.ProductAccessScopeType;
import de.pnnit.directwerk.modules.subscription.repository.ProductAccessRuleRepository;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import de.pnnit.directwerk.security.SecurityUtils;
import jakarta.persistence.EntityManager;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Hard-deletes one series and the content that belongs only to it.
 * Shared media stays; unreferenced assets go through the existing S3 delete lifecycle.
 */
@Service
@RequiredArgsConstructor
public class SeriesPurgeService {

    private final SeriesService seriesService;
    private final EpisodeService episodeService;
    private final EpisodeRepository episodeRepository;
    private final PodcastSeriesRepository podcastSeriesRepository;
    private final MediaAssetRepository mediaAssetRepository;
    private final MediaAssetLifecycleApi mediaAssetLifecycleApi;
    private final ProductAccessRuleRepository productAccessRuleRepository;
    private final MembershipPermissionService permissionService;
    private final RssFeedRefreshJobProducer rssFeedRefreshScheduler;
    private final EntityManager entityManager;

    @Transactional(readOnly = true)
    @RequiresModule(FeatureModuleKeys.PODCAST)
    public SeriesPurgePreview preview(Long tenantId, Long seriesId) {
        PodcastSeries series = requireOwnedSeries(tenantId, seriesId);
        permissionService.requireSeriesAccess(ContentOperation.DELETE, series.getCreatedBy());
        return buildPreview(tenantId, series);
    }

    /**
     * Validates the destructive purge on the request path without deleting anything; the
     * queued job performs the deletion in the background.
     */
    @Transactional(readOnly = true)
    @RequiresModule(FeatureModuleKeys.PODCAST)
    public void validatePurge(Long tenantId, Long seriesId, String confirmSlug) {
        PodcastSeries series = requireOwnedSeries(tenantId, seriesId);
        permissionService.requireSeriesAccess(ContentOperation.DELETE, series.getCreatedBy());
        requireConfirmSlug(series, confirmSlug);
    }

    @Transactional
    @RequiresModule(FeatureModuleKeys.PODCAST)
    public SeriesPurgeResult purge(Long tenantId, Long seriesId, String confirmSlug) {
        PodcastSeries series = requireOwnedSeries(tenantId, seriesId);
        permissionService.requireSeriesAccess(ContentOperation.DELETE, series.getCreatedBy());
        requireConfirmSlug(series, confirmSlug);

        List<Episode> episodes = episodeRepository.findByTenantIdAndSeriesId(tenantId, seriesId);
        for (Episode episode : episodes) {
            permissionService.requireEpisodeAccess(ContentOperation.DELETE, episode.getCreatedBy());
        }

        SeriesPurgePreview preview = buildPreview(tenantId, series);
        List<Long> episodeIds = episodes.stream().map(Episode::getId).toList();
        if (!episodeIds.isEmpty()) {
            episodeService.bulkDelete(tenantId, episodeIds);
        }

        List<ProductAccessRule> rules = productAccessRuleRepository
                .findByTenantIdAndScopeTypeAndScopeId(tenantId, ProductAccessScopeType.PODCAST_SERIES, seriesId);
        productAccessRuleRepository.deleteAll(rules);

        podcastSeriesRepository.delete(series);
        podcastSeriesRepository.flush();
        // The episode-delete trigger nulls media_assets.episode_id in the database, but assets
        // loaded into this persistence context still hold the deleted episode id; a later
        // status update would write it back and violate fk_media_assets_tenant_episode.
        entityManager.clear();

        DirectwerkUserPrincipal principal = SecurityUtils.requirePrincipal();
        List<Long> deletedAssetIds = new ArrayList<>();
        List<Long> retainedAssetIds = new ArrayList<>();
        for (Long assetId : preview.candidateAssetIds()) {
            MediaAsset asset = mediaAssetRepository.findById(assetId).orElse(null);
            if (asset == null
                    || asset.getTenant() == null
                    || !tenantId.equals(asset.getTenant().getId())
                    || asset.getStatus() == AssetStatus.ARCHIVED
                    || asset.getStatus() == AssetStatus.PENDING_DELETE
                    || mediaAssetRepository.hasAttachedReferences(assetId)
                    || mediaAssetRepository.hasWorkingDraftReference(tenantId, assetId)) {
                retainedAssetIds.add(assetId);
                continue;
            }
            mediaAssetLifecycleApi.delete(new MediaAssetLifecycleApi.DeleteCommand(assetId, principal, false));
            deletedAssetIds.add(assetId);
        }

        rssFeedRefreshScheduler.requestRefreshAfterCommit(tenantId);
        return new SeriesPurgeResult(
                seriesId,
                episodeIds.size(),
                rules.size(),
                List.copyOf(deletedAssetIds),
                List.copyOf(retainedAssetIds)
        );
    }

    private static void requireConfirmSlug(PodcastSeries series, String confirmSlug) {
        if (confirmSlug == null || !series.getSlug().equals(confirmSlug.trim())) {
            throw new SeriesPurgeConfirmException();
        }
    }

    private SeriesPurgePreview buildPreview(Long tenantId, PodcastSeries series) {
        List<Episode> episodes = episodeRepository.findByTenantIdAndSeriesId(tenantId, series.getId());
        Set<Long> episodeIds = new LinkedHashSet<>();
        Set<Long> candidates = new LinkedHashSet<>();
        addAssetId(candidates, series.getCoverAsset());
        for (Episode episode : episodes) {
            episodeIds.add(episode.getId());
            addAssetId(candidates, episode.getAudioAsset());
            addAssetId(candidates, episode.getCoverAsset());
            addDraftAssetIds(candidates, episode.getWorkingDraft());
        }
        if (!episodeIds.isEmpty()) {
            candidates.addAll(mediaAssetRepository.findIdsByEpisodeIdIn(episodeIds));
        }

        List<Long> candidateIds = List.copyOf(candidates);
        Map<Long, MediaAsset> assetsById = new HashMap<>();
        Map<Long, List<Object[]>> referencesByAsset = new HashMap<>();
        Set<Long> draftReferencedAssetIds = new HashSet<>();
        if (!candidateIds.isEmpty()) {
            for (MediaAsset asset : mediaAssetRepository.findAllWithTenantByIdIn(candidateIds)) {
                assetsById.put(asset.getId(), asset);
            }
            for (Object[] row : mediaAssetRepository.findAttachedReferencesByAssetIds(candidateIds)) {
                if (row == null || row.length < 3 || row[0] == null) {
                    continue;
                }
                referencesByAsset.computeIfAbsent(((Number) row[0]).longValue(), id -> new ArrayList<>())
                        .add(new Object[] {row[1], row[2]});
            }
            draftReferencedAssetIds.addAll(
                    mediaAssetRepository.findWorkingDraftReferencedIdsOutsideSeries(
                            tenantId, series.getId(), candidateIds));
        }

        List<PurgedAsset> toDelete = new ArrayList<>();
        List<PurgedAsset> retained = new ArrayList<>();
        for (Long assetId : candidateIds) {
            MediaAsset asset = assetsById.get(assetId);
            if (asset == null || asset.getTenant() == null || !tenantId.equals(asset.getTenant().getId())) {
                continue;
            }
            PurgedAsset view = new PurgedAsset(asset.getId(), asset.getOriginalFilename());
            if (asset.getStatus() == AssetStatus.ARCHIVED
                    || asset.getStatus() == AssetStatus.PENDING_DELETE
                    || referencedOutsideSeries(
                            series.getId(),
                            episodeIds,
                            referencesByAsset.getOrDefault(assetId, List.of()))
                    || draftReferencedAssetIds.contains(assetId)) {
                retained.add(view);
            } else {
                toDelete.add(view);
            }
        }

        int accessRuleCount = productAccessRuleRepository
                .findByTenantIdAndScopeTypeAndScopeId(
                        tenantId, ProductAccessScopeType.PODCAST_SERIES, series.getId())
                .size();
        return new SeriesPurgePreview(
                series.getId(),
                series.getSlug(),
                series.getTitle(),
                series.getStatus().name(),
                episodes.size(),
                accessRuleCount,
                List.copyOf(toDelete),
                List.copyOf(retained),
                candidateIds
        );
    }

    private boolean referencedOutsideSeries(Long seriesId, Set<Long> episodeIds, List<Object[]> references) {
        for (Object[] row : references) {
            if (row == null || row.length < 2 || row[0] == null || row[1] == null) {
                continue;
            }
            String kind = String.valueOf(row[0]);
            long entityId = ((Number) row[1]).longValue();
            boolean owned = switch (kind) {
                case "SERIES_COVER" -> entityId == seriesId;
                case "EPISODE_AUDIO", "EPISODE_COVER", "MEDIA_EPISODE_LINK" -> episodeIds.contains(entityId);
                default -> false;
            };
            if (!owned) {
                return true;
            }
        }
        return false;
    }

    private PodcastSeries requireOwnedSeries(Long tenantId, Long seriesId) {
        PodcastSeries series = seriesService.requireSeries(tenantId, seriesId);
        if (series.getTenant() == null || !tenantId.equals(series.getTenant().getId())) {
            throw new SeriesNotFoundException(seriesId);
        }
        return series;
    }

    private static void addAssetId(Set<Long> ids, MediaAsset asset) {
        if (asset != null && asset.getId() != null) {
            ids.add(asset.getId());
        }
    }

    private static void addDraftAssetIds(Set<Long> ids, Map<String, Object> draft) {
        if (!WorkingDraftMaps.isPresent(draft)) {
            return;
        }
        Long audio = WorkingDraftMaps.getLong(draft, WorkingDraftMaps.AUDIO_ASSET_ID);
        Long cover = WorkingDraftMaps.getLong(draft, WorkingDraftMaps.COVER_ASSET_ID);
        if (audio != null) {
            ids.add(audio);
        }
        if (cover != null) {
            ids.add(cover);
        }
    }

    public record PurgedAsset(Long id, String filename) {
    }

    public record SeriesPurgePreview(
            Long seriesId,
            String slug,
            String title,
            String status,
            int episodeCount,
            int accessRuleCount,
            List<PurgedAsset> assetsToDelete,
            List<PurgedAsset> assetsRetained,
            List<Long> candidateAssetIds
    ) {
    }

    public record SeriesPurgeResult(
            Long seriesId,
            int deletedEpisodeCount,
            int deletedAccessRuleCount,
            List<Long> deletedAssetIds,
            List<Long> retainedAssetIds
    ) {
    }
}
