package de.pnnit.directwerk.modules.podcast.repository;

import de.pnnit.directwerk.modules.podcast.entity.Episode;
import de.pnnit.directwerk.modules.podcast.entity.EpisodeStatus;
import de.pnnit.directwerk.modules.podcast.entity.Format;
import de.pnnit.directwerk.modules.podcast.entity.SeriesStatus;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface FormatRepository extends JpaRepository<Format, Long> {

    List<Format> findByTenantIdOrderBySortOrderAscIdAsc(Long tenantId);

    List<Format> findByTenantIdOrderBySortOrderAscIdAsc(Long tenantId, Pageable pageable);

    List<Format> findByTenantIdAndActiveTrueOrderBySortOrderAscIdAsc(Long tenantId);

    /**
     * Public feed-builder catalog: active formats that still have a published episode, so
     * formats left empty after a series purge (or never used) do not show up in -web.
     */
    @Query("""
            select f from Format f
            where f.tenant.id = :tenantId
              and f.active = true
              and exists (
                  select 1 from Episode e join e.formats ef
                  where ef.id = f.id
                    and e.tenant.id = :tenantId
                    and e.status = :episodeStatus
                    and e.series.status = :seriesStatus
              )
            order by f.sortOrder asc, f.id asc
            """)
    List<Format> findPublicFormatsByTenantId(
            @Param("tenantId") Long tenantId,
            @Param("episodeStatus") EpisodeStatus episodeStatus,
            @Param("seriesStatus") SeriesStatus seriesStatus,
            Pageable pageable);

    /**
     * The episode mapper resolves the cover of formats attached by {@code resolveFormats}, so
     * this lookup has to initialize the cover and its tenant like the episode graphs do
     * (otherwise mapping outside the transaction hits a LAZY proxy).
     */
    @EntityGraph(attributePaths = {"coverAsset", "coverAsset.tenant"})
    Optional<Format> findByIdAndTenantId(Long id, Long tenantId);

    /**
     * Re-selects the format with a pessimistic write lock so scheduling and deactivation serialize
     * on the format row (#1563).
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @EntityGraph(attributePaths = {"coverAsset", "coverAsset.tenant"})
    @Query("select f from Format f where f.id = :id and f.tenant.id = :tenantId")
    Optional<Format> findByIdAndTenantIdForUpdate(
            @Param("id") Long id,
            @Param("tenantId") Long tenantId
    );

    boolean existsByTenantIdAndSlug(Long tenantId, String slug);

    boolean existsByTenantIdAndSlugAndIdNot(Long tenantId, String slug, Long id);

    long countByTenantIdAndActiveTrue(Long tenantId);
}
