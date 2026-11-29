package de.pnnit.directwerk.modules.subscription.repository;

import de.pnnit.directwerk.modules.subscription.entity.Subscription;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionSource;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus;
import jakarta.persistence.LockModeType;
import java.time.Instant;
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
     * Active rows per billing source for the billing dashboard (#1281). One grouped query
     * replaces materialising the tenant's whole subscription table in Java.
     */
    @Query("""
            SELECT s.source AS source, COUNT(s) AS total
            FROM Subscription s
            WHERE s.tenant.id = :tenantId
              AND s.status = de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus.ACTIVE
              AND (s.endsAt IS NULL OR s.endsAt > :now)
            GROUP BY s.source
            """)
    List<ActiveSourceCount> countActiveBySource(@Param("tenantId") Long tenantId, @Param("now") Instant now);

    @Query("""
            SELECT COUNT(DISTINCT s.user.id)
            FROM Subscription s
            WHERE s.tenant.id = :tenantId
              AND s.status = de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus.ACTIVE
              AND (s.endsAt IS NULL OR s.endsAt > :now)
            """)
    long countDistinctActiveMembers(@Param("tenantId") Long tenantId, @Param("now") Instant now);

    @Query("""
            SELECT COUNT(s)
            FROM Subscription s
            WHERE s.tenant.id = :tenantId
              AND s.startedAt >= :from
              AND s.startedAt < :to
            """)
    long countStartedBetween(
            @Param("tenantId") Long tenantId,
            @Param("from") Instant from,
            @Param("to") Instant to
    );

    @Query("""
            SELECT COUNT(s)
            FROM Subscription s
            WHERE s.tenant.id = :tenantId
              AND s.status = de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus.CANCELED
              AND s.updatedAt >= :from
              AND s.updatedAt < :to
            """)
    long countCanceledBetween(
            @Param("tenantId") Long tenantId,
            @Param("from") Instant from,
            @Param("to") Instant to
    );

    long countByTenantId(Long tenantId);

    long countByTenantIdAndStatus(Long tenantId, SubscriptionStatus status);

    /**
     * Monthly recurring value of currently active Stripe subscriptions, grouped per currency
     * (#1075: minor units never mix). Yearly prices are divided by twelve and rounded to the
     * nearest cent, matching the previous in-Java calculation.
     */
    @Query("""
            SELECT COALESCE(NULLIF(TRIM(p.currency), ''), 'EUR') AS currency,
                   SUM(CASE
                         WHEN p.priceCents IS NULL OR p.priceCents <= 0 THEN 0
                         WHEN p.billingInterval = de.pnnit.directwerk.modules.subscription.entity.BillingInterval.YEAR
                             THEN CAST(ROUND(p.priceCents / 12.0) AS integer)
                         WHEN p.billingInterval = de.pnnit.directwerk.modules.subscription.entity.BillingInterval.MONTH
                             THEN p.priceCents
                         ELSE 0
                       END) AS amountCents
            FROM Subscription s
            JOIN s.product p
            WHERE s.tenant.id = :tenantId
              AND s.status = de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus.ACTIVE
              AND (s.endsAt IS NULL OR s.endsAt > :now)
              AND s.source = de.pnnit.directwerk.modules.subscription.entity.SubscriptionSource.STRIPE
            GROUP BY COALESCE(NULLIF(TRIM(p.currency), ''), 'EUR')
            """)
    List<CurrencyMonthlyTotal> monthlyTotalsByCurrency(
            @Param("tenantId") Long tenantId,
            @Param("now") Instant now
    );

    /**
     * Only the dashboard's membership rows, ordered exactly like the old in-Java sort
     * (status rank, then newest start first) and bounded by the caller's page size.
     */
    @Query("""
            SELECT s FROM Subscription s
            JOIN FETCH s.user
            JOIN FETCH s.product
            WHERE s.tenant.id = :tenantId
            ORDER BY
              CASE
                WHEN s.status = de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus.PAST_DUE THEN 0
                WHEN s.status = de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus.INCOMPLETE THEN 1
                WHEN s.status = de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus.ACTIVE THEN 2
                ELSE 3
              END,
              s.startedAt DESC NULLS LAST,
              s.user.id ASC,
              s.id ASC
            """)
    List<Subscription> findDashboardMemberships(
            @Param("tenantId") Long tenantId,
            Pageable pageable
    );

    /** One row per billing source for currently active subscriptions. */
    interface ActiveSourceCount {
        SubscriptionSource getSource();

        long getTotal();
    }

    /** Monthly recurring value in minor units for one currency. */
    interface CurrencyMonthlyTotal {
        String getCurrency();

        long getAmountCents();
    }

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
