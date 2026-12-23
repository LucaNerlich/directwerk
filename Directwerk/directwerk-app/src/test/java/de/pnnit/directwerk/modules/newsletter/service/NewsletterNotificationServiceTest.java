package de.pnnit.directwerk.modules.newsletter.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.content.ContentPublishedEvent;
import de.pnnit.directwerk.modules.content.ContentType;
import de.pnnit.directwerk.modules.core.service.FeedTokenProtector;
import de.pnnit.directwerk.modules.core.util.PublicContentUrlResolver;
import de.pnnit.directwerk.modules.core.util.TokenHashUtil;
import de.pnnit.directwerk.modules.email.EmailJobProducer;
import de.pnnit.directwerk.modules.email.EmailTemplate;
import de.pnnit.directwerk.modules.email.repository.ContentNotificationMarkerRepository;
import de.pnnit.directwerk.modules.email.content.TenantContentBrandingResolver;
import de.pnnit.directwerk.modules.content.WorkingDraftMaps;
import de.pnnit.directwerk.modules.newsletter.entity.Article;
import de.pnnit.directwerk.modules.newsletter.entity.ArticleStatus;
import de.pnnit.directwerk.modules.newsletter.entity.NewsletterList;
import de.pnnit.directwerk.modules.newsletter.entity.NewsletterListStatus;
import de.pnnit.directwerk.modules.newsletter.entity.NewsletterSubscription;
import de.pnnit.directwerk.modules.newsletter.repository.ArticleRepository;
import de.pnnit.directwerk.modules.newsletter.repository.NewsletterSubscriptionRepository;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class NewsletterNotificationServiceTest {

    private static final Long TENANT_ID = 10L;
    private static final Long ARTICLE_ID = 7L;

    @Mock
    private ArticleRepository articleRepository;
    @Mock
    private NewsletterListService newsletterListService;
    @Mock
    private NewsletterSubscriptionRepository subscriptionRepository;
    @Mock
    private FeedTokenProtector feedTokenProtector;
    @Mock
    private PublicContentUrlResolver publicContentUrlResolver;
    @Mock
    private TenantContentBrandingResolver tenantContentBrandingResolver;
    @Mock
    private EmailJobProducer emailJobProducer;
    @Mock
    private ContentNotificationMarkerRepository contentNotificationMarkerRepository;

    private NewsletterNotificationService service;

    @BeforeEach
    void setUp() {
        org.mockito.Mockito.lenient().when(articleRepository.existsByIdAndTenantIdAndStatus(
                ARTICLE_ID, TENANT_ID, ArticleStatus.PUBLISHED)).thenReturn(true);
        service = new NewsletterNotificationService(
                articleRepository,
                newsletterListService,
                subscriptionRepository,
                feedTokenProtector,
                publicContentUrlResolver,
                tenantContentBrandingResolver,
                emailJobProducer,
                contentNotificationMarkerRepository
        );
    }

    @Test
    void queriesSubscriptionsOnlyForActiveAttachedLists() {
        Article article = new Article();
        article.setStatus(ArticleStatus.PUBLISHED);
        article.getNewsletterLists().addAll(List.of(
                newsletterList(1L, NewsletterListStatus.ACTIVE),
                newsletterList(2L, NewsletterListStatus.ARCHIVED)
        ));
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.of(article));
        when(subscriptionRepository.findActiveByTenantIdAndListIdIn(TENANT_ID, Set.of(1L))).thenReturn(List.of());

        service.notifyArticlePublished(event());

        verify(subscriptionRepository).findActiveByTenantIdAndListIdIn(TENANT_ID, Set.of(1L));
        verify(emailJobProducer, never()).enqueueContentNotification(any(), any(), any(), any(), any());
    }

    @Test
    void clearsEmailNotificationClaimWhenNoActiveRecipients() {
        Article article = new Article();
        article.setStatus(ArticleStatus.PUBLISHED);
        article.getNewsletterLists().add(newsletterList(1L, NewsletterListStatus.ACTIVE));
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.of(article));
        when(subscriptionRepository.findActiveByTenantIdAndListIdIn(TENANT_ID, Set.of(1L))).thenReturn(List.of());

        service.notifyArticlePublished(event());

        verify(articleRepository).clearEmailNotification(TENANT_ID, ARTICLE_ID);
        verify(emailJobProducer, never()).enqueueTokenizedContentNotification(
                any(), any(), any(), any(), any(), any());
    }

    @Test
    void doesNotFanOutForAWithdrawnArticle() {
        Article article = new Article();
        article.setStatus(ArticleStatus.ARCHIVED);
        article.getNewsletterLists().add(newsletterList(1L, NewsletterListStatus.ACTIVE));
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.of(article));

        service.notifyArticlePublished(event());

        verify(emailJobProducer, never()).enqueueTokenizedContentNotification(any(), any(), any(), any(), any(), any());
        verify(articleRepository).clearEmailNotification(TENANT_ID, ARTICLE_ID);
        org.assertj.core.api.Assertions.assertThat(service.countArticleRecipients(TENANT_ID, ARTICLE_ID)).isZero();
    }

    @Test
    void draftPreviewStillCountsItsAudience() {
        Article article = new Article();
        article.setStatus(ArticleStatus.DRAFT);
        article.getNewsletterLists().add(newsletterList(1L, NewsletterListStatus.ACTIVE));
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.of(article));
        when(subscriptionRepository.findActiveByTenantIdAndListIdIn(TENANT_ID, Set.of(1L)))
                .thenReturn(List.of(subscription("ada@example.com", "enc-ada")));

        org.assertj.core.api.Assertions.assertThat(service.countArticleRecipients(TENANT_ID, ARTICLE_ID))
                .isEqualTo(1L);
    }

    @Test
    void enqueuesOneEmailPerUniqueAddressWithUnsubscribeUrl() {
        Article article = new Article();
        article.setStatus(ArticleStatus.PUBLISHED);
        article.getNewsletterLists().addAll(List.of(
                newsletterList(1L, NewsletterListStatus.ACTIVE),
                newsletterList(2L, NewsletterListStatus.ACTIVE)
        ));
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.of(article));
        when(subscriptionRepository.findActiveByTenantIdAndListIdIn(TENANT_ID, Set.of(1L, 2L))).thenReturn(List.of(
                subscription("ada@example.com", "enc-ada"),
                subscription("ada@example.com", "enc-ada-list2"),
                subscription("grace@example.com", "enc-grace")
        ));
        when(feedTokenProtector.reveal(anyString())).thenAnswer(invocation -> "raw-" + invocation.getArgument(0));
        when(contentNotificationMarkerRepository.claimNewsletterRecipient(eq(TENANT_ID), eq(ARTICLE_ID), anyString()))
                .thenReturn(true);
        when(emailJobProducer.enqueueTokenizedContentNotification(any(), any(), any(), any(), any(), any()))
                .thenReturn(org.mockito.Mockito.mock(de.pnnit.directwerk.modules.queue.QueueJob.class));
        when(tenantContentBrandingResolver.resolve(TENANT_ID))
                .thenReturn(new TenantContentBrandingResolver.BrandingContext("Acme", "Acme Magazine", "#123456"));
        when(publicContentUrlResolver.contentPageUrl(TENANT_ID, ContentType.ARTICLE, "hello-world"))
                .thenReturn("https://tenant.example/de/articles/hello-world");
        service.notifyArticlePublished(event());

        ArgumentCaptor<Map<String, String>> variablesCaptor = ArgumentCaptor.forClass(Map.class);
        ArgumentCaptor<String> tokenCaptor = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> correlationCaptor = ArgumentCaptor.forClass(String.class);
        // Issue #323: the raw unsubscribe token travels as a protected queue token, not embedded
        // in the variables, so the payload never carries the capability in cleartext.
        verify(emailJobProducer).enqueueTokenizedContentNotification(
                eq(TENANT_ID), eq("ada@example.com"), eq(EmailTemplate.NEWSLETTER_ARTICLE_PUBLISHED),
                variablesCaptor.capture(), tokenCaptor.capture(), correlationCaptor.capture()
        );
        verify(emailJobProducer).enqueueTokenizedContentNotification(
                eq(TENANT_ID), eq("grace@example.com"), eq(EmailTemplate.NEWSLETTER_ARTICLE_PUBLISHED),
                any(), any(), any()
        );
        verify(contentNotificationMarkerRepository).claimNewsletterRecipient(TENANT_ID, ARTICLE_ID, "ada@example.com");
        verify(contentNotificationMarkerRepository).claimNewsletterRecipient(TENANT_ID, ARTICLE_ID, "grace@example.com");
        Map<String, String> variables = variablesCaptor.getValue();
        assertThat(variables.get("title")).isEqualTo("Hello world");
        assertThat(variables.get("tenantName")).isEqualTo("Acme");
        assertThat(variables.get("siteTitle")).isEqualTo("Acme Magazine");
        assertThat(variables.get("contentUrl")).isEqualTo("https://tenant.example/de/articles/hello-world");
        assertThat(variables).doesNotContainKey("unsubscribeUrl");
        assertThat(tokenCaptor.getValue()).isEqualTo("raw-enc-ada");
        assertThat(correlationCaptor.getValue()).isEqualTo(
                "content-notify-article-7-email-" + TokenHashUtil.sha256Hex("ada@example.com"));
    }

    @Test
    void aRetriedFanOutSkipsRecipientsAlreadyClaimed() {
        Article article = new Article();
        article.setStatus(ArticleStatus.PUBLISHED);
        article.getNewsletterLists().add(newsletterList(1L, NewsletterListStatus.ACTIVE));
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.of(article));
        when(subscriptionRepository.findActiveByTenantIdAndListIdIn(TENANT_ID, Set.of(1L))).thenReturn(List.of(
                subscription("ada@example.com", "enc-ada"),
                subscription("grace@example.com", "enc-grace")
        ));
        when(feedTokenProtector.reveal(anyString())).thenAnswer(invocation -> "raw-" + invocation.getArgument(0));
        when(tenantContentBrandingResolver.resolve(TENANT_ID))
                .thenReturn(new TenantContentBrandingResolver.BrandingContext("Acme", "Acme Magazine", "#123456"));
        when(publicContentUrlResolver.contentPageUrl(TENANT_ID, ContentType.ARTICLE, "hello-world"))
                .thenReturn("https://tenant.example/de/articles/hello-world");
        // The first run already claimed Ada; the retry must skip her and still reach Grace.
        when(contentNotificationMarkerRepository.claimNewsletterRecipient(TENANT_ID, ARTICLE_ID, "ada@example.com"))
                .thenReturn(false);
        when(contentNotificationMarkerRepository.claimNewsletterRecipient(TENANT_ID, ARTICLE_ID, "grace@example.com"))
                .thenReturn(true);
        when(emailJobProducer.enqueueTokenizedContentNotification(any(), any(), any(), any(), any(), any()))
                .thenReturn(org.mockito.Mockito.mock(de.pnnit.directwerk.modules.queue.QueueJob.class));

        service.notifyArticlePublished(event());

        verify(emailJobProducer, never()).enqueueTokenizedContentNotification(
                any(), eq("ada@example.com"), any(), any(), any(), any());
        verify(emailJobProducer).enqueueTokenizedContentNotification(
                any(), eq("grace@example.com"), any(), any(), any(), any());
        verify(contentNotificationMarkerRepository)
                .claimNewsletterRecipient(TENANT_ID, ARTICLE_ID, "ada@example.com");
        verify(contentNotificationMarkerRepository)
                .claimNewsletterRecipient(TENANT_ID, ARTICLE_ID, "grace@example.com");
    }

    @Test
    void nullEnqueueThrowsAfterClaiming() {
        Article article = new Article();
        article.setStatus(ArticleStatus.PUBLISHED);
        article.getNewsletterLists().add(newsletterList(1L, NewsletterListStatus.ACTIVE));
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.of(article));
        when(subscriptionRepository.findActiveByTenantIdAndListIdIn(TENANT_ID, Set.of(1L))).thenReturn(List.of(
                subscription("ada@example.com", "enc-ada")
        ));
        when(feedTokenProtector.reveal(anyString())).thenReturn("raw-enc-ada");
        when(tenantContentBrandingResolver.resolve(TENANT_ID))
                .thenReturn(new TenantContentBrandingResolver.BrandingContext("Acme", "Acme Magazine", "#123456"));
        when(publicContentUrlResolver.contentPageUrl(TENANT_ID, ContentType.ARTICLE, "hello-world"))
                .thenReturn("https://tenant.example/de/articles/hello-world");
        when(contentNotificationMarkerRepository.claimNewsletterRecipient(TENANT_ID, ARTICLE_ID, "ada@example.com"))
                .thenReturn(true);
        when(emailJobProducer.enqueueTokenizedContentNotification(any(), any(), any(), any(), any(), any()))
                .thenReturn(null);

        org.assertj.core.api.Assertions.assertThatThrownBy(() -> service.notifyArticlePublished(event()))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Email delivery is disabled");

        // Claim-first: the transaction rolls the marker back when the enqueue throws.
        verify(contentNotificationMarkerRepository)
                .claimNewsletterRecipient(TENANT_ID, ARTICLE_ID, "ada@example.com");
    }

    @Test
    void noActiveListsMeansNoEnqueue() {
        Article article = new Article();
        article.setStatus(ArticleStatus.PUBLISHED);
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.of(article));

        service.notifyArticlePublished(event());

        verify(emailJobProducer, never()).enqueueContentNotification(any(), any(), any(), any(), any());
    }

    @Test
    void draftOverlayClearingListsYieldsEmptyAudienceDespiteLiveJoins() {
        Article article = new Article();
        article.setStatus(ArticleStatus.PUBLISHED);
        article.getNewsletterLists().add(newsletterList(1L, NewsletterListStatus.ACTIVE));
        Map<String, Object> draft = new HashMap<>();
        WorkingDraftMaps.putLongList(draft, WorkingDraftMaps.NEWSLETTER_LIST_IDS, List.of());
        article.setWorkingDraft(draft);
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.of(article));

        assertThat(service.countArticleRecipients(TENANT_ID, ARTICLE_ID)).isZero();
        assertThat(service.hasActiveArticleAudience(TENANT_ID, ARTICLE_ID)).isFalse();
        service.notifyArticlePublished(event());

        verify(subscriptionRepository, never()).findActiveByTenantIdAndListIdIn(any(), any());
        verify(emailJobProducer, never()).enqueueTokenizedContentNotification(
                any(), any(), any(), any(), any(), any());
    }

    @Test
    void draftOverlayAttachedListsAreUsedWithoutRepublish() {
        Article article = new Article();
        article.setStatus(ArticleStatus.PUBLISHED);
        // Live joins empty; draft attaches list 9.
        Map<String, Object> draft = new HashMap<>();
        WorkingDraftMaps.putLongList(draft, WorkingDraftMaps.NEWSLETTER_LIST_IDS, List.of(9L));
        article.setWorkingDraft(draft);
        when(articleRepository.findByIdAndTenantId(ARTICLE_ID, TENANT_ID)).thenReturn(Optional.of(article));
        when(newsletterListService.findList(TENANT_ID, 9L))
                .thenReturn(Optional.of(newsletterList(9L, NewsletterListStatus.ACTIVE)));
        when(subscriptionRepository.findActiveByTenantIdAndListIdIn(TENANT_ID, Set.of(9L))).thenReturn(List.of(
                subscription("draft@example.com", "enc-draft")
        ));
        when(feedTokenProtector.reveal(anyString())).thenReturn("raw-enc-draft");
        when(contentNotificationMarkerRepository.claimNewsletterRecipient(TENANT_ID, ARTICLE_ID, "draft@example.com"))
                .thenReturn(true);
        when(tenantContentBrandingResolver.resolve(TENANT_ID))
                .thenReturn(new TenantContentBrandingResolver.BrandingContext("Acme", "Acme Magazine", "#123456"));
        when(publicContentUrlResolver.contentPageUrl(TENANT_ID, ContentType.ARTICLE, "hello-world"))
                .thenReturn("https://tenant.example/de/articles/hello-world");
        when(emailJobProducer.enqueueTokenizedContentNotification(any(), any(), any(), any(), any(), any()))
                .thenReturn(org.mockito.Mockito.mock(de.pnnit.directwerk.modules.queue.QueueJob.class));

        assertThat(service.hasActiveArticleAudience(TENANT_ID, ARTICLE_ID)).isTrue();
        assertThat(service.countArticleRecipients(TENANT_ID, ARTICLE_ID)).isEqualTo(1L);
        service.notifyArticlePublished(event());

        verify(emailJobProducer).enqueueTokenizedContentNotification(
                eq(TENANT_ID), eq("draft@example.com"), eq(EmailTemplate.NEWSLETTER_ARTICLE_PUBLISHED),
                any(), any(), any());
    }

    private static ContentPublishedEvent event() {
        return new ContentPublishedEvent(
                TENANT_ID,
                ContentType.ARTICLE,
                ARTICLE_ID,
                "Hello world",
                "An excerpt",
                "hello-world",
                "FREE"
        );
    }

    private static NewsletterList newsletterList(Long id, NewsletterListStatus status) {
        NewsletterList list = new NewsletterList();
        list.setId(id);
        list.setStatus(status);
        return list;
    }

    private static NewsletterSubscription subscription(String email, String protectedToken) {
        NewsletterSubscription subscription = new NewsletterSubscription();
        subscription.setEmail(email);
        subscription.setUnsubscribeTokenProtected(protectedToken);
        return subscription;
    }
}
