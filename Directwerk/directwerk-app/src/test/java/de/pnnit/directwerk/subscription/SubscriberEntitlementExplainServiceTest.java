package de.pnnit.directwerk.subscription;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.core.entity.MembershipStatus;
import de.pnnit.directwerk.modules.core.entity.TenantMembership;
import de.pnnit.directwerk.modules.core.repository.TenantMembershipRepository;
import de.pnnit.directwerk.modules.podcast.entity.Episode;
import de.pnnit.directwerk.modules.podcast.entity.EpisodeStatus;
import de.pnnit.directwerk.modules.podcast.entity.PodcastSeries;
import de.pnnit.directwerk.modules.podcast.entity.SeriesStatus;
import de.pnnit.directwerk.modules.podcast.repository.EpisodeRepository;
import de.pnnit.directwerk.modules.subscription.service.EntitlementService;
import de.pnnit.directwerk.modules.subscription.service.EntitlementService.AccessExplanation;
import de.pnnit.directwerk.modules.subscription.service.EntitlementService.AccessReason;
import de.pnnit.directwerk.modules.subscription.service.EntitlementService.AccessSummary;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class SubscriberEntitlementExplainServiceTest {

    private static final Long TENANT_ID = 5L;
    private static final Long USER_ID = 9L;
    private static final Long EPISODE_ID = 11L;

    @Mock
    private TenantMembershipRepository tenantMembershipRepository;

    @Mock
    private EntitlementService entitlementService;

    @Mock
    private EpisodeRepository episodeRepository;

    @Mock
    private de.pnnit.directwerk.modules.newsletter.repository.ArticleRepository articleRepository;

    private SubscriberEntitlementExplainService service;

    @BeforeEach
    void setUp() {
        service = new SubscriberEntitlementExplainService(
                tenantMembershipRepository, entitlementService, episodeRepository, articleRepository);
        when(tenantMembershipRepository.findByTenantIdAndUserId(TENANT_ID, USER_ID))
                .thenReturn(Optional.of(membership()));
        when(entitlementService.resolveAccess(TENANT_ID, USER_ID))
                .thenReturn(new AccessSummary(List.of(), null, List.of()));
    }

    @Test
    void aPublishedEpisodeInAPublishedSeriesIsExplained() {
        Episode episode = episode(EpisodeStatus.PUBLISHED, SeriesStatus.PUBLISHED);
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID))
                .thenReturn(Optional.of(episode));
        when(entitlementService.explainAccess(any(), any(), any()))
                .thenReturn(new AccessExplanation(true, AccessReason.FREE, List.of()));

        var view = service.explain(TENANT_ID, USER_ID, EPISODE_ID, null).orElseThrow();

        assertThat(view.check().allowed()).isTrue();
        assertThat(view.check().reason()).isEqualTo("FREE");
    }

    @Test
    void aDraftSeriesReturnsSeriesNotPublished() {
        Episode episode = episode(EpisodeStatus.PUBLISHED, SeriesStatus.DRAFT);
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID))
                .thenReturn(Optional.of(episode));

        var view = service.explain(TENANT_ID, USER_ID, EPISODE_ID, null).orElseThrow();

        assertThat(view.check().allowed()).isFalse();
        assertThat(view.check().reason()).isEqualTo("SERIES_NOT_PUBLISHED");
    }

    @Test
    void aDraftEpisodeReturnsNotPublished() {
        Episode episode = episode(EpisodeStatus.DRAFT, SeriesStatus.PUBLISHED);
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID))
                .thenReturn(Optional.of(episode));

        var view = service.explain(TENANT_ID, USER_ID, EPISODE_ID, null).orElseThrow();

        assertThat(view.check().allowed()).isFalse();
        assertThat(view.check().reason()).isEqualTo("NOT_PUBLISHED");
    }

    private static Episode episode(EpisodeStatus status, SeriesStatus seriesStatus) {
        PodcastSeries series = new PodcastSeries();
        series.setId(3L);
        series.setStatus(seriesStatus);
        Episode episode = new Episode();
        episode.setId(EPISODE_ID);
        episode.setTitle("Episode");
        episode.setSlug("episode");
        episode.setStatus(status);
        episode.setSeries(series);
        return episode;
    }

    private static TenantMembership membership() {
        TenantMembership membership = new TenantMembership();
        membership.setStatus(MembershipStatus.ACTIVE);
        return membership;
    }
}
