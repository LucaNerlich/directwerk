package de.pnnit.directwerk.modules.subscription.repository;

import de.pnnit.directwerk.modules.subscription.entity.Subscription;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionSource;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus;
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
public interface SubscriptionRepository extends JpaRepository<Subscription, Long> {

    @EntityGraph(attributePaths = "product")
    List<Subscription> findByTenantIdAndUserId(Long tenantId, Long userId);

    Optional<Subscription> findByIdAndTenantId(Long id, Long tenantId);

    Optional<Subscription> findByTenantIdAndUserIdAndProductId(Long tenantId, Long userId, Long productId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            SELECT s FROM Subscription s
            WHERE s.tenant.id = :tenantId
              AND s.user.id = :userId
              AND s.product.id = :productId
            """)
    Optional<Subscription> findByTenantIdAndUserIdAndProductIdForUpdate(
            @Param("tenantId") Long tenantId,
            @Param("userId") Long userId,
            @Param("productId") Long productId
    );

    Optional<Subscription> findByTenantIdAndExternalSubscriptionId(Long tenantId, String externalSubscriptionId);

    /**
     * Pessimistic variant used by Stripe webhook handling: the row lock is held for the rest of
     * the surrounding transaction so a concurrent {@code customer.subscription.deleted} cannot
     * commit between the canceled-row check and the write that would resurrect it.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            SELECT s FROM Subscription s
            WHERE s.tenant.id = :tenantId
              AND s.externalSubscriptionId = :externalSubscriptionId
            """)
    Optional<Subscription> findByTenantIdAndExternalSubscriptionIdForUpdate(
            @Param("tenantId") Long tenantId,
            @Param("externalSubscriptionId") String externalSubscriptionId
    );

    Optional<Subscription> findByTenantIdAndExternalPaymentId(Long tenantId, String externalPaymentId);

    @Query("""
            SELECT s FROM Subscription s
            JOIN FETCH s.product
            JOIN FETCH s.user
            WHERE s.tenant.id = :tenantId
            ORDER BY s.user.id ASC, s.id ASC
            """)
    List<Subscription> findDetailedByTenantId(@Param("tenantId") Long tenantId);

    /**
     * Hydrates subscription rows for one page of directory user ids (#561).
     */
    @Query("""
            SELECT s FROM Subscription s
            JOIN FETCH s.product
            JOIN FETCH s.user
            WHERE s.tenant.id = :tenantId
              AND s.user.id in :userIds
            ORDER BY s.user.id ASC, s.id ASC
            """)
    List<Subscription> findDetailedByTenantIdAndUserIdIn(
            @Param("tenantId") Long tenantId,
            @Param("userIds") java.util.Collection<Long> userIds
    );

    /**
     * One page of the tenant's subscriptions of a billing source and status set, newest first
     * (#893). Join-fetches user and product so the caller can map a view outside the transaction.
     */
    @Query("""
            SELECT s FROM Subscription s
            JOIN FETCH s.product
            JOIN FETCH s.user
            WHERE s.tenant.id = :tenantId
              AND s.source = :source
              AND s.status IN :statuses
            ORDER BY s.id DESC
            """)
    List<Subscription> findDetailedByTenantIdAndSource(
            @Param("tenantId") Long tenantId,
            @Param("source") SubscriptionSource source,
            @Param("statuses") java.util.Collection<SubscriptionStatus> statuses,
            Pageable pageable
    );

    @Query("""
            SELECT COUNT(s) FROM Subscription s
            WHERE s.tenant.id = :tenantId
              AND s.source = :source
              AND s.status IN :statuses
            """)
    long countByTenantIdAndSource(
            @Param("tenantId") Long tenantId,
            @Param("source") SubscriptionSource source,
            @Param("statuses") java.util.Collection<SubscriptionStatus> statuses
    );

    @Query("""
            SELECT s FROM Subscription s
            JOIN FETCH s.product
            JOIN FETCH s.user
            WHERE s.id = :id AND s.tenant.id = :tenantId
            """)
    Optional<Subscription> findDetailedByIdAndTenantId(
            @Param("id") Long id,
            @Param("tenantId") Long tenantId
    );

    /**
     * Active subscriptions of one user, with their products, for entitlement resolution.
     *
     * <p>The product's {@code active} flag is catalog visibility — it gates the public product
     * list, granting and checkout — not the grant itself (issue #537). A deactivated product must
     * keep granting to subscribers whose paid subscription is still ACTIVE.</p>
     */
    @Query("""
            SELECT s FROM Subscription s
            JOIN FETCH s.product p
            WHERE s.tenant.id = :tenantId
              AND s.user.id = :userId
              AND s.status = :status
            ORDER BY p.sortOrder ASC, p.id ASC
            """)
    List<Subscription> findActiveWithProducts(
            @Param("tenantId") Long tenantId,
            @Param("userId") Long userId,
            @Param("status") SubscriptionStatus status
    );
}
