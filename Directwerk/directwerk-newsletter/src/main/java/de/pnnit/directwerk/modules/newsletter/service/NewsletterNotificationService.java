package de.pnnit.directwerk.modules.newsletter.service;

import de.pnnit.directwerk.modules.content.ContentPublishedEvent;
import de.pnnit.directwerk.modules.content.ContentType;
import de.pnnit.directwerk.modules.content.NewsletterNotificationApi;
import de.pnnit.directwerk.modules.core.service.FeedTokenProtector;
import de.pnnit.directwerk.modules.core.util.PublicContentUrlResolver;
import de.pnnit.directwerk.modules.email.EmailJobProducer;
import de.pnnit.directwerk.modules.email.repository.ContentNotificationMarkerRepository;
import de.pnnit.directwerk.modules.email.EmailTemplate;
import de.pnnit.directwerk.modules.email.content.TenantContentBrandingResolver;
import de.pnnit.directwerk.modules.newsletter.entity.Article;
import de.pnnit.directwerk.modules.newsletter.entity.ArticleStatus;
import de.pnnit.directwerk.modules.newsletter.entity.NewsletterSubscription;
import de.pnnit.directwerk.modules.newsletter.repository.ArticleRepository;
import de.pnnit.directwerk.modules.newsletter.repository.NewsletterSubscriptionRepository;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Deep module for article-newsletter delivery.
 *
 * <p>Owns recipient resolution (active lists, deduped by email), unsubscribe
 * scope, unsubscribe URL construction and the email enqueue. Publication code
 * and the queue handler only hand over the {@link ContentPublishedEvent}.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class NewsletterNotificationService implements NewsletterNotificationApi {

    private final ArticleRepository articleRepository;
    private final NewsletterListService newsletterListService;
    private final NewsletterSubscriptionRepository subscriptionRepository;
    private final FeedTokenProtector feedTokenProtector;
    private final PublicContentUrlResolver publicContentUrlResolver;
    private final TenantContentBrandingResolver tenantContentBrandingResolver;
    private final EmailJobProducer emailJobProducer;
    private final ContentNotificationMarkerRepository contentNotificationMarkerRepository;

    @Override
    @Transactional(readOnly = true)
    public long countArticleRecipients(Long tenantId, Long articleId) {
        // Preview only needs a deduped count — do not decrypt unsubscribe tokens.
        return articleRepository.findByIdAndTenantId(articleId, tenantId)
                .map(article -> {
                    // Archived content is gone; drafts and scheduled articles still show the
                    // audience they would reach on publish (#1409 review).
                    if (article.getStatus() == ArticleStatus.ARCHIVED) {
                        return 0L;
                    }
                    Set<Long> listIds = ArticleNewsletterAudience.activeListIds(newsletterListService, tenantId, article);
                    if (listIds.isEmpty()) {
                        return 0L;
                    }
                    return subscriptionRepository.findActiveByTenantIdAndListIdIn(tenantId, listIds).stream()
                            .map(NewsletterSubscription::getEmail)
                            .distinct()
                            .count();
                })
                .orElse(0L);
    }

    @Override
    @Transactional(readOnly = true)
    public boolean hasActiveArticleAudience(Long tenantId, Long articleId) {
        return articleRepository.findByIdAndTenantId(articleId, tenantId)
                .map(article -> !ArticleNewsletterAudience.activeListIds(newsletterListService, tenantId, article).isEmpty())
                .orElse(false);
    }

    @Override
    @Transactional
    public void notifyArticlePublished(ContentPublishedEvent event) {
        Long tenantId = event.tenantId();
        boolean published = articleRepository.findByIdAndTenantId(event.contentId(), tenantId)
                .map(article -> article.getStatus() == ArticleStatus.PUBLISHED)
                .orElse(false);
        if (!published) {
            // The publish claim was stamped before enqueue; clear it so a later republish or a
            // Studio retry can still notify (#1409 review).
            articleRepository.clearEmailNotification(tenantId, event.contentId());
            return;
        }
        List<Recipient> recipients = resolveRecipients(tenantId, event.contentId());
        if (recipients.isEmpty()) {
            log.debug("No newsletter recipients for tenant={} article={}", tenantId, event.contentId());
            // The publish claim was stamped before enqueue; clear it so a later republish or a
            // Studio retry can still notify once there is an audience (#1539).
            articleRepository.clearEmailNotification(tenantId, event.contentId());
            return;
        }
        TenantContentBrandingResolver.BrandingContext branding = tenantContentBrandingResolver.resolve(tenantId);
        String contentUrl = publicContentUrlResolver.contentPageUrl(tenantId, ContentType.ARTICLE, event.slug());
        for (Recipient recipient : recipients) {
            // Re-check per recipient: the fan-out can be long, and an unpublish committing
            // mid-loop must stop the remaining sends (#1409 review).
            if (!articleRepository.existsByIdAndTenantIdAndStatus(
                    event.contentId(), tenantId, ArticleStatus.PUBLISHED)) {
                log.info("Article {} withdrawn during fan-out; stopping", event.contentId());
                // The claim was stamped before enqueue; clear it so a republish can fan out the
                // remaining recipients (per-recipient markers skip those already sent).
                articleRepository.clearEmailNotification(tenantId, event.contentId());
                return;
            }
            // Claim first: exists-then-enqueue-then-claim raced with a second fan-out (#1035).
            // The enclosing transaction rolls the claim back if the enqueue throws.
            if (!contentNotificationMarkerRepository.claimNewsletterRecipient(
                    tenantId, event.contentId(), recipient.email())) {
                continue;
            }
            // Issue #323: the raw unsubscribe token is a capability. Pass it through the queue's
            // protected-token channel (protectForQueue) and let the handler build the URL, instead
            // of persisting the full unsubscribe URL — and with it the raw token — in cleartext in
            // the job payload.
            var job = emailJobProducer.enqueueTokenizedContentNotification(
                    tenantId,
                    recipient.email(),
                    EmailTemplate.NEWSLETTER_ARTICLE_PUBLISHED,
                    variables(event, branding, contentUrl),
                    recipient.rawUnsubscribeToken(),
                    correlationId(event.contentId(), recipient.email())
            );
            if (job == null) {
                throw new IllegalStateException("Email delivery is disabled");
            }
        }
    }

    /**
     * ACTIVE subscriptions on the article's effective ACTIVE lists (draft overlay when
     * present), deduped by email. The unsubscribe token of any one subscription is enough —
     * unsubscribing removes the address from every list in the tenant.
     */
    private List<Recipient> resolveRecipients(Long tenantId, Long articleId) {
        return articleRepository.findByIdAndTenantId(articleId, tenantId)
                .map(article -> {
                    // The job is async: the article may have been unpublished or archived since
                    // it was queued. Do not send a "new post" email for withdrawn content (#1409).
                    if (article.getStatus() != ArticleStatus.PUBLISHED) {
                        return List.<Recipient>of();
                    }
                    Set<Long> listIds = ArticleNewsletterAudience.activeListIds(newsletterListService, tenantId, article);
                    if (listIds.isEmpty()) {
                        return List.<Recipient>of();
                    }
                    List<NewsletterSubscription> rows =
                            subscriptionRepository.findActiveByTenantIdAndListIdIn(tenantId, listIds);
                    Map<String, Recipient> byEmail = new LinkedHashMap<>();
                    for (NewsletterSubscription row : rows) {
                        byEmail.putIfAbsent(
                                row.getEmail(),
                                new Recipient(row.getEmail(), feedTokenProtector.reveal(row.getUnsubscribeTokenProtected()))
                        );
                    }
                    return new ArrayList<>(byEmail.values());
                })
                .orElse(List.of());
    }

    private static Map<String, String> variables(
            ContentPublishedEvent event,
            TenantContentBrandingResolver.BrandingContext branding,
            String contentUrl
    ) {
        Map<String, String> variables = new LinkedHashMap<>();
        variables.put("recipientName", "there");
        variables.put("tenantName", branding.tenantName());
        variables.put("siteTitle", branding.siteTitle());
        variables.put("title", event.title());
        variables.put("excerpt", event.excerpt() == null ? "" : event.excerpt());
        variables.put("contentUrl", contentUrl);
        // unsubscribeUrl is injected at delivery from the protected token (issue #323).
        variables.put("primaryColor", branding.primaryColor());
        return variables;
    }

    private static String correlationId(Long articleId, String email) {
        return "content-notify-article-%d-email-%s".formatted(
                articleId,
                de.pnnit.directwerk.modules.core.util.TokenHashUtil.sha256Hex(email.toLowerCase(Locale.ROOT))
        );
    }

    private record Recipient(String email, String rawUnsubscribeToken) {
    }
}
