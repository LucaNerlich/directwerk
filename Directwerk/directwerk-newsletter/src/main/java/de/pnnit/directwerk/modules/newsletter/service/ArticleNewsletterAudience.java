package de.pnnit.directwerk.modules.newsletter.service;

import de.pnnit.directwerk.modules.content.WorkingDraftMaps;
import de.pnnit.directwerk.modules.newsletter.entity.Article;
import de.pnnit.directwerk.modules.newsletter.entity.NewsletterList;
import de.pnnit.directwerk.modules.newsletter.entity.NewsletterListStatus;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Resolves the newsletter-list id set Studio shows for an article: draft overlay when the
 * published working draft carries {@link WorkingDraftMaps#NEWSLETTER_LIST_IDS}, else live joins.
 */
final class ArticleNewsletterAudience {

    private ArticleNewsletterAudience() {
    }

    static boolean hasDraftListOverlay(Article article) {
        Map<String, Object> draft = article.getWorkingDraft();
        return WorkingDraftMaps.isPresent(draft)
                && WorkingDraftMaps.containsKey(draft, WorkingDraftMaps.NEWSLETTER_LIST_IDS);
    }

    static Set<Long> effectiveListIds(Article article) {
        if (hasDraftListOverlay(article)) {
            return new LinkedHashSet<>(WorkingDraftMaps.getLongList(
                    article.getWorkingDraft(), WorkingDraftMaps.NEWSLETTER_LIST_IDS));
        }
        return article.getNewsletterLists().stream()
                .map(NewsletterList::getId)
                .collect(Collectors.toCollection(LinkedHashSet::new));
    }

    /**
     * Effective list ids filtered to ACTIVE lists. Unknown or non-ACTIVE draft ids are skipped
     * (same fail-soft as live ARCHIVED filters). Shared by publish-time audience checks and
     * notification fan-out so the two cannot drift.
     */
    static Set<Long> activeListIds(
            NewsletterListService newsletterListService, Long tenantId, Article article) {
        Set<Long> effectiveIds = effectiveListIds(article);
        if (effectiveIds.isEmpty()) {
            return Set.of();
        }
        if (!hasDraftListOverlay(article)) {
            return article.getNewsletterLists().stream()
                    .filter(list -> list.getStatus() == NewsletterListStatus.ACTIVE)
                    .map(NewsletterList::getId)
                    .collect(Collectors.toCollection(LinkedHashSet::new));
        }
        Set<Long> active = new LinkedHashSet<>();
        for (Long listId : effectiveIds) {
            newsletterListService.findList(tenantId, listId)
                    .filter(list -> list.getStatus() == NewsletterListStatus.ACTIVE)
                    .ifPresent(list -> active.add(list.getId()));
        }
        return active;
    }
}
