package de.pnnit.directwerk.modules.podcast.repository;

import de.pnnit.directwerk.modules.podcast.entity.Episode;
import de.pnnit.directwerk.modules.core.entity.TenantStatus;
import de.pnnit.directwerk.modules.podcast.entity.EpisodeStatus;
import de.pnnit.directwerk.modules.podcast.entity.SeriesStatus;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface EpisodeRepository extends JpaRepository<Episode, Long> {

    /** Serializes the scheduled-publish re-check with a concurrent reschedule/edit. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select e from Episode e where e.id = :id and e.tenant.id = :tenantId")
    Optional<Episode> findByIdAndTenantIdForUpdate(@Param("id") Long id, @Param("tenantId") Long tenantId);

    @EntityGraph(attributePaths = {"tenant", "series", "formats", "categories"})
    List<Episode> findByTenantIdAndIdIn(Long tenantId, Collection<Long> ids);

    // Keep graphs complete for open-in-view=false: controllers map series.slug, formats,
    // categories.parent, cover fallback (episode/format/series), and publicCdnUrl needs audioAsset.tenant.slug.

    @EntityGraph(attributePaths = {
            "tenant", "series", "series.coverAsset", "series.coverAsset.tenant", "coverAsset", "coverAsset.tenant",
            "audioAsset", "audioAsset.tenant", "formats", "formats.coverAsset", "formats.coverAsset.tenant",
            "categories", "categories.parent"
    })
    List<Episode> findByTenantIdOrderByCreatedAtDescIdDesc(Long tenantId);

    /**
     * Paged variant (#310) — bounds the response instead of materialising every row.
     * The graph must match the unpaged sibling: the controller maps series.slug, formats and
     * categories outside the transaction (open-in-view=false) and throws without it (#531).
     * Ordering comes from the pageable so studio can pick a sort.
     */
    @EntityGraph(attributePaths = {
            "tenant", "series", "series.coverAsset", "series.coverAsset.tenant", "coverAsset", "coverAsset.tenant",
            "audioAsset", "audioAsset.tenant", "formats", "formats.coverAsset", "formats.coverAsset.tenant",
            "categories", "categories.parent"
    })
    List<Episode> findByTenantId(Long tenantId, Pageable pageable);

    /**
     * Studio list with optional series scope and title/slug search. Both filters are
     * optional so the plain list call keeps its shape; the caller passes a
     * {@link Pageable} with the requested sort.
     */
    /**
     * Id page for the studio list. Deliberately fetches no collections: with
     * {@code firstResult/maxResults} Hibernate would apply the limit in memory once
     * formats/categories are join-fetched (HHH000104). The service loads the graph by id.
     *
     * <p>Filters use sentinels ({@code 0} / empty string) rather than NULL: PostgreSQL
     * cannot infer the type of an untyped NULL bind in {@code :param is null}, which
     * failed the unfiltered list with a 500 in production.
     */
    @Query("""
            select e.id from Episode e
            where e.tenant.id = :tenantId
              and (:seriesId = 0 or e.series.id = :seriesId)
              and (:q = ''
                   or lower(e.title) like lower(concat('%', :q, '%')) escape '!'
                   or lower(e.slug) like lower(concat('%', :q, '%')) escape '!')
            """)
    List<Long> searchIdsByTenantId(
            @Param("tenantId") Long tenantId,
            @Param("seriesId") Long seriesId,
            @Param("q") String q,
            Pageable pageable);

    @EntityGraph(attributePaths = {
            "tenant", "series", "series.coverAsset", "series.coverAsset.tenant", "coverAsset", "coverAsset.tenant",
            "audioAsset", "audioAsset.tenant", "formats", "formats.coverAsset", "formats.coverAsset.tenant",
            "categories", "categories.parent"
    })
    List<Episode> findByTenantIdAndStatusAndSeriesStatusOrderByPublishedAtDescIdDesc(
            Long tenantId,
            EpisodeStatus status,
            SeriesStatus seriesStatus
    );

    @EntityGraph(attributePaths = {
            "tenant", "series", "series.coverAsset", "series.coverAsset.tenant", "coverAsset", "coverAsset.tenant",
            "audioAsset", "audioAsset.tenant", "formats", "formats.coverAsset", "formats.coverAsset.tenant",
            "categories", "categories.parent"
    })
    List<Episode> findByTenantIdAndSeriesIdAndStatusAndSeriesStatusOrderByPublishedAtDescIdDesc(
            Long tenantId,
            Long seriesId,
            EpisodeStatus status,
            SeriesStatus seriesStatus
    );

    // #1036 review: page the ids in SQL, then load the collection graph without paging so the
    // public catalog never hydrates the whole tenant corpus.
    @Query("""
            select e.id from Episode e
            where e.tenant.id = :tenantId
              and e.status = :status
              and e.series.status = :seriesStatus
            order by e.publishedAt desc, e.id desc
            """)
    List<Long> findPublishedIds(
            @Param("tenantId") Long tenantId,
            @Param("status") EpisodeStatus status,
            @Param("seriesStatus") SeriesStatus seriesStatus,
            Pageable pageable
    );

    @Query("""
            select e.id from Episode e
            where e.tenant.id = :tenantId
              and e.series.id = :seriesId
              and e.status = :status
              and e.series.status = :seriesStatus
            order by e.publishedAt desc, e.id desc
            """)
    List<Long> findPublishedIdsForSeries(
            @Param("tenantId") Long tenantId,
            @Param("seriesId") Long seriesId,
            @Param("status") EpisodeStatus status,
            @Param("seriesStatus") SeriesStatus seriesStatus,
            Pageable pageable
    );

    @EntityGraph(attributePaths = {
            "tenant", "series", "series.coverAsset", "series.coverAsset.tenant", "coverAsset", "coverAsset.tenant",
            "audioAsset", "audioAsset.tenant", "formats", "formats.coverAsset", "formats.coverAsset.tenant",
            "categories", "categories.parent"
    })
    @Query("select e from Episode e where e.tenant.id = :tenantId and e.id in :ids")
    List<Episode> findPublicByIds(@Param("tenantId") Long tenantId, @Param("ids") Collection<Long> ids);

    @EntityGraph(attributePaths = {
            "tenant", "series", "series.coverAsset", "series.coverAsset.tenant", "coverAsset", "coverAsset.tenant",
            "audioAsset", "audioAsset.tenant", "formats", "formats.coverAsset", "formats.coverAsset.tenant",
            "categories", "categories.parent"
    })
    Optional<Episode> findByIdAndTenantId(Long id, Long tenantId);

    @EntityGraph(attributePaths = {
            "tenant", "series", "series.coverAsset", "series.coverAsset.tenant", "coverAsset", "coverAsset.tenant",
            "audioAsset", "audioAsset.tenant", "formats", "formats.coverAsset", "formats.coverAsset.tenant",
            "categories", "categories.parent"
    })
    Optional<Episode> findBySeriesIdAndSlugAndTenantId(Long seriesId, String slug, Long tenantId);

    /** Used when a series is published or withdrawn to refresh the search index. */
    @EntityGraph(attributePaths = {"audioAsset", "coverAsset", "tenant"})
    List<Episode> findByTenantIdAndSeriesId(Long tenantId, Long seriesId);

    @EntityGraph(attributePaths = {
            "tenant", "series", "series.coverAsset", "series.coverAsset.tenant", "coverAsset", "coverAsset.tenant",
            "audioAsset", "audioAsset.tenant", "formats", "formats.coverAsset", "formats.coverAsset.tenant",
            "categories", "categories.parent"
    })
    Optional<Episode> findByTenantIdAndSlugAndStatusAndSeriesStatus(
            Long tenantId,
            String slug,
            EpisodeStatus status,
            SeriesStatus seriesStatus
    );

    boolean existsBySeriesIdAndSlug(Long seriesId, String slug);

    boolean existsBySeriesIdAndSlugAndIdNot(Long seriesId, String slug, Long id);

    boolean existsByTenantIdAndSlug(Long tenantId, String slug);

    boolean existsByTenantIdAndSlugAndIdNot(Long tenantId, String slug, Long id);

    /** Whether any episode of the series is still waiting for its scheduled publish. */
    boolean existsByTenantIdAndSeriesIdAndStatus(Long tenantId, Long seriesId, EpisodeStatus status);

    /** Whether any episode with the given status depends on this format. */
    boolean existsByTenantIdAndFormatsIdAndStatus(Long tenantId, Long formatId, EpisodeStatus status);

    /** Whether any episode with the given status is waiting without a format assigned. */
    boolean existsByTenantIdAndStatusAndFormatsEmpty(Long tenantId, EpisodeStatus status);

    /**
     * Parent series id read before taking the row locks that serialize scheduling with series
     * withdrawal (#1563).
     */
    @Query("""
            select e.series.id from Episode e
            where e.id = :episodeId and e.tenant.id = :tenantId
            """)
    Optional<Long> findSeriesIdByIdAndTenantId(
            @Param("episodeId") Long episodeId,
            @Param("tenantId") Long tenantId
    );

    /**
     * Assigned format ids read before taking the row locks that serialize scheduling with format
     * deactivation (#1563).
     */
    @Query("""
            select f.id from Episode e join e.formats f
            where e.id = :episodeId and e.tenant.id = :tenantId
            """)
    List<Long> findFormatIdsByIdAndTenantId(
            @Param("episodeId") Long episodeId,
            @Param("tenantId") Long tenantId
    );

    @EntityGraph(attributePaths = {
            "tenant", "series", "series.coverAsset", "series.coverAsset.tenant", "coverAsset", "coverAsset.tenant",
            "audioAsset", "audioAsset.tenant", "formats", "formats.coverAsset", "formats.coverAsset.tenant",
            "categories", "categories.parent"
    })
    Optional<Episode> findByTenantIdAndImportIdentity(Long tenantId, String importIdentity);

    /** Bulk lookup used by the import preview so it does not issue one query per feed item (#321). */
    List<Episode> findByTenantIdAndImportIdentityIn(Long tenantId, Collection<String> importIdentities);

    long countByTenantId(Long tenantId);

    boolean existsByTenantIdAndIdAndAudioAssetId(Long tenantId, Long id, Long audioAssetId);

    boolean existsByIdAndTenantIdAndStatusAndSeriesStatus(
            Long id,
            Long tenantId,
            EpisodeStatus status,
            SeriesStatus seriesStatus
    );

    @EntityGraph(attributePaths = {
            "tenant", "series", "series.coverAsset", "series.coverAsset.tenant", "coverAsset", "coverAsset.tenant",
            "audioAsset", "audioAsset.tenant", "formats", "formats.coverAsset", "formats.coverAsset.tenant",
            "categories", "categories.parent"
    })
    @Query("""
            select e from Episode e
            where e.status = :status
              and e.scheduledAt <= :scheduledAt
              and e.tenant.status = :tenantStatus
            order by e.scheduledAt asc, e.id asc
            """)
    List<Episode> findDueScheduled(
            @Param("status") EpisodeStatus status,
            @Param("scheduledAt") Instant scheduledAt,
            @Param("tenantStatus") TenantStatus tenantStatus
    );

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update Episode e
            set e.emailNotifiedAt = :notifiedAt
            where e.id = :episodeId
              and e.tenant.id = :tenantId
              and e.emailNotifiedAt is null
            """)
    int claimEmailNotification(
            @Param("tenantId") Long tenantId,
            @Param("episodeId") Long episodeId,
            @Param("notifiedAt") Instant notifiedAt
    );

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update Episode e
            set e.emailNotifiedAt = null
            where e.id = :episodeId
              and e.tenant.id = :tenantId
            """)
    int clearEmailNotification(
            @Param("tenantId") Long tenantId,
            @Param("episodeId") Long episodeId
    );


    /** Summary projection for an already-ordered id list; series is needed for the view. */
    @Query("select e from Episode e join fetch e.series where e.tenant.id = :tenantId and e.id in :ids")
    List<Episode> findSummariesByIds(
            @Param("tenantId") Long tenantId,
            @Param("ids") Collection<Long> ids
    );

    /** Grouped status counts for the studio overview; one query per content type. */
    @Query("""
            select e.status, count(e)
            from Episode e
            where e.tenant.id = :tenantId
            group by e.status
            """)
    List<Object[]> countByStatus(@Param("tenantId") Long tenantId);

    /** Summary projection bounded to the overview queue statuses. */
    @Query("""
            select e from Episode e
            where e.tenant.id = :tenantId
              and e.status in :statuses
            """)
    List<Episode> findSummariesByTenantIdAndStatusIn(
            @Param("tenantId") Long tenantId,
            @Param("statuses") Collection<EpisodeStatus> statuses,
            Pageable pageable
    );

}
