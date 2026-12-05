package de.pnnit.directwerk.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

import de.pnnit.directwerk.controller.auth.MeArticleFeedController;
import de.pnnit.directwerk.controller.auth.MeFeedController;
import de.pnnit.directwerk.controller.newsletter.ArticleImportController;
import de.pnnit.directwerk.controller.podcast.EpisodeController;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.LongStream;
import org.junit.jupiter.api.Test;

/** Issue #1423: taxonomy id collections must reject more than BulkIdsRequest.MAX_IDS entries. */
class TaxonomyIdBoundsTest {

    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    private static List<Long> tooManyIds() {
        return LongStream.rangeClosed(1, 101).boxed().toList();
    }

    @Test
    void customFeedRecordsRejectMoreThanTheBound() {
        var feed = new MeFeedController.CreateCustomFeedRequest("Feed", tooManyIds());
        var articleFeed = new MeArticleFeedController.CreateCustomFeedRequest("Feed", tooManyIds());

        assertThat(validator.validate(feed)).extracting(v -> v.getPropertyPath().toString())
                .contains("formatIds");
        assertThat(validator.validate(articleFeed)).extracting(v -> v.getPropertyPath().toString())
                .contains("categoryIds");
    }

    @Test
    void articleBulkImportRejectsMoreThanTheBound() {
        var request = new ArticleImportController.BulkImportRequest(
                "https://feed.test/rss", Set.copyOf(tooManyIds()), null, null, null, null);

        assertThat(validator.validate(request)).extracting(v -> v.getPropertyPath().toString())
                .contains("categoryIds");
    }

    @Test
    void episodeCreateRejectsMoreThanTheBound() {
        var request = new EpisodeController.CreateEpisodeRequest(
                1L, null, "slug", "Title", null, null, null, null, null, null,
                Set.copyOf(tooManyIds()), Set.copyOf(tooManyIds()));

        assertThat(validator.validate(request).stream()
                .map(v -> v.getPropertyPath().toString())
                .collect(Collectors.toSet()))
                .contains("formatIds", "categoryIds");
    }

    @Test
    void feedPreviewRequestParamsRejectMoreThanTheBound() throws Exception {
        var executables = validator.forExecutables();
        var podcast = MeFeedController.class.getDeclaredMethod("previewFormats", DirectwerkUserPrincipal.class, List.class);
        var articles = MeArticleFeedController.class.getDeclaredMethod("previewCategories", DirectwerkUserPrincipal.class, List.class);

        assertThat(executables.validateParameters(
                mock(MeFeedController.class), podcast, new Object[] {null, tooManyIds()}))
                .anyMatch(v -> v.getPropertyPath().toString().contains("formatIds"));
        assertThat(executables.validateParameters(
                mock(MeArticleFeedController.class), articles, new Object[] {null, tooManyIds()}))
                .anyMatch(v -> v.getPropertyPath().toString().contains("categoryIds"));
    }
}
