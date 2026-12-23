package de.pnnit.directwerk.modules.podcast.repository;

import de.pnnit.directwerk.modules.podcast.entity.Format;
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

    List<Format> findByTenantIdAndActiveTrueOrderBySortOrderAscIdAsc(Long tenantId, Pageable pageable);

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
