package de.pnnit.directwerk.modules.core.service;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class TenantMembershipLockTest {

    @Mock
    private EntityManager entityManager;

    @Mock
    private Query lockQuery;

    @InjectMocks
    private TenantMembershipLock lock;

    @Test
    void acquiresPerTenantTransactionScopedAdvisoryLock() {
        when(entityManager.createNativeQuery("SELECT pg_advisory_xact_lock(?, ?)")).thenReturn(lockQuery);
        when(lockQuery.setParameter(anyInt(), any())).thenReturn(lockQuery);
        when(lockQuery.getSingleResult()).thenReturn(new Object());

        lock.acquire(42L);

        verify(lockQuery).setParameter(1, 0x4D454D42);
        verify(lockQuery).setParameter(2, 42);
        verify(lockQuery).getSingleResult();
    }
}
