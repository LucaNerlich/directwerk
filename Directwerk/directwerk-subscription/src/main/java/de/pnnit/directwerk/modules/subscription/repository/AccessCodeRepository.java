package de.pnnit.directwerk.modules.subscription.repository;

import de.pnnit.directwerk.modules.subscription.entity.AccessCode;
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
public interface AccessCodeRepository extends JpaRepository<AccessCode, Long> {

    boolean existsByTenantIdAndCode(Long tenantId, String code);

    long countByTenantId(Long tenantId);

    @EntityGraph(attributePaths = {"product", "redeemedByUser"})
    @Query("""
            SELECT c FROM AccessCode c
            WHERE c.tenant.id = :tenantId
            ORDER BY c.id DESC
            """)
    List<AccessCode> findDetailedByTenantId(
            @Param("tenantId") Long tenantId,
            Pageable pageable
    );

    @EntityGraph(attributePaths = {"product", "redeemedByUser"})
    Optional<AccessCode> findDetailedByIdAndTenantId(Long id, Long tenantId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @EntityGraph(attributePaths = {"product", "redeemedByUser"})
    @Query("""
            SELECT c FROM AccessCode c
            WHERE c.id = :id
              AND c.tenant.id = :tenantId
            """)
    Optional<AccessCode> findDetailedByIdAndTenantIdForUpdate(
            @Param("id") Long id,
            @Param("tenantId") Long tenantId
    );

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            SELECT c FROM AccessCode c
            JOIN FETCH c.product
            WHERE c.tenant.id = :tenantId
              AND c.code = :code
            """)
    Optional<AccessCode> findByTenantIdAndCodeForUpdate(
            @Param("tenantId") Long tenantId,
            @Param("code") String code
    );
}
