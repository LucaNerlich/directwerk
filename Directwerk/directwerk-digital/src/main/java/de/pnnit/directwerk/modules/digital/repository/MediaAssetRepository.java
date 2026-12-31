package de.pnnit.directwerk.modules.digital.repository;

import de.pnnit.directwerk.modules.digital.entity.AssetStatus;
import de.pnnit.directwerk.modules.digital.entity.AssetType;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.LockModeType;

public interface MediaAssetRepository extends JpaRepository<MediaAsset, Long> {

    // Overrides the inherited findById to eagerly fetch tenant: MediaAssetQueryService returns this
    // entity across the service boundary to AssetAccessService, which reads tenant.slug after this
    // read-only transaction has already closed — a lazy proxy there throws
    // LazyInitializationException.
    @EntityGraph(attributePaths = "tenant")
    @Override
    Optional<MediaAsset> findById(Long id);

    /**
     * Re-selects the asset with a pessimistic write lock so concurrent confirm, delete, and rename
     * transitions cannot race past their status checks.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @EntityGraph(attributePaths = "tenant")
    @Query("select m from MediaAsset m where m.id = :id")
    Optional<MediaAsset> findByIdForUpdate(@Param("id") Long id);

    /** Checks every schema-level attachment while the caller holds the asset row lock. */
    @Query(value = MediaAssetReferenceSql.HAS_ATTACHED_REFERENCES, nativeQuery = true)
    boolean hasAttachedReferences(@Param("id") Long id);

    /**
     * Content attachments for one asset (same sites as {@link #hasAttachedReferences}).
     * Each row is {@code [kind, entityId, title]} — see {@link MediaAssetReferenceSql#FIND_ATTACHED_REFERENCES}.
     */
    @Query(value = MediaAssetReferenceSql.FIND_ATTACHED_REFERENCES, nativeQuery = true)
    List<Object[]> findAttachedReferences(@Param("id") Long id);

    /**
     * Bulk variant of {@link #findAttachedReferences}. Each row is
     * {@code [assetId, kind, entityId]}.
     */
    @Query(value = MediaAssetReferenceSql.FIND_ATTACHED_REFERENCES_BY_ASSET_IDS, nativeQuery = true)
    List<Object[]> findAttachedReferencesByAssetIds(@Param("assetIds") Collection<Long> assetIds);

    /** Ids still named by another series' episode draft or any article draft. */
    @Query(value = MediaAssetReferenceSql.FIND_WORKING_DRAFT_REFERENCED_IDS_OUTSIDE_SERIES, nativeQuery = true)
    List<Long> findWorkingDraftReferencedIdsOutsideSeries(
            @Param("tenantId") Long tenantId,
            @Param("seriesId") Long seriesId,
            @Param("assetIds") Collection<Long> assetIds
    );

    /** True when any remaining episode or article draft names this asset. */
    @Query(value = MediaAssetReferenceSql.HAS_WORKING_DRAFT_REFERENCE, nativeQuery = true)
    boolean hasWorkingDraftReference(@Param("tenantId") Long tenantId, @Param("assetId") Long assetId);

    /**
     * Ids of assets with no content attachments (mirrors {@link #hasAttachedReferences}).
     * Pass enum names as strings; {@code null} means no type/status filter.
     */
    @Query(value = MediaAssetReferenceSql.FIND_FILTERED_UNREFERENCED_IDS, nativeQuery = true)
    List<Long> findFilteredUnreferencedIds(
            @Param("tenantId") Long tenantId,
            @Param("assetType") String assetType,
            @Param("status") String status,
            @Param("q") String q,
            Pageable pageable
    );

    /** Root-folder ({@code folder_id} null) variant of {@link #findFilteredUnreferencedIds}. */
    @Query(value = MediaAssetReferenceSql.FIND_FILTERED_UNASSIGNED_UNREFERENCED_IDS, nativeQuery = true)
    List<Long> findFilteredUnassignedUnreferencedIds(
            @Param("tenantId") Long tenantId,
            @Param("assetType") String assetType,
            @Param("status") String status,
            @Param("q") String q,
            Pageable pageable
    );

    /** Folder-scoped variant of {@link #findFilteredUnreferencedIds}; {@code folderIds} must be non-empty. */
    @Query(value = MediaAssetReferenceSql.FIND_FILTERED_IN_FOLDERS_UNREFERENCED_IDS, nativeQuery = true)
    List<Long> findFilteredInFoldersUnreferencedIds(
            @Param("tenantId") Long tenantId,
            @Param("assetType") String assetType,
            @Param("status") String status,
            @Param("folderIds") Collection<Long> folderIds,
            @Param("q") String q,
            Pageable pageable
    );

    @EntityGraph(attributePaths = "tenant")
    @Query("""
            select m from MediaAsset m
            where (:assetType is null or m.assetType = :assetType)
              and (
                    (:status is not null and m.status = :status)
                    or (:status is null and m.status not in (
                        de.pnnit.directwerk.modules.digital.entity.AssetStatus.ARCHIVED,
                        de.pnnit.directwerk.modules.digital.entity.AssetStatus.PENDING_DELETE
                    ))
                  )
              and (:q = '' or lower(m.originalFilename) like lower(concat('%', :q, '%')) escape '!')
            order by m.id desc
            """)
    List<MediaAsset> findFiltered(
            @Param("assetType") AssetType assetType,
            @Param("status") AssetStatus status,
            @Param("q") String q,
            Pageable pageable
    );

    /**
     * Assets directly inside one folder. Explicitly scoped by tenant because the result
     * feeds write paths (folder delete reparenting); see {@link #archivePendingByS3Key}.
     */
    @EntityGraph(attributePaths = "tenant")
    @Query("""
            select m from MediaAsset m
            where m.tenant.id = :tenantId
              and m.folderId = :folderId
            order by m.id desc
            """)
    List<MediaAsset> findByTenantIdAndFolderId(
            @Param("tenantId") Long tenantId,
            @Param("folderId") Long folderId
    );

    /**
     * Assets directly inside the given folders. {@code folderIds} must be non-empty;
     * callers branch to {@link #findFiltered} (no folder filter) or
     * {@link #findFilteredUnassigned} instead so no null/empty collection parameter
     * ever reaches JPQL. Tenant scoping comes from the Hibernate tenant filter,
     * like {@link #findFiltered}.
     */
    @EntityGraph(attributePaths = "tenant")
    @Query("""
            select m from MediaAsset m
            where (:assetType is null or m.assetType = :assetType)
              and (
                    (:status is not null and m.status = :status)
                    or (:status is null and m.status not in (
                        de.pnnit.directwerk.modules.digital.entity.AssetStatus.ARCHIVED,
                        de.pnnit.directwerk.modules.digital.entity.AssetStatus.PENDING_DELETE
                    ))
                  )
              and (:q = '' or lower(m.originalFilename) like lower(concat('%', :q, '%')) escape '!')
              and m.folderId in :folderIds
            order by m.id desc
            """)
    List<MediaAsset> findFilteredInFolders(
            @Param("assetType") AssetType assetType,
            @Param("status") AssetStatus status,
            @Param("folderIds") Collection<Long> folderIds,
            @Param("q") String q,
            Pageable pageable
    );

    /**
     * Assets at the library root ({@code folderId} null). See
     * {@link #findFilteredInFolders} for the tenant-scoping note.
     */
    @EntityGraph(attributePaths = "tenant")
    @Query("""
            select m from MediaAsset m
            where (:assetType is null or m.assetType = :assetType)
              and (
                    (:status is not null and m.status = :status)
                    or (:status is null and m.status not in (
                        de.pnnit.directwerk.modules.digital.entity.AssetStatus.ARCHIVED,
                        de.pnnit.directwerk.modules.digital.entity.AssetStatus.PENDING_DELETE
                    ))
                  )
              and (:q = '' or lower(m.originalFilename) like lower(concat('%', :q, '%')) escape '!')
              and m.folderId is null
            order by m.id desc
            """)
    List<MediaAsset> findFilteredUnassigned(
            @Param("assetType") AssetType assetType,
            @Param("status") AssetStatus status,
            @Param("q") String q,
            Pageable pageable
    );

    /**
     * Bulk variant of {@link #findById(Long)}: one query, tenant eagerly fetched — same
     * LazyInitializationException rationale as the findById override.
     */
    @EntityGraph(attributePaths = "tenant")
    List<MediaAsset> findAllWithTenantByIdIn(java.util.Collection<Long> ids);

    /**
     * Tombstones a {@code PENDING} asset whose staging object was purged. Explicitly scoped by
     * tenant because Hibernate filters do not apply to bulk updates.
     */
    @Modifying
    @Query("""
            update MediaAsset m
            set m.status = de.pnnit.directwerk.modules.digital.entity.AssetStatus.ARCHIVED
            where m.tenant.id = :tenantId
              and m.s3Key = :s3Key
              and m.status = de.pnnit.directwerk.modules.digital.entity.AssetStatus.PENDING
            """)
    int archivePendingByS3Key(@Param("tenantId") Long tenantId, @Param("s3Key") String s3Key);

    /**
     * Tombstones abandoned {@code PENDING} staging assets older than the cutoff, including rows
     * whose client never uploaded an S3 object (so the listing sweep cannot see them) (#1561).
     * Explicitly scoped by tenant because Hibernate filters do not apply to bulk updates.
     */
    @Modifying
    @Query("""
            update MediaAsset m
            set m.status = de.pnnit.directwerk.modules.digital.entity.AssetStatus.ARCHIVED
            where m.tenant.id = :tenantId
              and m.status = de.pnnit.directwerk.modules.digital.entity.AssetStatus.PENDING
              and m.s3Key like concat(:stagingPrefix, '%')
              and m.createdAt < :cutoff
            """)
    int archivePendingStagingCreatedBefore(
            @Param("tenantId") Long tenantId,
            @Param("stagingPrefix") String stagingPrefix,
            @Param("cutoff") Instant cutoff
    );

    @Query("select m.id from MediaAsset m where m.episodeId in :episodeIds")
    List<Long> findIdsByEpisodeIdIn(@Param("episodeIds") Collection<Long> episodeIds);

    /**
     * Live object keys referenced by tenant media asset rows for orphan scans. Tombstoned rows
     * ({@code PENDING_DELETE}, {@code ARCHIVED}) are excluded: their objects should be gone, so a
     * leftover object is an orphan the cleanup job may remove.
     */
    @Query(value = """
            SELECT s3_key FROM media_assets
            WHERE tenant_id = :tenantId
              AND s3_key IS NOT NULL
              AND status IN ('PENDING', 'READY')
            """, nativeQuery = true)
    List<String> findLiveS3KeysByTenantId(@Param("tenantId") Long tenantId);

    /** Clears stale episode back-references when an episode's audio/cover is replaced (#1029). */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update MediaAsset m
            set m.episodeId = null
            where m.tenant.id = :tenantId
              and m.episodeId = :episodeId
              and m.id <> :assetId
            """)
    int clearOtherEpisodeLinks(
            @Param("tenantId") Long tenantId,
            @Param("episodeId") Long episodeId,
            @Param("assetId") Long assetId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update MediaAsset m
            set m.bytesTransferred = :bytesTransferred
            where m.id = :id
              and m.status = de.pnnit.directwerk.modules.digital.entity.AssetStatus.PENDING
            """)
    int updateBytesTransferred(@Param("id") Long id, @Param("bytesTransferred") long bytesTransferred);

    @EntityGraph(attributePaths = "tenant")
    Optional<MediaAsset> findFirstByTenant_IdAndImportSourceUrlAndAssetTypeAndStatusInOrderByIdDesc(
            Long tenantId,
            String importSourceUrl,
            AssetType assetType,
            Collection<AssetStatus> statuses
    );

    /**
     * Live storage only: archived tombstones (object already deleted) and rows queued for
     * deletion are excluded, matching the active-asset list and folder counts (#1421).
     */
    @Query("""
            select m.assetType as assetType,
                   m.status as status,
                   count(m) as assetCount,
                   coalesce(sum(m.sizeBytes), 0) as totalBytes
            from MediaAsset m
            where m.tenant.id = :tenantId
              and m.status not in (
                    de.pnnit.directwerk.modules.digital.entity.AssetStatus.ARCHIVED,
                    de.pnnit.directwerk.modules.digital.entity.AssetStatus.PENDING_DELETE
              )
            group by m.assetType, m.status
            """)
    List<StorageSummary> summarizeStorage(@Param("tenantId") Long tenantId);

    /**
     * Direct (non-recursive) asset counts per folder. Excludes tombstones the same way the
     * default media list does ({@code ARCHIVED}, {@code PENDING_DELETE}), so folder tiles match
     * what opening the folder would show.
     */
    @Query("""
            select m.folderId as folderId,
                   count(m) as assetCount
            from MediaAsset m
            where m.tenant.id = :tenantId
              and m.folderId is not null
              and m.status not in (
                    de.pnnit.directwerk.modules.digital.entity.AssetStatus.ARCHIVED,
                    de.pnnit.directwerk.modules.digital.entity.AssetStatus.PENDING_DELETE
              )
            group by m.folderId
            """)
    List<FolderAssetCount> countActiveByFolder(@Param("tenantId") Long tenantId);

    /**
     * Direct asset count for one folder. Same status filter as {@link #countActiveByFolder(Long)}.
     */
    @Query("""
            select count(m)
            from MediaAsset m
            where m.tenant.id = :tenantId
              and m.folderId = :folderId
              and m.status not in (
                    de.pnnit.directwerk.modules.digital.entity.AssetStatus.ARCHIVED,
                    de.pnnit.directwerk.modules.digital.entity.AssetStatus.PENDING_DELETE
              )
            """)
    long countActiveByTenantIdAndFolderId(
            @Param("tenantId") Long tenantId,
            @Param("folderId") Long folderId
    );

    /** Projection row for {@link #summarizeStorage(Long)}. */
    interface StorageSummary {
        AssetType getAssetType();

        AssetStatus getStatus();

        Long getAssetCount();

        Long getTotalBytes();
    }

    /** Projection row for {@link #countActiveByFolder(Long)}. */
    interface FolderAssetCount {
        Long getFolderId();

        Long getAssetCount();
    }
}
