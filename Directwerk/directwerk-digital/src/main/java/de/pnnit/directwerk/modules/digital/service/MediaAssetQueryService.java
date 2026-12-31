package de.pnnit.directwerk.modules.digital.service;

import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.digital.api.EffectiveUploadLimits;
import de.pnnit.directwerk.modules.digital.entity.AssetStatus;
import de.pnnit.directwerk.modules.digital.entity.AssetType;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.modules.digital.entity.MediaFolder;
import de.pnnit.directwerk.modules.digital.exception.MediaAssetNotFoundException;
import de.pnnit.directwerk.modules.digital.exception.MediaFolderNotFoundException;
import de.pnnit.directwerk.modules.digital.repository.MediaAssetRepository;
import de.pnnit.directwerk.modules.digital.repository.MediaFolderRepository;
import de.pnnit.directwerk.multitenancy.TenantContext;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import de.pnnit.directwerk.modules.core.util.OffsetLimitPageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Tenant-scoped media asset lookups.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class MediaAssetQueryService {

    public record MediaStorageSummary(
            long totalAssets,
            long totalBytes,
            List<MediaStorageBucket> buckets
    ) {
    }

    public record MediaStorageBucket(
            AssetType assetType,
            AssetStatus status,
            long assetCount,
            long totalBytes
    ) {
    }

    /**
     * One content attachment of a media asset. {@code kind} values match the delete-in-use sites:
     * {@code EPISODE_AUDIO}, {@code EPISODE_COVER}, {@code SERIES_COVER}, {@code FORMAT_COVER},
     * {@code ARTICLE_HERO}, {@code DIGITAL_PUBLICATION}, {@code MEDIA_EPISODE_LINK}.
     */
    public record MediaAssetReference(String kind, Long id, String title) {
    }

    private final MediaAssetRepository mediaAssetRepository;
    private final MediaFolderRepository mediaFolderRepository;
    private final TenantRepository tenantRepository;

    public Optional<MediaAsset> findById(Long assetId) {
        if (assetId == null) {
            return Optional.empty();
        }
        Optional<MediaAsset> asset = mediaAssetRepository.findById(assetId);
        // Hibernate filters do not apply to EntityManager.find() — the path behind
        // repository findById — so enforce the Host-derived TenantContext explicitly.
        // Without this, any editor could read another tenant's asset metadata
        // (including s3Key, ownerUserId, episode linkage) by ID via
        // GET /api/v1/media/{id} or GET /api/v1/podcast/import/assets/{assetId}.
        // A mismatch returns empty so callers map to 404, never a cross-tenant leak.
        // Absent context (platform ops / workers scope explicitly via callWithTenant)
        // preserves existing behavior.
        Long contextTenantId = TenantContext.getTenantId();
        if (contextTenantId == null) {
            return asset;
        }
        return asset.filter(candidate ->
                candidate.getTenant() != null && contextTenantId.equals(candidate.getTenant().getId()));
    }

    /**
     * Lists FK-backed content attachments for {@code assetId} (episode audio/cover, series/format
     * cover, article hero, digital publication, denormalized {@code media_assets.episode_id}).
     * Empty when the asset exists but nothing references it. Throws
     * {@link de.pnnit.directwerk.modules.digital.exception.MediaAssetNotFoundException} when the
     * asset is missing or outside the current tenant. Does not include CDN URLs pasted into HTML
     * show notes / article bodies.
     */
    public List<MediaAssetReference> listAttachedReferences(Long assetId) {
        if (findById(assetId).isEmpty()) {
            throw new MediaAssetNotFoundException(assetId);
        }
        List<Object[]> rows = mediaAssetRepository.findAttachedReferences(assetId);
        List<MediaAssetReference> references = new ArrayList<>(rows.size());
        for (Object[] row : rows) {
            if (row == null || row.length < 3 || row[0] == null || row[1] == null) {
                continue;
            }
            references.add(new MediaAssetReference(
                    String.valueOf(row[0]),
                    ((Number) row[1]).longValue(),
                    row[2] == null ? "" : String.valueOf(row[2])
            ));
        }
        return references;
    }

    /**
     * Lists assets filtered by {@code assetType} and {@code status}. When {@code status} is
     * {@code null}, tombstoned rows ({@code ARCHIVED}, {@code PENDING_DELETE}) are excluded.
     * A {@code null} {@code folderId} together with {@code unassignedOnly} lists root-level
     * (unassigned) assets. When {@code recursive} is true, descendants of {@code folderId}
     * are included. {@code folderId} and {@code unassignedOnly} together are rejected.
     * {@code unreferencedOnly} keeps only assets with no content attachments
     * (same definition as delete-time {@code hasAttachedReferences}).
     */
    @Transactional(readOnly = true)
    public List<MediaAsset> listInFolder(
            AssetType assetType,
            AssetStatus status,
            Long folderId,
            boolean recursive,
            boolean unassignedOnly,
            boolean unreferencedOnly,
            int limit,
            int offset) {
        return listInFolder(assetType, status, folderId, recursive, unassignedOnly, unreferencedOnly, limit, offset, null);
    }

    /** Same list with optional case-insensitive filename search (`q`), trimmed and LIKE-escaped. */
    @Transactional(readOnly = true)
    public List<MediaAsset> listInFolder(
            AssetType assetType,
            AssetStatus status,
            Long folderId,
            boolean recursive,
            boolean unassignedOnly,
            boolean unreferencedOnly,
            int limit,
            int offset,
            String q) {
        Pageable page = pageRequest(limit, offset);
        if (folderId != null && unassignedOnly) {
            throw new IllegalArgumentException("folderId and unassignedOnly are mutually exclusive");
        }
        String needle = q == null ? null : q.trim();
        String queryFilter = needle == null || needle.isEmpty()
                ? ""
                : needle.replace("!", "!!").replace("%", "!%").replace("_", "!_");
        if (unreferencedOnly) {
            return listUnreferenced(assetType, status, folderId, recursive, unassignedOnly, page, queryFilter);
        }
        if (unassignedOnly) {
            return mediaAssetRepository.findFilteredUnassigned(assetType, status, queryFilter, page);
        }
        if (folderId == null) {
            return mediaAssetRepository.findFiltered(assetType, status, queryFilter, page);
        }
        Long tenantId = TenantContext.requireTenantId();
        List<Long> folderIds = new java.util.ArrayList<>();
        folderIds.add(requireFolderInContext(tenantId, folderId).getId());
        if (recursive) {
            folderIds.addAll(collectDescendantIds(tenantId, folderId));
        }
        return mediaAssetRepository.findFilteredInFolders(assetType, status, folderIds, queryFilter, page);
    }

    private List<MediaAsset> listUnreferenced(
            AssetType assetType,
            AssetStatus status,
            Long folderId,
            boolean recursive,
            boolean unassignedOnly,
            Pageable page,
            String q) {
        Long tenantId = TenantContext.requireTenantId();
        String assetTypeName = assetType == null ? null : assetType.name();
        String statusName = status == null ? null : status.name();
        List<Long> ids;
        if (unassignedOnly) {
            ids = mediaAssetRepository.findFilteredUnassignedUnreferencedIds(
                    tenantId, assetTypeName, statusName, q, page);
        } else if (folderId == null) {
            ids = mediaAssetRepository.findFilteredUnreferencedIds(
                    tenantId, assetTypeName, statusName, q, page);
        } else {
            List<Long> folderIds = new ArrayList<>();
            folderIds.add(requireFolderInContext(tenantId, folderId).getId());
            if (recursive) {
                folderIds.addAll(collectDescendantIds(tenantId, folderId));
            }
            ids = mediaAssetRepository.findFilteredInFoldersUnreferencedIds(
                    tenantId, assetTypeName, statusName, folderIds, q, page);
        }
        return hydrateInOrder(ids);
    }

    private List<MediaAsset> hydrateInOrder(List<Long> ids) {
        if (ids.isEmpty()) {
            return List.of();
        }
        Map<Long, MediaAsset> byId = new LinkedHashMap<>();
        for (MediaAsset asset : mediaAssetRepository.findAllWithTenantByIdIn(ids)) {
            byId.put(asset.getId(), asset);
        }
        List<MediaAsset> ordered = new ArrayList<>(ids.size());
        for (Long id : ids) {
            MediaAsset asset = byId.get(id);
            if (asset != null) {
                ordered.add(asset);
            }
        }
        return ordered;
    }

    private static Pageable pageRequest(int limit, int offset) {
        return OffsetLimitPageRequest.of(limit, offset, 100);
    }

    private MediaFolder requireFolderInContext(Long tenantId, Long folderId) {
        return mediaFolderRepository.findByIdAndTenantId(folderId, tenantId)
                .orElseThrow(() -> new MediaFolderNotFoundException(folderId));
    }

    private List<Long> collectDescendantIds(Long tenantId, Long folderId) {
        Map<Long, List<Long>> childIdsByParent = new HashMap<>();
        for (MediaFolder candidate : mediaFolderRepository.findByTenantIdOrderByNameAscIdAsc(tenantId)) {
            if (candidate.getParent() != null && candidate.getParent().getId() != null) {
                childIdsByParent
                        .computeIfAbsent(candidate.getParent().getId(), key -> new ArrayList<>())
                        .add(candidate.getId());
            }
        }
        List<Long> descendantIds = new ArrayList<>();
        Deque<Long> queue = new ArrayDeque<>(childIdsByParent.getOrDefault(folderId, List.of()));
        while (!queue.isEmpty()) {
            Long current = queue.removeFirst();
            descendantIds.add(current);
            queue.addAll(childIdsByParent.getOrDefault(current, List.of()));
        }
        return descendantIds;
    }

    /**
     * Lists assets for a tenant from a platform (no Host) context by temporarily
     * applying {@code TenantContext} so the Hibernate tenant filter scopes the query.
     */
    public List<MediaAsset> listForTenant(Long tenantId, AssetType assetType, AssetStatus status, int limit) {
        tenantRepository.requireById(tenantId);
        return TenantContext.callWithTenant(tenantId, () -> mediaAssetRepository.findFiltered(assetType, status, "", pageRequest(limit, 0)));
    }

    /**
     * Resolves the tenant's effective per-asset-type upload limits in bytes
     * (per-tenant overrides where set, platform defaults otherwise).
     */
    public EffectiveUploadLimits effectiveUploadLimits(Long tenantId) {
        var tenant = tenantRepository.requireById(tenantId);
        return new EffectiveUploadLimits(
                MediaUploadRules.effectiveMaxBytes(AssetType.AUDIO, tenant.getMaxAudioBytes()),
                MediaUploadRules.effectiveMaxBytes(AssetType.IMAGE, tenant.getMaxImageBytes()),
                MediaUploadRules.effectiveMaxBytes(AssetType.VIDEO, tenant.getMaxVideoBytes()),
                MediaUploadRules.effectiveMaxBytes(AssetType.DOCUMENT, tenant.getMaxDocumentBytes())
        );
    }

    /**
     * Aggregate storage usage for the tenant overview (counts + bytes by type/status).
     */
    public MediaStorageSummary storageSummary(Long tenantId) {
        tenantRepository.requireById(tenantId);
        List<MediaStorageBucket> buckets = new ArrayList<>();
        long totalAssets = 0L;
        long totalBytes = 0L;
        for (MediaAssetRepository.StorageSummary row : mediaAssetRepository.summarizeStorage(tenantId)) {
            long count = row.getAssetCount();
            long bytes = row.getTotalBytes();
            buckets.add(new MediaStorageBucket(row.getAssetType(), row.getStatus(), count, bytes));
            totalAssets += count;
            totalBytes += bytes;
        }
        return new MediaStorageSummary(totalAssets, totalBytes, buckets);
    }

    /**
     * Direct (non-recursive) active asset counts keyed by folder id. Folders with zero matching
     * assets are omitted. Status filter matches the default media list (excludes
     * {@code ARCHIVED} / {@code PENDING_DELETE}).
     */
    public Map<Long, Long> countActiveAssetsByFolder(Long tenantId) {
        tenantRepository.requireById(tenantId);
        Map<Long, Long> counts = new HashMap<>();
        for (MediaAssetRepository.FolderAssetCount row : mediaAssetRepository.countActiveByFolder(tenantId)) {
            if (row.getFolderId() != null && row.getAssetCount() != null) {
                counts.put(row.getFolderId(), row.getAssetCount());
            }
        }
        return counts;
    }

    /**
     * Direct active asset count for one folder (same status filter as
     * {@link #countActiveAssetsByFolder(Long)}).
     */
    public long countActiveAssetsInFolder(Long tenantId, Long folderId) {
        tenantRepository.requireById(tenantId);
        if (folderId == null) {
            return 0L;
        }
        return mediaAssetRepository.countActiveByTenantIdAndFolderId(tenantId, folderId);
    }
}
