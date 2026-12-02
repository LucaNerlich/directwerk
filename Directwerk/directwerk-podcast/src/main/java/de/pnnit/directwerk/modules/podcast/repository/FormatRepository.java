package de.pnnit.directwerk.modules.podcast.repository;

import de.pnnit.directwerk.modules.podcast.entity.Format;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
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

    boolean existsByTenantIdAndSlug(Long tenantId, String slug);

    boolean existsByTenantIdAndSlugAndIdNot(Long tenantId, String slug, Long id);

    long countByTenantIdAndActiveTrue(Long tenantId);
}
