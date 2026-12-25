package de.pnnit.directwerk.modules.newsletter.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.content.WorkingDraftMaps;
import de.pnnit.directwerk.modules.newsletter.entity.Article;
import de.pnnit.directwerk.modules.newsletter.entity.NewsletterList;
import de.pnnit.directwerk.modules.newsletter.entity.NewsletterListStatus;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class ArticleNewsletterAudienceTest {

    private static final Long TENANT_ID = 10L;

    @Mock
    private NewsletterListService newsletterListService;

    @Test
    void activeListIdsFiltersLiveJoinsToActiveLists() {
        Article article = new Article();
        article.getNewsletterLists().addAll(List.of(
                list(1L, NewsletterListStatus.ACTIVE),
                list(2L, NewsletterListStatus.ARCHIVED)));

        assertThat(ArticleNewsletterAudience.activeListIds(newsletterListService, TENANT_ID, article))
                .containsExactly(1L);
    }

    @Test
    void activeListIdsUsesDraftOverlayAndSkipsUnknownOrInactiveLists() {
        Article article = new Article();
        article.getNewsletterLists().add(list(1L, NewsletterListStatus.ACTIVE));
        Map<String, Object> draft = new HashMap<>();
        WorkingDraftMaps.putLongList(draft, WorkingDraftMaps.NEWSLETTER_LIST_IDS, List.of(3L, 4L, 5L));
        article.setWorkingDraft(draft);
        when(newsletterListService.findList(TENANT_ID, 3L))
                .thenReturn(Optional.of(list(3L, NewsletterListStatus.ACTIVE)));
        when(newsletterListService.findList(TENANT_ID, 4L))
                .thenReturn(Optional.of(list(4L, NewsletterListStatus.ARCHIVED)));
        when(newsletterListService.findList(TENANT_ID, 5L)).thenReturn(Optional.empty());

        assertThat(ArticleNewsletterAudience.activeListIds(newsletterListService, TENANT_ID, article))
                .isEqualTo(Set.of(3L));
    }

    private static NewsletterList list(Long id, NewsletterListStatus status) {
        NewsletterList list = new NewsletterList();
        list.setId(id);
        list.setStatus(status);
        return list;
    }
}
