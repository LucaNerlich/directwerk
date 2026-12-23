package de.pnnit.directwerk.modules.core.service;

import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Serializes tenant membership mutations per tenant with a transaction-scoped advisory lock.
 * The lock is held until the surrounding transaction commits, so the next writer re-reads
 * committed state instead of overwriting a concurrent change from a stale snapshot.
 */
@Component
@RequiredArgsConstructor
public class TenantMembershipLock {

    private static final int MEMBERSHIP_LOCK_NAMESPACE = 0x4D454D42; // "MEMB"

    private final EntityManager entityManager;

    public void acquire(Long tenantId) {
        entityManager.createNativeQuery("SELECT pg_advisory_xact_lock(?, ?)")
                .setParameter(1, MEMBERSHIP_LOCK_NAMESPACE)
                .setParameter(2, tenantId.intValue())
                .getSingleResult();
    }
}
