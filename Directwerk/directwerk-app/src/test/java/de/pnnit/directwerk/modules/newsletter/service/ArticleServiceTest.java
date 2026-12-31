package de.pnnit.directwerk.modules.newsletter.service;

import static de.pnnit.directwerk.testsupport.RbacTestFixtures.override;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.core.authorization.ContentEntityType;
import de.pnnit.directwerk.modules.core.audit.PlatformAuditService;
import de.pnnit.directwerk.modules.core.authorization.ContentOperation;
import de.pnnit.directwerk.modules.core.authorization.RestrictionScope;
import de.pnnit.directwerk.modules.core.content.PublicationSort;
import de.pnnit.directwerk.modules.core.entity.Role;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.exception.ContentAccessDeniedException;
import de.pnnit.directwerk.modules.core.repository.MembershipPermissionOverrideRepository;
import de.pnnit.directwerk.modules.core.repository.TenantMembershipRepository;
import de.pnnit.directwerk.modules.core.service.MembershipPermissionService;
import de.pnnit.directwerk.modules.core.exception.ConflictException;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.digital.service.MediaAssetQueryService;
import de.pnnit.directwerk.modules.digital.entity.AccessPolicy;
import de.pnnit.directwerk.modules.digital.entity.AssetStatus;
import de.pnnit.directwerk.modules.digital.entity.AssetType;
import de.pnnit.directwerk.modules.digital.entity.Category;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.modules.digital.exception.MediaAssetNotFoundException;
import de.pnnit.directwerk.modules.digital.service.CategoryService;
import de.pnnit.directwerk.modules.digital.service.HtmlSanitizer;
import de.pnnit.directwerk.modules.newsletter.entity.Article;
import de.pnnit.directwerk.modules.newsletter.entity.ArticleStatus;
import de.pnnit.directwerk.modules.newsletter.entity.NewsletterList;
import de.pnnit.directwerk.modules.newsletter.entity.NewsletterListStatus;
import de.pnnit.directwerk.modules.newsletter.exception.ArticleNotFoundException;
import de.pnnit.directwerk.modules.newsletter.exception.ArticleValidationException;
import de.pnnit.directwerk.modules.newsletter.job.ArticleRssFeedRefreshJobProducer;
import de.pnnit.directwerk.modules.newsletter.repository.ArticleRepository;
import de.pnnit.directwerk.modules.search.SearchIndex;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.LongConsumer;
import org.junit.jupiter.api.AfterEach;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Pageable;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

@ExtendWith(MockitoExtension.class)
class ArticleServiceTest {

    private static final Long TENANT_ID = 10L;
    private static final Long ARTICLE_ID = 7L;

    @Mock
    private ArticleRepository articleRepository;

    @Mock
    private CategoryService categoryService;

    @Mock
    private NewsletterListService newsletterListService;

    @Mock
    private TenantRepository tenantRepository;

    @Mock
    private MediaAssetQueryService mediaAssetQueryApi;

    @Mock
    private ArticleRssFeedRefreshJobProducer articleRssFeedRefreshScheduler;

    @Mock
    private PlatformAuditService platformAuditService;

    @Mock
    private MembershipPermissionOverrideRepository overrideRepository;

    @Mock
    private TenantMembershipRepository tenantMembershipRepository;


    private ArticleService articleService;

    private final HtmlSanitizer htmlSanitizer = new HtmlSanitizer();

    @BeforeEach
    void wireSanitizer() {
        articleService = new ArticleService(
                articleRepository,
                categoryService,
                newsletterListService,
                tenantRepository,
                mediaAssetQueryApi,
                htmlSanitizer,
                articleRssFeedRefreshScheduler,
                new MembershipPermissionService(
                        overrideRepository, tenantMembershipRepository, tenantRepository,
                        platformAuditService),
                org.mockito.Mockito.mock(SearchIndex.class)
        );
        authenticate(5L, Role.EDITOR);
    }

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void listArticlesPassesTrueRowOffsetToRepository() {
        when(articleRepository.findByTenantId(eq(TENANT_ID), any(Pageable.class)))
                .thenReturn(List.of());

        articleService.listArticles(TENANT_ID, 100, 50, PublicationSort.CREATED, false, null);

        ArgumentCaptor<Pageable> pageable = ArgumentCaptor.forClass(Pageable.class);
        verify(articleRepository).findByTenantId(eq(TENANT_ID), pageable.capture());
        assertThat(pageable.getValue().getOffset()).isEqualTo(50);
        assertThat(pageable.getValue().getPageSize()).isEqualTo(100);
        assertThat(pageable.getValue().getSort().getOrderFor("createdAt")).isNotNull();
    }

    @Test
    void listArticlesAppliesRequestedSort() {
        when(articleRepository.findByTenantId(eq(TENANT_ID), any(Pageable.class)))
                .thenReturn(List.of());

        articleService.listArticles(TENANT_ID, 100, 0, PublicationSort.PUBLISHED, false, null);

        ArgumentCaptor<Pageable> pageable = ArgumentCaptor.forClass(Pageable.class);
        verify(articleRepository).findByTenantId(eq(TENANT_ID), pageable.capture());
        assertThat(pageable.getValue().getSort().getOrderFor("publishedAt")).isNotNull();
    }

    @Test
    void listArticlesSearchUsesEscapedQueryAndHydratesInOrder() {
        Article second = new Article();
        second.setId(9L);
        second.setSlug("second");
        second.setTitle("Second");
        Article first = new Article();
        first.setId(7L);
        first.setSlug("first");
        first.setTitle("First");
        when(articleRepository.searchIdsByTenantId(eq(TENANT_ID), eq("50!%"), any(Pageable.class)))
                .thenReturn(List.of(9L, 7L));
        when(articleRepository.findPublicByIds(eq(TENANT_ID), eq(List.of(9L, 7L))))
                .thenReturn(List.of(first, second));

        List<Article> result = articleService.listArticles(
                TENANT_ID, 100, 0, PublicationSort.CREATED, false, "  50%  ");

        assertThat(result).extracting(Article::getSlug).containsExactly("second", "first");
        verify(articleRepository).searchIdsByTenantId(
                eq(TENANT_ID), eq("50!%"), any(Pageable.class));
    }

    @Test
    void createDraftPersistsSanitizedArticle() {
        Tenant tenant = tenant();
        when(articleRepository.existsByTenantIdAndSlug(TENANT_ID, "hello-world")).thenReturn(false);
        when(tenantRepository.getReferenceById(TENANT_ID)).thenReturn(tenant);
        when(categoryService.resolveActiveCategories(eq(TENANT_ID), eq(Set.of()), any())).thenReturn(Set.of());
        AtomicReference<Article> saved = new AtomicReference<>();
        when(articleRepository.save(any(Article.class))).thenAnswer(invocation -> {
            Article article = invocation.getArgument(0);
            article.setId(ARTICLE_ID);
            saved.set(article);
            return article;
        });
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID))
                .thenAnswer(invocation -> Optional.of(saved.get()));

        Article created = articleService.createDraft(
                TENANT_ID,
                "hello-world",
                "Hello World",
                "<script>alert(1)</script><p>Hello</p>",
                "  excerpt  ",
                " SEO text ",
                null,
                null,
                null,
                Set.of()
        );

        assertThat(created.getSlug()).isEqualTo("hello-world");
        assertThat(created.getBody()).isEqualTo("<p>Hello</p>\n");
        assertThat(created.getExcerpt()).isEqualTo("excerpt");
        assertThat(created.getSeoDescription()).isEqualTo("SEO text");
        assertThat(created.getStatus()).isEqualTo(ArticleStatus.DRAFT);
    }

    @Test
    void createImportedDraftDropsAFuturePublishedAt() {
        Tenant tenant = tenant();
        when(articleRepository.existsByTenantIdAndSlug(TENANT_ID, "imported")).thenReturn(false);
        when(tenantRepository.getReferenceById(TENANT_ID)).thenReturn(tenant);
        when(categoryService.resolveActiveCategories(eq(TENANT_ID), eq(Set.of()), any())).thenReturn(Set.of());
        when(articleRepository.save(any(Article.class))).thenAnswer(invocation -> {
            Article article = invocation.getArgument(0);
            article.setId(ARTICLE_ID);
            return article;
        });
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.of(draftArticle()));

        articleService.createImportedDraft(
                TENANT_ID,
                "imported",
                "Imported",
                "<p>body</p>",
                null,
                null,
                AccessPolicy.FREE,
                null,
                Set.of(),
                "a".repeat(64),
                java.time.Instant.now().plusSeconds(3600)
        );

        org.mockito.ArgumentCaptor<Article> captor = org.mockito.ArgumentCaptor.forClass(Article.class);
        org.mockito.Mockito.verify(articleRepository).save(captor.capture());
        assertThat(captor.getValue().getPublishedAt()).isNull();
    }

    @Test
    void createDraftRejectsDuplicateSlug() {
        when(articleRepository.existsByTenantIdAndSlug(TENANT_ID, "hello-world")).thenReturn(true);

        assertThatThrownBy(() -> articleService.createDraft(
                TENANT_ID,
                "hello-world",
                "Hello",
                "Body",
                null,
                null,
                null,
                null,
                null,
                Set.of()
        )).isInstanceOf(ConflictException.class);
    }

    @Test
    void createDraftRejectsOverlongSeoDescription() {
        when(articleRepository.existsByTenantIdAndSlug(TENANT_ID, "hello-world")).thenReturn(false);

        assertThatThrownBy(() -> articleService.createDraft(
                TENANT_ID,
                "hello-world",
                "Hello",
                "Body",
                null,
                "x".repeat(513),
                null,
                null,
                null,
                Set.of()
        )).isInstanceOf(ArticleValidationException.class)
                .hasMessageContaining("seoDescription");
    }

    @Test
    void createDraftRequiresReadyImageHeroAsset() {
        when(articleRepository.existsByTenantIdAndSlug(TENANT_ID, "hello-world")).thenReturn(false);
        MediaAsset audio = mediaAsset(TENANT_ID, AssetType.AUDIO, AssetStatus.READY);
        when(mediaAssetQueryApi.findById(55L)).thenReturn(Optional.of(audio));

        assertThatThrownBy(() -> articleService.createDraft(
                TENANT_ID,
                "hello-world",
                "Hello",
                "Body",
                null,
                null,
                55L,
                null,
                null,
                Set.of()
        )).isInstanceOf(ArticleValidationException.class)
                .hasMessageContaining("READY image");
    }

    @Test
    void createDraftRejectsHeroAssetFromAnotherTenant() {
        when(articleRepository.existsByTenantIdAndSlug(TENANT_ID, "hello-world")).thenReturn(false);
        MediaAsset foreignAsset = mediaAsset(99L, AssetType.IMAGE, AssetStatus.READY);
        when(mediaAssetQueryApi.findById(55L)).thenReturn(Optional.of(foreignAsset));

        assertThatThrownBy(() -> articleService.createDraft(
                TENANT_ID,
                "hello-world",
                "Hello",
                "Body",
                null,
                null,
                55L,
                null,
                null,
                Set.of()
        )).isInstanceOf(MediaAssetNotFoundException.class);
    }

    @Test
    void updateDraftStagesWorkingDraftOnPublishedArticle() {
        Article published = publishedArticle();
        published.setTitle("Live title");
        published.setBody("<p>Live</p>");
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.of(published));
        when(articleRepository.save(published)).thenReturn(published);

        Article updated = articleService.updateDraft(
                TENANT_ID,
                ARTICLE_ID,
                null,
                "New title",
                null,
                null,
                null,
                null,
                null,
                null,
                null
        );

        assertThat(updated.getTitle()).isEqualTo("Live title");
        assertThat(updated.getWorkingDraft()).isNotNull();
        assertThat(updated.getWorkingDraft().get("title")).isEqualTo("New title");
        assertThat(updated.getStatus()).isEqualTo(ArticleStatus.PUBLISHED);
    }

    @Test
    void applyWorkingDraftCopiesOverlayOntoLiveColumns() {
        Article published = publishedArticle();
        published.setTitle("Live title");
        published.setBody("<p>Live</p>");
        published.setWorkingDraft(java.util.Map.of(
                "title", "Draft title",
                "body", "<p>Draft body</p>"));

        articleService.applyWorkingDraft(TENANT_ID, published);

        assertThat(published.getTitle()).isEqualTo("Draft title");
        assertThat(published.getBody()).contains("Draft body");
        assertThat(published.getWorkingDraft()).isNull();
    }

    @Test
    void applyWorkingDraftForUnpublishDropsInactiveTaxonomyAndKeepsLiveSlug() {
        Article published = publishedArticle();
        published.setTitle("Live title");
        published.setSlug("live-slug");
        Category inactive = new Category();
        inactive.setId(42L);
        inactive.setActive(false);
        Category active = new Category();
        active.setId(44L);
        active.setActive(true);
        NewsletterList archived = new NewsletterList();
        archived.setId(43L);
        archived.setStatus(NewsletterListStatus.ARCHIVED);
        NewsletterList activeList = new NewsletterList();
        activeList.setId(45L);
        activeList.setStatus(NewsletterListStatus.ACTIVE);
        published.setWorkingDraft(java.util.Map.of(
                "slug", "claimed-slug",
                "title", "Staged title",
                "categoryIds", List.of(42L, 44L),
                "newsletterListIds", List.of(43L, 45L)));
        when(articleRepository.existsByTenantIdAndSlugAndIdNot(TENANT_ID, "claimed-slug", ARTICLE_ID))
                .thenReturn(true);
        java.util.concurrent.atomic.AtomicReference<LongConsumer> onInactive = new java.util.concurrent.atomic.AtomicReference<>();
        when(categoryService.resolveActiveCategories(eq(TENANT_ID), eq(Set.of(42L, 44L)), any()))
                .thenAnswer(invocation -> {
                    onInactive.set(invocation.getArgument(2));
                    return new LinkedHashSet<>(List.of(inactive, active));
                });
        when(newsletterListService.findList(TENANT_ID, 43L)).thenReturn(Optional.of(archived));
        when(newsletterListService.findList(TENANT_ID, 45L)).thenReturn(Optional.of(activeList));

        articleService.applyWorkingDraftForUnpublish(TENANT_ID, published);

        assertThatCode(() -> onInactive.get().accept(42L)).doesNotThrowAnyException();
        assertThat(published.getTitle()).isEqualTo("Staged title");
        assertThat(published.getSlug()).isEqualTo("live-slug");
        assertThat(published.getCategories()).containsExactly(active);
        assertThat(published.getNewsletterLists()).containsExactly(activeList);
        assertThat(published.getWorkingDraft()).isNull();
    }

    @Test
    void applyWorkingDraftForUnpublishAppliesUnclaimedSlug() {
        Article published = publishedArticle();
        published.setSlug("live-slug");
        published.setWorkingDraft(java.util.Map.of("slug", "fresh-slug"));
        when(articleRepository.existsByTenantIdAndSlugAndIdNot(TENANT_ID, "fresh-slug", ARTICLE_ID))
                .thenReturn(false);

        articleService.applyWorkingDraftForUnpublish(TENANT_ID, published);

        assertThat(published.getSlug()).isEqualTo("fresh-slug");
        assertThat(published.getWorkingDraft()).isNull();
    }

    @Test
    void applyWorkingDraftForUnpublishKeepsLiveHeroWhenDraftHeroIsMissing() {
        Article published = publishedArticle();
        MediaAsset liveHero = mediaAsset(TENANT_ID, AssetType.IMAGE, AssetStatus.READY);
        published.setHeroAsset(liveHero);
        published.setWorkingDraft(java.util.Map.of("heroAssetId", 56L));
        when(mediaAssetQueryApi.findById(56L)).thenReturn(Optional.empty());

        articleService.applyWorkingDraftForUnpublish(TENANT_ID, published);

        assertThat(published.getHeroAsset()).isSameAs(liveHero);
        assertThat(published.getWorkingDraft()).isNull();
    }

    @Test
    void applyWorkingDraftForUnpublishKeepsLiveHeroWhenDraftHeroIsNotReady() {
        Article published = publishedArticle();
        MediaAsset liveHero = mediaAsset(TENANT_ID, AssetType.IMAGE, AssetStatus.READY);
        published.setHeroAsset(liveHero);
        published.setWorkingDraft(java.util.Map.of("heroAssetId", 56L));
        when(mediaAssetQueryApi.findById(56L))
                .thenReturn(Optional.of(mediaAsset(TENANT_ID, AssetType.IMAGE, AssetStatus.ARCHIVED)));

        articleService.applyWorkingDraftForUnpublish(TENANT_ID, published);

        assertThat(published.getHeroAsset()).isSameAs(liveHero);
        assertThat(published.getWorkingDraft()).isNull();
    }

    @Test
    void updateDraftRejectsScheduledArticle() {
        Article scheduled = draftArticle();
        scheduled.setStatus(ArticleStatus.SCHEDULED);
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.of(scheduled));

        assertThatThrownBy(() -> articleService.updateDraft(
                TENANT_ID,
                ARTICLE_ID,
                null,
                "New title",
                null,
                null,
                null,
                null,
                null,
                null,
                null
        )).isInstanceOf(ArticleValidationException.class)
                .hasMessageContaining("DRAFT or PUBLISHED");
    }

    @Test
    void updateDraftCanClearHeroAsset() {
        Article draft = draftArticle();
        draft.setHeroAsset(mediaAsset(TENANT_ID, AssetType.IMAGE, AssetStatus.READY));
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.of(draft));
        when(articleRepository.save(draft)).thenReturn(draft);

        Article updated = articleService.updateDraft(
                TENANT_ID,
                ARTICLE_ID,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                true
        );

        assertThat(updated.getHeroAsset()).isNull();
        verify(articleRepository).save(draft);
    }

    @Test
    void requireArticleThrowsWhenMissing() {
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> articleService.requireArticle(TENANT_ID, ARTICLE_ID))
                .isInstanceOf(ArticleNotFoundException.class);
    }

    @Test
    void deletePublishedArticleDeletesAndRequestsFeedRefresh() {
        Article published = publishedArticle();
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.of(published));

        articleService.deleteArticle(TENANT_ID, ARTICLE_ID);

        verify(articleRepository).delete(published);
        verify(articleRssFeedRefreshScheduler).requestRefreshAfterCommit(TENANT_ID);
    }

    @Test
    void deleteDraftArticleDeletesWithoutFeedRefresh() {
        Article draft = draftArticle();
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.of(draft));

        articleService.deleteArticle(TENANT_ID, ARTICLE_ID);

        verify(articleRepository).delete(draft);
        verify(articleRssFeedRefreshScheduler, never()).requestRefreshAfterCommit(anyLong());
    }

    @Test
    void deleteArticleThrowsWhenMissing() {
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> articleService.deleteArticle(TENANT_ID, ARTICLE_ID))
                .isInstanceOf(ArticleNotFoundException.class);
    }

    @Test
    void bulkDeleteDeletesAllWithSingleRefreshAndDedupesIds() {
        Article published = publishedArticle();
        Article draft = draftArticle();
        draft.setId(8L);
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.of(published));
        when(articleRepository.findByIdAndTenantId(8L, TENANT_ID)).thenReturn(Optional.of(draft));

        List<Long> deleted = articleService.bulkDelete(TENANT_ID, List.of(ARTICLE_ID, 8L, ARTICLE_ID));

        assertThat(deleted).containsExactly(ARTICLE_ID, 8L);
        verify(articleRepository).delete(published);
        verify(articleRepository).delete(draft);
        verify(articleRssFeedRefreshScheduler, times(1)).requestRefreshAfterCommit(TENANT_ID);
    }

    @Test
    void bulkDeleteDraftsOnlySkipsRefresh() {
        Article first = draftArticle();
        Article second = draftArticle();
        second.setId(8L);
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.of(first));
        when(articleRepository.findByIdAndTenantId(8L, TENANT_ID)).thenReturn(Optional.of(second));

        List<Long> deleted = articleService.bulkDelete(TENANT_ID, List.of(ARTICLE_ID, 8L));

        assertThat(deleted).containsExactly(ARTICLE_ID, 8L);
        verify(articleRssFeedRefreshScheduler, never()).requestRefreshAfterCommit(anyLong());
    }

    @Test
    void bulkDeleteFailsFastOnUnknownId() {
        Article draft = draftArticle();
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.of(draft));
        when(articleRepository.findByIdAndTenantId(9L, TENANT_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> articleService.bulkDelete(TENANT_ID, List.of(ARTICLE_ID, 9L)))
                .isInstanceOf(ArticleNotFoundException.class)
                .hasMessageContaining("9");
    }

    private static Tenant tenant() {
        Tenant tenant = new Tenant();
        tenant.setId(TENANT_ID);
        return tenant;
    }

    private static Article draftArticle() {
        Article article = new Article();
        article.setId(ARTICLE_ID);
        article.setTenant(tenant());
        article.setSlug("hello-world");
        article.setTitle("Hello");
        article.setBody("Body");
        article.setStatus(ArticleStatus.DRAFT);
        article.setAccessPolicy(AccessPolicy.FREE);
        return article;
    }

    private static Article publishedArticle() {
        Article article = draftArticle();
        article.setStatus(ArticleStatus.PUBLISHED);
        return article;
    }

    private static MediaAsset mediaAsset(Long tenantId, AssetType type, AssetStatus status) {
        MediaAsset asset = new MediaAsset();
        asset.setId(55L);
        Tenant tenant = new Tenant();
        tenant.setId(tenantId);
        asset.setTenant(tenant);
        asset.setAssetType(type);
        asset.setStatus(status);
        return asset;
    }

    @Test
    void updateDraftDeniedForStrangerWithOwnOnlyRestriction() {
        Article draft = draftArticle();
        draft.setCreatedBy(99L);
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID))
                .thenReturn(Optional.of(draft));
        when(overrideRepository.findByTenantIdAndUserId(TENANT_ID, 5L)).thenReturn(List.of(
                override(ContentEntityType.ARTICLE, ContentOperation.UPDATE, RestrictionScope.OTHERS_ONLY)));
        authenticate(5L, Role.EDITOR);

        assertThatThrownBy(() -> articleService.updateDraft(
                        TENANT_ID, ARTICLE_ID, null, null, null, null, null, null, null, null, null))
                .isInstanceOf(ContentAccessDeniedException.class)
                .extracting(ex -> ((ContentAccessDeniedException) ex).getCode())
                .isEqualTo(ContentAccessDeniedException.NOT_CONTENT_OWNER);
        verify(articleRepository, never()).save(any(Article.class));
    }

    @Test
    void deleteDeniedWithDenyOverrideEvenForOwner() {
        Article draft = draftArticle();
        draft.setCreatedBy(5L);
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID))
                .thenReturn(Optional.of(draft));
        when(overrideRepository.findByTenantIdAndUserId(TENANT_ID, 5L)).thenReturn(List.of(
                override(ContentEntityType.ARTICLE, ContentOperation.DELETE, RestrictionScope.DENY)));
        authenticate(5L, Role.EDITOR);

        assertThatThrownBy(() -> articleService.deleteArticle(TENANT_ID, ARTICLE_ID))
                .isInstanceOf(ContentAccessDeniedException.class);
        verify(articleRepository, never()).delete(any(Article.class));
    }

    @Test
    void createDraftRecordsCreatorFromContext() {
        Tenant tenant = tenant();
        when(articleRepository.existsByTenantIdAndSlug(TENANT_ID, "hello-world")).thenReturn(false);
        when(tenantRepository.getReferenceById(TENANT_ID)).thenReturn(tenant);
        when(categoryService.resolveActiveCategories(eq(TENANT_ID), eq(Set.of()), any())).thenReturn(Set.of());
        when(articleRepository.save(any(Article.class))).thenAnswer(invocation -> {
            Article article = invocation.getArgument(0);
            article.setId(ARTICLE_ID);
            return article;
        });
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID))
                .thenReturn(Optional.of(draftArticle()));
        authenticate(5L, Role.EDITOR);

        articleService.createDraft(
                TENANT_ID, "hello-world", "Hello", "<p>Body</p>", null, null, null,
                AccessPolicy.FREE, 0, Set.of());

        org.mockito.ArgumentCaptor<Article> captor = org.mockito.ArgumentCaptor.forClass(Article.class);
        verify(articleRepository).save(captor.capture());
        assertThat(captor.getValue().getCreatedBy()).isEqualTo(5L);
    }

    private static void authenticate(Long userId, Role... roles) {
        List<SimpleGrantedAuthority> authorities = Arrays.stream(roles)
                .map(role -> new SimpleGrantedAuthority("ROLE_" + role.name()))
                .toList();
        DirectwerkUserPrincipal principal = new DirectwerkUserPrincipal(
                userId, "user@example.com", "hash", TENANT_ID, authorities);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, authorities));
    }

}
