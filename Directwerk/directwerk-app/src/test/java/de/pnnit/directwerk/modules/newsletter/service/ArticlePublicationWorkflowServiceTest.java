package de.pnnit.directwerk.modules.newsletter.service;

import static de.pnnit.directwerk.testsupport.RbacTestFixtures.override;
import de.pnnit.directwerk.modules.core.notification.SubscriberNotificationGate;
import de.pnnit.directwerk.modules.core.audit.PlatformAuditService;
import de.pnnit.directwerk.modules.core.authorization.ContentEntityType;
import de.pnnit.directwerk.modules.core.authorization.ContentOperation;
import de.pnnit.directwerk.modules.core.authorization.RestrictionScope;
import de.pnnit.directwerk.modules.core.entity.Role;
import de.pnnit.directwerk.modules.core.exception.ContentAccessDeniedException;
import de.pnnit.directwerk.modules.core.repository.MembershipPermissionOverrideRepository;
import de.pnnit.directwerk.modules.core.repository.TenantMembershipRepository;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.core.service.MembershipPermissionService;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.config.DirectwerkConfig;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.content.ContentPublishedEvent;
import de.pnnit.directwerk.modules.content.ContentPublishedNotifier;
import de.pnnit.directwerk.modules.content.ContentType;
import de.pnnit.directwerk.modules.core.service.ModuleGateService;
import de.pnnit.directwerk.modules.core.service.ScheduledPublicationExecutor;
import de.pnnit.directwerk.modules.digital.entity.AccessPolicy;
import de.pnnit.directwerk.modules.newsletter.entity.Article;
import de.pnnit.directwerk.modules.newsletter.entity.ArticleStatus;
import de.pnnit.directwerk.modules.newsletter.entity.NewsletterList;
import de.pnnit.directwerk.modules.newsletter.entity.NewsletterListStatus;
import de.pnnit.directwerk.modules.newsletter.exception.ArticleNotFoundException;
import de.pnnit.directwerk.modules.newsletter.exception.ArticleValidationException;
import de.pnnit.directwerk.modules.newsletter.job.ArticleRssFeedRefreshJobProducer;
import de.pnnit.directwerk.modules.content.InvalidPublicationTransitionException;
import de.pnnit.directwerk.modules.newsletter.repository.ArticleRepository;
import de.pnnit.directwerk.modules.search.SearchIndex;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

@ExtendWith(MockitoExtension.class)
class ArticlePublicationWorkflowServiceTest {

    @Mock
    private ArticleRepository articleRepository;

    @Mock
    private ArticleService articleService;

    @Mock
    private ModuleGateService moduleGateService;

    @Mock
    private ContentPublishedNotifier contentPublishedNotifier;

    @Mock
    private DirectwerkConfig directwerkConfig;

    private ArticlePublicationWorkflowService articlePublicationWorkflowService;

    @Mock
    private SubscriberNotificationGate notificationGate;

    @Mock
    private ArticleRssFeedRefreshJobProducer articleRssFeedRefreshScheduler;

    @Mock
    private SearchIndex searchIndex;

    @Mock
    private ObjectProvider<ArticlePublicationWorkflowService> selfProvider;

    @Mock
    private PlatformAuditService platformAuditService;

    @Mock
    private MembershipPermissionOverrideRepository overrideRepository;

    @Mock
    private TenantMembershipRepository tenantMembershipRepository;

    @Mock
    private TenantRepository tenantRepository;


    private ScheduledPublicationExecutor scheduledPublicationExecutor;

    @BeforeEach
    void setUp() {
        scheduledPublicationExecutor = new ScheduledPublicationExecutor(moduleGateService);
        articlePublicationWorkflowService = new ArticlePublicationWorkflowService(
                articleRepository,
                articleService,
                new de.pnnit.directwerk.modules.digital.service.HtmlSanitizer(),
                scheduledPublicationExecutor,
                contentPublishedNotifier,
                notificationGate,
                articleRssFeedRefreshScheduler,
                selfProvider,
                new MembershipPermissionService(
                        overrideRepository, tenantMembershipRepository, tenantRepository,
                        platformAuditService),
                searchIndex
        );
        lenient().when(notificationGate.enabled(anyLong(), any(), anyLong())).thenReturn(true);
        lenient().when(selfProvider.getObject()).thenReturn(articlePublicationWorkflowService);
        lenient().when(articleRepository.save(any(Article.class))).thenAnswer(invocation -> invocation.getArgument(0));
        lenient().when(articleService.hasActiveNewsletterAudience(anyLong(), any(Article.class)))
                .thenAnswer(invocation -> {
                    Article article = invocation.getArgument(1);
                    return article.getNewsletterLists().stream()
                            .anyMatch(list -> list.getStatus() == NewsletterListStatus.ACTIVE);
                });
        SecurityContextHolder.clearContext();
        authenticate(5L, Role.EDITOR);
    }

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void publishIndexesTheArticleAndUnpublishDeletesIt() {
        Article article = draftArticle();
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);

        articlePublicationWorkflowService.publish(10L, 7L, false, null);
        articlePublicationWorkflowService.unpublish(10L, 7L);

        verify(searchIndex).sync(argThat(draft ->
                "article".equals(draft.kind())
                        && draft.sourceId() == 7L
                        && "/articles/hello-world".equals(draft.hrefPath())
                        && "FREE".equals(draft.access())));
        verify(searchIndex).remove(10L, "article", 7L);
    }

    @Test
    void publishDraftArticleSetsPublishedState() {
        Article article = draftArticle();
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);

        Article published = articlePublicationWorkflowService.publish(10L, 7L, false, null);

        assertThat(published.getStatus()).isEqualTo(ArticleStatus.PUBLISHED);
        assertThat(published.getPublishedAt()).isNotNull();
        assertThat(published.getBody()).contains("<p>Hello world</p>");
        verify(articleRssFeedRefreshScheduler).requestRefreshAfterCommit(10L);
    }

    @Test
    void publishWithBackdatedPublishedAt() {
        Instant backdated = Instant.parse("2020-06-01T12:00:00Z");
        Article article = draftArticle();
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);

        Article published = articlePublicationWorkflowService.publish(10L, 7L, false, backdated);

        assertThat(published.getPublishedAt()).isEqualTo(backdated);
    }

    @Test
    void publishRejectsFuturePublishedAt() {
        Article article = draftArticle();
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);

        assertThatThrownBy(() -> articlePublicationWorkflowService.publish(
                10L,
                7L,
                false,
                Instant.parse("2099-01-01T00:00:00Z")
        ))
                .isInstanceOf(InvalidPublicationTransitionException.class)
                .hasMessageContaining("publishedAt");
    }

    @Test
    void publishRequiresBody() {
        Article article = draftArticle();
        article.setBody("");
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);

        assertThatThrownBy(() -> articlePublicationWorkflowService.publish(10L, 7L, false, null))
                .isInstanceOf(ArticleValidationException.class)
                .hasMessageContaining("body");
    }

    @Test
    void publishWithNotifySubscribersEnqueuesNotificationOnFirstPublish() {
        Article article = draftArticle();
        article.getNewsletterLists().add(newsletterList(1L));
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);
        // notificationGate mock is stubbed lenient() in setUp; email/EMAIL_NOTIFY gates live there now.
        when(articleRepository.claimEmailNotification(eq(10L), eq(7L), any())).thenReturn(1);

        articlePublicationWorkflowService.publish(10L, 7L, true, null);

        verify(contentPublishedNotifier).notifyContentPublished(new ContentPublishedEvent(
                10L,
                ContentType.ARTICLE,
                7L,
                "Hello world",
                "Hello world",
                "hello-world",
                "FREE"
        ));
    }

    @Test
    void paidArticleNotificationUsesOnlyTheAuthorExcerpt() {
        // #1392: a short paid article with no excerpt leaked its body text into the email.
        Article article = draftArticle();
        article.setAccessPolicy(AccessPolicy.PAID);
        article.setExcerpt(null);
        article.setBody("<p>Short paid body</p>");
        article.getNewsletterLists().add(newsletterList(1L));
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);
        when(articleRepository.claimEmailNotification(eq(10L), eq(7L), any())).thenReturn(1);

        articlePublicationWorkflowService.publish(10L, 7L, true, null);

        org.mockito.ArgumentCaptor<ContentPublishedEvent> event =
                org.mockito.ArgumentCaptor.forClass(ContentPublishedEvent.class);
        verify(contentPublishedNotifier).notifyContentPublished(event.capture());
        assertThat(event.getValue().excerpt()).isEmpty();
    }

    @Test
    void paidArticleNotificationKeepsTheAuthorExcerpt() {
        Article article = draftArticle();
        article.setAccessPolicy(AccessPolicy.PAID);
        article.setExcerpt("Teaser only");
        article.setBody("<p>Short paid body</p>");
        article.getNewsletterLists().add(newsletterList(1L));
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);
        when(articleRepository.claimEmailNotification(eq(10L), eq(7L), any())).thenReturn(1);

        articlePublicationWorkflowService.publish(10L, 7L, true, null);

        org.mockito.ArgumentCaptor<ContentPublishedEvent> event =
                org.mockito.ArgumentCaptor.forClass(ContentPublishedEvent.class);
        verify(contentPublishedNotifier).notifyContentPublished(event.capture());
        assertThat(event.getValue().excerpt()).isEqualTo("Teaser only");
    }

    @Test
    void publishWithNotifySubscribersSkipsWhenAlreadyNotified() {
        Article article = draftArticle();
        article.getNewsletterLists().add(newsletterList(1L));
        article.setEmailNotifiedAt(Instant.parse("2026-01-01T00:00:00Z"));
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);
        // notificationGate mock is stubbed lenient() in setUp; email/EMAIL_NOTIFY gates live there now.
        when(articleRepository.claimEmailNotification(eq(10L), eq(7L), any())).thenReturn(0);

        articlePublicationWorkflowService.publish(10L, 7L, true, null);

        verify(contentPublishedNotifier, org.mockito.Mockito.never()).notifyContentPublished(any());
    }

    @Test
    void publishWithNotifySubscribersSkipsWhenNoNewsletterLists() {
        Article article = draftArticle();
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);

        articlePublicationWorkflowService.publish(10L, 7L, true, null);

        verify(contentPublishedNotifier, org.mockito.Mockito.never()).notifyContentPublished(any());
        verify(articleRepository, never()).claimEmailNotification(anyLong(), anyLong(), any());
    }

    @Test
    void publishWithNotifySubscribersSkipsWhenOnlyArchivedLists() {
        Article article = draftArticle();
        NewsletterList archived = newsletterList(1L);
        archived.setStatus(NewsletterListStatus.ARCHIVED);
        article.getNewsletterLists().add(archived);
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);

        articlePublicationWorkflowService.publish(10L, 7L, true, null);

        verify(contentPublishedNotifier, org.mockito.Mockito.never()).notifyContentPublished(any());
        verify(articleRepository, never()).claimEmailNotification(anyLong(), anyLong(), any());
    }

    @Test
    void unpublishRequiresPublishedState() {
        Article article = draftArticle();
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);

        assertThatThrownBy(() -> articlePublicationWorkflowService.unpublish(10L, 7L))
                .isInstanceOf(InvalidPublicationTransitionException.class);
    }

    @Test
    void unpublishRefreshesRssFeed() {
        Article article = draftArticle();
        article.setStatus(ArticleStatus.PUBLISHED);
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);

        Article unpublished = articlePublicationWorkflowService.unpublish(10L, 7L);

        assertThat(unpublished.getStatus()).isEqualTo(ArticleStatus.DRAFT);
        verify(articleRssFeedRefreshScheduler).requestRefreshAfterCommit(10L);
    }

    @Test
    void archiveRefreshesRssFeed() {
        Article article = draftArticle();
        article.setStatus(ArticleStatus.PUBLISHED);
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);

        Article archived = articlePublicationWorkflowService.archive(10L, 7L);

        assertThat(archived.getStatus()).isEqualTo(ArticleStatus.ARCHIVED);
        verify(articleRssFeedRefreshScheduler).requestRefreshAfterCommit(10L);
    }

    @Test
    void publishScheduledArticleSkipsWhenNoLongerScheduled() {
        Article article = draftArticle();
        article.setStatus(ArticleStatus.DRAFT);
        when(articleRepository.findByIdAndTenantIdForUpdate(7L, 10L)).thenReturn(java.util.Optional.of(article));

        articlePublicationWorkflowService.publishScheduledArticle(10L, 7L);

        assertThat(article.getStatus()).isEqualTo(ArticleStatus.DRAFT);
        verify(articleRepository, org.mockito.Mockito.never()).save(any());
    }

    @Test
    void publishScheduledArticleSkipsWhenPublishIsDeniedForCreator() {
        Article article = draftArticle();
        article.setStatus(ArticleStatus.SCHEDULED);
        article.setScheduledAt(Instant.now().minusSeconds(60));
        article.setCreatedBy(5L);
        when(articleRepository.findByIdAndTenantIdForUpdate(7L, 10L)).thenReturn(java.util.Optional.of(article));
        when(overrideRepository.findByTenantIdAndUserId(10L, 5L)).thenReturn(List.of(
                override(ContentEntityType.ARTICLE, ContentOperation.PUBLISH, RestrictionScope.DENY)));

        articlePublicationWorkflowService.publishScheduledArticle(10L, 7L);

        assertThat(article.getStatus()).isEqualTo(ArticleStatus.SCHEDULED);
        verify(articleRepository, never()).save(any());
    }

    @Test
    void unarchiveRestoresDraftAndClearsPublishedAt() {
        Article article = draftArticle();
        article.setStatus(ArticleStatus.ARCHIVED);
        article.setPublishedAt(Instant.parse("2026-01-01T00:00:00Z"));
        article.setScheduledAt(Instant.parse("2026-01-02T00:00:00Z"));
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);

        Article restored = articlePublicationWorkflowService.unarchive(10L, 7L);

        assertThat(restored.getStatus()).isEqualTo(ArticleStatus.DRAFT);
        assertThat(restored.getPublishedAt()).isNull();
        assertThat(restored.getScheduledAt()).isNull();
    }

    @Test
    void unarchiveRequiresArchivedState() {
        Article article = draftArticle();
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);

        assertThatThrownBy(() -> articlePublicationWorkflowService.unarchive(10L, 7L))
                .isInstanceOf(InvalidPublicationTransitionException.class);
    }

    private static NewsletterList newsletterList(Long id) {
        NewsletterList list = new NewsletterList();
        list.setId(id);
        list.setStatus(NewsletterListStatus.ACTIVE);
        return list;
    }

    private static Article draftArticle() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);

        Article article = new Article();
        article.setId(7L);
        article.setTenant(tenant);
        article.setSlug("hello-world");
        article.setTitle("Hello world");
        article.setBody("<p>Hello world</p>");
        article.setAccessPolicy(AccessPolicy.FREE);
        article.setStatus(ArticleStatus.DRAFT);
        return article;
    }

    @Test
    void publishDeniedForStrangerWithOwnOnlyRestriction() {
        Article article = draftArticle();
        article.setCreatedBy(99L);
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);
        when(overrideRepository.findByTenantIdAndUserId(10L, 5L)).thenReturn(List.of(
                override(ContentEntityType.ARTICLE, ContentOperation.PUBLISH, RestrictionScope.OTHERS_ONLY)));
        authenticate(5L, Role.EDITOR);

        assertThatThrownBy(() -> articlePublicationWorkflowService.publish(10L, 7L, false, null))
                .isInstanceOf(ContentAccessDeniedException.class)
                .extracting(ex -> ((ContentAccessDeniedException) ex).getCode())
                .isEqualTo(ContentAccessDeniedException.NOT_CONTENT_OWNER);
        verify(articleRepository, never()).save(any(Article.class));
    }

    @Test
    void publishAllowedForOwnerWithOwnOnlyRestriction() {
        Article article = draftArticle();
        article.setCreatedBy(5L);
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);
        when(overrideRepository.findByTenantIdAndUserId(10L, 5L)).thenReturn(List.of(
                override(ContentEntityType.ARTICLE, ContentOperation.PUBLISH, RestrictionScope.OTHERS_ONLY)));
        authenticate(5L, Role.EDITOR);

        Article published = articlePublicationWorkflowService.publish(10L, 7L, false, null);

        assertThat(published.getStatus()).isEqualTo(ArticleStatus.PUBLISHED);
    }

    @Test
    void bulkPublishPublishesAllWithSingleRefreshAndDedupesIds() {
        Article first = draftArticle();
        Article second = draftArticle();
        second.setId(8L);
        when(articleService.requireArticle(10L, 7L)).thenReturn(first);
        when(articleService.requireArticle(10L, 8L)).thenReturn(second);

        List<Article> published = articlePublicationWorkflowService.bulkPublish(
                10L, List.of(7L, 8L, 7L), false, null);

        assertThat(published).hasSize(2);
        assertThat(published).allMatch(article -> article.getStatus() == ArticleStatus.PUBLISHED);
        verify(articleRssFeedRefreshScheduler, times(1)).requestRefreshAfterCommit(10L);
    }

    @Test
    void bulkPublishFailsFastOnUnknownId() {
        Article first = draftArticle();
        when(articleService.requireArticle(10L, 7L)).thenReturn(first);
        when(articleService.requireArticle(10L, 8L)).thenThrow(new ArticleNotFoundException(8L));

        assertThatThrownBy(() -> articlePublicationWorkflowService.bulkPublish(
                10L, List.of(7L, 8L), false, null))
                .isInstanceOf(ArticleNotFoundException.class)
                .hasMessageContaining("8");
    }

    @Test
    void bulkUnpublishUnpublishesAllWithSingleRefresh() {
        Article first = draftArticle();
        first.setStatus(ArticleStatus.PUBLISHED);
        Article second = draftArticle();
        second.setId(8L);
        second.setStatus(ArticleStatus.PUBLISHED);
        when(articleService.requireArticle(10L, 7L)).thenReturn(first);
        when(articleService.requireArticle(10L, 8L)).thenReturn(second);

        List<Article> unpublished = articlePublicationWorkflowService.bulkUnpublish(10L, List.of(7L, 8L));

        assertThat(unpublished).hasSize(2);
        assertThat(unpublished).allMatch(article -> article.getStatus() == ArticleStatus.DRAFT);
        verify(articleRssFeedRefreshScheduler, times(1)).requestRefreshAfterCommit(10L);
    }

    @Test
    void overPublishAppliesWorkingDraftAndClearsIt() {
        Article article = draftArticle();
        article.setStatus(ArticleStatus.PUBLISHED);
        article.setPublishedAt(Instant.parse("2026-01-01T00:00:00Z"));
        article.setWorkingDraft(java.util.Map.of(
                "title", "Draft title",
                "body", "<p>Draft body</p>"));
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);
        org.mockito.Mockito.doAnswer(invocation -> {
            Article target = invocation.getArgument(1);
            target.setTitle("Draft title");
            target.setBody("<p>Draft body</p>");
            target.setWorkingDraft(null);
            return null;
        }).when(articleService).applyWorkingDraft(eq(10L), eq(article));

        Article published = articlePublicationWorkflowService.publish(10L, 7L, false, null);

        assertThat(published.getStatus()).isEqualTo(ArticleStatus.PUBLISHED);
        assertThat(published.getTitle()).isEqualTo("Draft title");
        assertThat(published.getWorkingDraft()).isNull();
        verify(articleService).applyWorkingDraft(10L, article);
        verify(articleRssFeedRefreshScheduler).requestRefreshAfterCommit(10L);
    }

    @Test
    void publishPublishedWithoutWorkingDraftFails() {
        Article article = draftArticle();
        article.setStatus(ArticleStatus.PUBLISHED);
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);

        assertThatThrownBy(() -> articlePublicationWorkflowService.publish(10L, 7L, false, null))
                .isInstanceOf(InvalidPublicationTransitionException.class)
                .hasMessageContaining("working draft");
    }

    @Test
    void unpublishAppliesWorkingDraftBeforeReturningToDraft() {
        Article article = draftArticle();
        article.setStatus(ArticleStatus.PUBLISHED);
        article.setPublishedAt(Instant.parse("2026-01-01T00:00:00Z"));
        article.setWorkingDraft(java.util.Map.of("title", "Staged title"));
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);
        org.mockito.Mockito.doAnswer(invocation -> {
            Article target = invocation.getArgument(1);
            target.setTitle("Staged title");
            target.setWorkingDraft(null);
            return null;
        }).when(articleService).applyWorkingDraftForUnpublish(eq(10L), eq(article));

        Article unpublished = articlePublicationWorkflowService.unpublish(10L, 7L);

        assertThat(unpublished.getStatus()).isEqualTo(ArticleStatus.DRAFT);
        assertThat(unpublished.getTitle()).isEqualTo("Staged title");
        assertThat(unpublished.getWorkingDraft()).isNull();
        verify(articleService).applyWorkingDraftForUnpublish(10L, article);
    }

    @Test
    void archiveRejectsWhenWorkingDraftPresent() {
        Article article = draftArticle();
        article.setStatus(ArticleStatus.PUBLISHED);
        article.setWorkingDraft(java.util.Map.of("title", "Staged"));
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);

        assertThatThrownBy(() -> articlePublicationWorkflowService.archive(10L, 7L))
                .isInstanceOf(InvalidPublicationTransitionException.class)
                .hasMessageContaining("working draft");
    }

    @Test
    void discardWorkingDraftClearsOverlay() {
        Article article = draftArticle();
        article.setStatus(ArticleStatus.PUBLISHED);
        article.setWorkingDraft(java.util.Map.of("title", "Staged"));
        when(articleService.requireArticle(10L, 7L)).thenReturn(article);

        Article cleared = articlePublicationWorkflowService.discardWorkingDraft(10L, 7L);

        assertThat(cleared.getWorkingDraft()).isNull();
        assertThat(cleared.getStatus()).isEqualTo(ArticleStatus.PUBLISHED);
        assertThat(cleared.getTitle()).isEqualTo("Hello world");
    }

    private static void authenticate(Long userId, Role... roles) {        List<SimpleGrantedAuthority> authorities = Arrays.stream(roles)
                .map(role -> new SimpleGrantedAuthority("ROLE_" + role.name()))
                .toList();
        DirectwerkUserPrincipal principal = new DirectwerkUserPrincipal(
                userId, "user@example.com", "hash", 10L, authorities);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, authorities));
    }

}
