package de.pnnit.directwerk.modules.core.analytics;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.core.service.TenantPublicHostResolver;
import de.pnnit.directwerk.modules.digital.entity.AccessPolicy;
import de.pnnit.directwerk.modules.newsletter.access.ArticleFeedAccess;
import de.pnnit.directwerk.modules.newsletter.entity.Article;
import de.pnnit.directwerk.modules.newsletter.feed.ArticleFeed;
import de.pnnit.directwerk.modules.newsletter.service.ArticleViewAnalyticsService;
import de.pnnit.directwerk.modules.newsletter.service.ArticleViewDeliveryFacade;
import de.pnnit.directwerk.modules.newsletter.service.PublicArticleQueryService;
import de.pnnit.directwerk.modules.podcast.entity.Episode;
import de.pnnit.directwerk.modules.podcast.service.EpisodeDownloadAnalyticsService;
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
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Analytics tracking runs with NOT_SUPPORTED; if a caller transaction wraps it, that transaction
 * stays suspended while still holding its pooled connection and the inner lookup needs a second.
 */
class AnalyticsTrackingTransactionBoundaryTest {

    private final PlatformTransactionManager txManager = transactionManager();

    @Test
    void feedFetchTrackingRunsOutsideTransaction() {
        TenantEventTracker tracker = mock(TenantEventTracker.class);
        AtomicBoolean activeAtTracking = new AtomicBoolean();
        when(tracker.track(any(), any(), any(), any(), any(), any(), any())).thenAnswer(invocation -> {
            activeAtTracking.set(TransactionSynchronizationManager.isActualTransactionActive());
            return true;
        });
        FeedFetchAnalyticsService service = transactionalProxy(
                new FeedFetchAnalyticsService(tracker), txManager);

        service.trackFeedFetch(10L, "podcast", "public", "alpha.example.test", "Reader/1.0", null);

        assertThat(activeAtTracking.get()).isFalse();
    }

    @Test
    void articleViewTrackingRunsOutsideTransaction() {
        TenantEventTracker tracker = mock(TenantEventTracker.class);
        AtomicBoolean activeAtTracking = new AtomicBoolean();
        when(tracker.track(any(), any(), any(), any(), any(), any(), any())).thenAnswer(invocation -> {
            activeAtTracking.set(TransactionSynchronizationManager.isActualTransactionActive());
            return true;
        });
        ArticleViewAnalyticsService service = transactionalProxy(
                new ArticleViewAnalyticsService(tracker), txManager);
        Article article = new Article();
        article.setSlug("article-1");
        article.setAccessPolicy(AccessPolicy.FREE);

        service.trackArticleView(10L, article, "public-view", "alpha.example.test", "Reader/1.0", null);

        assertThat(activeAtTracking.get()).isFalse();
    }

    @Test
    void episodeDownloadTrackingRunsOutsideTransaction() {
        TenantEventTracker tracker = mock(TenantEventTracker.class);
        AtomicBoolean activeAtTracking = new AtomicBoolean();
        when(tracker.track(any(), any(), any(), any(), any(), any(), any(), any()))
                .thenAnswer(invocation -> {
                    activeAtTracking.set(TransactionSynchronizationManager.isActualTransactionActive());
                    return true;
                });
        EpisodeDownloadAnalyticsService service = transactionalProxy(
                new EpisodeDownloadAnalyticsService(tracker), txManager);
        Episode episode = new Episode();
        episode.setSlug("episode-1");
        episode.setTitle("Episode 1");
        episode.setAccessPolicy(AccessPolicy.FREE);

        service.trackEpisodeDownload(
                10L, episode, "stream", "alpha.example.test", "Reader/1.0", false, null);

        assertThat(activeAtTracking.get()).isFalse();
    }

    @Test
    void articleDeliveryPublicTrackingRunsOutsideTransaction() {
        AtomicBoolean activeAtTracking = new AtomicBoolean();
        Article article = article();
        PublicArticleQueryService queryService = mock(PublicArticleQueryService.class);
        when(queryService.requirePublishedArticle(10L, "hello-world")).thenReturn(article);
        ArticleViewDeliveryFacade facade = articleDeliveryFacade(queryService, activeAtTracking);

        facade.publicView(10L, "hello-world", "https", "alpha.example.test", 443, "Reader/1.0", null);

        assertThat(activeAtTracking.get()).isFalse();
    }

    @Test
    void articleDeliveryPrivateTrackingRunsOutsideTransaction() {
        AtomicBoolean activeAtTracking = new AtomicBoolean();
        Article article = article();
        PublicArticleQueryService queryService = mock(PublicArticleQueryService.class);
        when(queryService.requirePublishedArticle(10L, "hello-world")).thenReturn(article);
        ArticleFeedAccess feedAccess = mock(ArticleFeedAccess.class);
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        User user = new User();
        user.setId(20L);
        ArticleFeed feed = new ArticleFeed();
        feed.setTenant(tenant);
        feed.setUser(user);
        when(feedAccess.hasArticleAccess(10L, 20L, feed, article)).thenReturn(true);
        ArticleViewDeliveryFacade facade =
                articleDeliveryFacade(queryService, feedAccess, activeAtTracking);

        facade.privateView(feed, "hello-world", "https", "alpha.example.test", 443, "Reader/1.0", null);

        assertThat(activeAtTracking.get()).isFalse();
    }

    private ArticleViewDeliveryFacade articleDeliveryFacade(
            PublicArticleQueryService queryService,
            AtomicBoolean activeAtTracking) {
        return articleDeliveryFacade(queryService, mock(ArticleFeedAccess.class), activeAtTracking);
    }

    private ArticleViewDeliveryFacade articleDeliveryFacade(
            PublicArticleQueryService queryService,
            ArticleFeedAccess feedAccess,
            AtomicBoolean activeAtTracking) {
        ArticleViewAnalyticsService analyticsService = mock(ArticleViewAnalyticsService.class);
        doAnswer(invocation -> {
            activeAtTracking.set(TransactionSynchronizationManager.isActualTransactionActive());
            return null;
        }).when(analyticsService).trackArticleView(any(), any(), any(), any(), any(), any());
        TenantPublicHostResolver hostResolver = mock(TenantPublicHostResolver.class);
        when(hostResolver.resolve(anyLong(), any(), any())).thenReturn("alpha.example.test");
        return transactionalProxy(
                new ArticleViewDeliveryFacade(queryService, feedAccess, analyticsService, hostResolver),
                txManager);
    }

    private static Article article() {
        Article article = new Article();
        article.setSlug("hello-world");
        article.setAccessPolicy(AccessPolicy.FREE);
        return article;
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
