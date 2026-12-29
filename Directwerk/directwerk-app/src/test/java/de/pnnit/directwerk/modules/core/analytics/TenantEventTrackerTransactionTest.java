package de.pnnit.directwerk.modules.core.analytics;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

import de.pnnit.directwerk.config.DirectwerkConfig;
import de.pnnit.directwerk.config.DirectwerkProperties;
import de.pnnit.directwerk.modules.core.FeatureModuleKeys;
import de.pnnit.directwerk.modules.core.entity.TenantBranding;
import de.pnnit.directwerk.modules.core.service.ModuleGateService;
import de.pnnit.directwerk.modules.core.service.TenantBrandingService;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseBuilder;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseType;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Proves the tracker proxy suspends the caller transaction so a failed analytics lookup cannot
 * poison the caller's commit (see {@link TenantEventTracker} fail-open contract).
 */
class TenantEventTrackerTransactionTest {

    public static class StubModuleGateService extends ModuleGateService {
        StubModuleGateService() {
            super(null, null);
        }

        @Override
        public Set<String> enabledModuleKeys(Long tenantId) {
            return Set.of(FeatureModuleKeys.ANALYTICS);
        }
    }

    public static class ThrowingModuleGateService extends ModuleGateService {
        ThrowingModuleGateService() {
            super(null, null);
        }

        @Override
        public Set<String> enabledModuleKeys(Long tenantId) {
            throw new IllegalStateException("module lookup failed");
        }
    }

    public static class ThrowingBrandingService extends TenantBrandingService {
        ThrowingBrandingService() {
            super(null, null, null);
        }

        @Override
        public TenantBranding getBranding(Long tenantId) {
            throw new IllegalStateException("branding lookup failed");
        }
    }

    @Test
    void sevenArgTrackFailsOpenWhenBrandingLookupThrowsInsideCallerTransaction() {
        PlatformTransactionManager txManager = transactionManager();
        ModuleGateService moduleGateService = transactionalProxy(new StubModuleGateService(), txManager);
        TenantBrandingService brandingService = transactionalProxy(new ThrowingBrandingService(), txManager);
        TenantEventTracker tracker = tracker(moduleGateService, brandingService);
        TenantEventTracker trackerProxy = transactionalProxy(tracker, txManager);

        AtomicBoolean rollbackOnly = new AtomicBoolean(true);
        Boolean result = new TransactionTemplate(txManager).execute(status -> {
            boolean tracked = trackerProxy.track(
                    10L,
                    "feed-fetch",
                    "/feeds/podcast",
                    "alpha.example.test",
                    Map.of(),
                    "Directwerk-Test/1.0",
                    null);
            rollbackOnly.set(status.isRollbackOnly());
            return tracked;
        });

        assertThat(result).isFalse();
        assertThat(rollbackOnly).isFalse();
    }

    @Test
    void eightArgTrackFailsOpenWhenModuleLookupThrowsInsideCallerTransaction() {
        PlatformTransactionManager txManager = transactionManager();
        ModuleGateService moduleGateService = transactionalProxy(new ThrowingModuleGateService(), txManager);
        TenantBrandingService brandingService = transactionalProxy(new ThrowingBrandingService(), txManager);
        TenantEventTracker tracker = tracker(moduleGateService, brandingService);
        TenantEventTracker trackerProxy = transactionalProxy(tracker, txManager);

        AtomicBoolean rollbackOnly = new AtomicBoolean(true);
        Boolean result = new TransactionTemplate(txManager).execute(status -> {
            boolean tracked = trackerProxy.track(
                    10L,
                    "episode-download",
                    "/episodes/episode-1",
                    "alpha.example.test",
                    Map.of(),
                    "Directwerk-Test/1.0",
                    null,
                    "episode 'episode-1'");
            rollbackOnly.set(status.isRollbackOnly());
            return tracked;
        });

        assertThat(result).isFalse();
        assertThat(rollbackOnly).isFalse();
    }

    private static TenantEventTracker tracker(
            ModuleGateService moduleGateService,
            TenantBrandingService brandingService) {
        return new TenantEventTracker(
                new DirectwerkConfig(new DirectwerkProperties(
                        null, null, null, null, null, null, null,
                        new DirectwerkProperties.Analytics(
                                true, "https://umami.example.test", "Directwerk-Test/1.0", null, null, null, null),
                        null)),
                moduleGateService,
                brandingService,
                mock(UmamiEventClient.class));
    }

    private static PlatformTransactionManager transactionManager() {
        DataSource dataSource = new EmbeddedDatabaseBuilder()
                .setType(EmbeddedDatabaseType.H2)
                .build();
        return new DataSourceTransactionManager(dataSource);
    }

    @SuppressWarnings("unchecked")
    private static <T> T transactionalProxy(T target, PlatformTransactionManager txManager) {
        TransactionInterceptor interceptor = new TransactionInterceptor(
                txManager, new AnnotationTransactionAttributeSource());
        ProxyFactory proxyFactory = new ProxyFactory(target);
        proxyFactory.addAdvice(interceptor);
        return (T) proxyFactory.getProxy();
    }
}
