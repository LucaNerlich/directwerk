package de.pnnit.directwerk.modules.podcast.service;

import static de.pnnit.directwerk.testsupport.RbacTestFixtures.override;
import de.pnnit.directwerk.modules.core.notification.SubscriberNotificationGate;
import de.pnnit.directwerk.modules.core.audit.PlatformAuditService;
import de.pnnit.directwerk.modules.core.service.MembershipPermissionService;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.content.ContentPublishedEvent;
import de.pnnit.directwerk.modules.content.ContentPublishedNotifier;
import de.pnnit.directwerk.modules.content.ContentType;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantStatus;
import de.pnnit.directwerk.modules.core.service.ModuleGateService;
import de.pnnit.directwerk.modules.core.service.ScheduledPublicationExecutor;
import de.pnnit.directwerk.modules.core.authorization.ContentEntityType;
import de.pnnit.directwerk.modules.core.authorization.ContentOperation;
import de.pnnit.directwerk.modules.core.authorization.RestrictionScope;
import de.pnnit.directwerk.modules.core.entity.Role;
import de.pnnit.directwerk.modules.core.exception.ContentAccessDeniedException;
import de.pnnit.directwerk.modules.core.repository.MembershipPermissionOverrideRepository;
import de.pnnit.directwerk.modules.core.repository.TenantMembershipRepository;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.digital.service.EpisodeMediaService;
import de.pnnit.directwerk.modules.digital.entity.AssetScope;
import de.pnnit.directwerk.modules.digital.entity.AssetStatus;
import de.pnnit.directwerk.modules.digital.entity.AssetType;
import de.pnnit.directwerk.modules.digital.entity.AssetVisibility;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.modules.digital.entity.AccessPolicy;
import de.pnnit.directwerk.modules.podcast.entity.Episode;
import de.pnnit.directwerk.modules.podcast.entity.EpisodeStatus;
import de.pnnit.directwerk.modules.podcast.entity.Format;
import de.pnnit.directwerk.modules.podcast.entity.PodcastSeries;
import de.pnnit.directwerk.modules.podcast.entity.SeriesStatus;
import de.pnnit.directwerk.modules.podcast.exception.EpisodeNotFoundException;
import de.pnnit.directwerk.modules.podcast.exception.EpisodeValidationException;
import de.pnnit.directwerk.modules.podcast.job.RssFeedRefreshJobProducer;
import de.pnnit.directwerk.modules.content.InvalidPublicationTransitionException;
import de.pnnit.directwerk.modules.digital.service.HtmlSanitizer;
import de.pnnit.directwerk.modules.podcast.repository.EpisodeRepository;
import de.pnnit.directwerk.modules.podcast.repository.FormatRepository;
import de.pnnit.directwerk.modules.podcast.repository.PodcastSeriesRepository;
import de.pnnit.directwerk.modules.search.SearchIndex;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.beans.factory.ObjectProvider;

@ExtendWith(MockitoExtension.class)
class PublicationWorkflowServiceTest {

    @Mock
    private EpisodeRepository episodeRepository;

    @Mock
    private PodcastSeriesRepository podcastSeriesRepository;

    @Mock
    private FormatRepository formatRepository;

    @Mock
    private EpisodeService episodeService;

    @Mock
    private FormatService formatService;

    @Mock
    private EpisodeMediaService episodeMediaApi;

    @Mock
    private ModuleGateService moduleGateService;

    @Mock
    private ContentPublishedNotifier contentPublishedNotifier;

    @Mock
    private RssFeedRefreshJobProducer rssFeedRefreshScheduler;

    private PublicationWorkflowService publicationWorkflowService;

    @Mock
    private SubscriberNotificationGate notificationGate;

    @Mock
    private ObjectProvider<PublicationWorkflowService> selfProvider;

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
        publicationWorkflowService = new PublicationWorkflowService(
                episodeRepository,
                podcastSeriesRepository,
                formatRepository,
                episodeService,
                formatService,
                episodeMediaApi,
                new HtmlSanitizer(),
                scheduledPublicationExecutor,
                contentPublishedNotifier,
                notificationGate,
                rssFeedRefreshScheduler,
                selfProvider,
                new MembershipPermissionService(
                        overrideRepository, tenantMembershipRepository, tenantRepository,
                        platformAuditService),
                org.mockito.Mockito.mock(SearchIndex.class)
        );
        lenient().when(notificationGate.enabled(anyLong(), any(), anyLong())).thenReturn(true);
        lenient().when(selfProvider.getObject()).thenReturn(publicationWorkflowService);
        lenient().when(episodeRepository.save(any(Episode.class))).thenAnswer(invocation -> invocation.getArgument(0));
        SecurityContextHolder.clearContext();
        authenticate(5L, Role.EDITOR);
    }

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void publishWithNotifySubscribersEnqueuesContentPublishedEvent() {
        Episode episode = draftEpisode();
        episode.getFormats().add(activeFormat());
        MediaAsset privateAudio = audio(99L, AssetVisibility.PRIVATE, AssetScope.CONTENT, "alpha/private/audio/ep.mp3");
        MediaAsset publicAudio = audio(99L, AssetVisibility.PUBLIC, AssetScope.TENANT_PUBLIC, "alpha/public/audio/ep.mp3");

        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);
        when(formatService.hasActiveFormats(10L)).thenReturn(true);
        when(episodeMediaApi.requireReadyAudio(99L)).thenReturn(privateAudio);
        when(episodeMediaApi.promoteToPublic(99L)).thenReturn(publicAudio);
        when(episodeRepository.claimEmailNotification(eq(10L), eq(55L), any())).thenReturn(1);

        publicationWorkflowService.publish(10L, 55L, true, null);

        verify(contentPublishedNotifier).notifyContentPublished(new ContentPublishedEvent(
                10L,
                ContentType.EPISODE,
                55L,
                "Episode 1",
                "Show notes",
                "episode-1",
                "FREE"
        ));
    }

    @Test
    void publishFreeEpisodePromotesReadyAudioToPublic() {
        Episode episode = draftEpisode();
        episode.getFormats().add(activeFormat());
        MediaAsset privateAudio = audio(99L, AssetVisibility.PRIVATE, AssetScope.CONTENT, "alpha/private/audio/ep.mp3");
        MediaAsset publicAudio = audio(99L, AssetVisibility.PUBLIC, AssetScope.TENANT_PUBLIC, "alpha/public/audio/ep.mp3");

        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);
        when(formatService.hasActiveFormats(10L)).thenReturn(true);
        when(episodeMediaApi.requireReadyAudio(99L)).thenReturn(privateAudio);
        when(episodeMediaApi.promoteToPublic(99L)).thenReturn(publicAudio);

        Episode published = publicationWorkflowService.publish(10L, 55L, false, null);

        assertThat(published.getStatus()).isEqualTo(EpisodeStatus.PUBLISHED);
        assertThat(published.getPublishedAt()).isNotNull();
        assertThat(published.getScheduledAt()).isNull();
        assertThat(published.getDescription()).contains("<p>Show notes</p>");
        assertThat(published.getAudioAsset().getVisibility()).isEqualTo(AssetVisibility.PUBLIC);
        verify(episodeMediaApi).attachEpisode(99L, 55L);
        verify(episodeMediaApi).promoteToPublic(99L);
        verify(rssFeedRefreshScheduler).requestRefreshAfterCommit(10L);
    }

    @Test
    void publishPreservesImportedPublishedAt() {
        Instant importedAt = Instant.parse("2020-01-15T10:00:00Z");
        Episode episode = draftEpisode();
        episode.setPublishedAt(importedAt);
        episode.getFormats().add(activeFormat());
        MediaAsset privateAudio = audio(99L, AssetVisibility.PRIVATE, AssetScope.CONTENT, "alpha/private/audio/ep.mp3");
        MediaAsset publicAudio = audio(99L, AssetVisibility.PUBLIC, AssetScope.TENANT_PUBLIC, "alpha/public/audio/ep.mp3");

        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);
        when(formatService.hasActiveFormats(10L)).thenReturn(true);
        when(episodeMediaApi.requireReadyAudio(99L)).thenReturn(privateAudio);
        when(episodeMediaApi.promoteToPublic(99L)).thenReturn(publicAudio);

        Episode published = publicationWorkflowService.publish(10L, 55L, false, null);

        assertThat(published.getPublishedAt()).isEqualTo(importedAt);
    }

    @Test
    void publishWithExplicitBackdatedPublishedAt() {
        Instant backdated = Instant.parse("2019-03-20T08:30:00Z");
        Episode episode = draftEpisode();
        episode.setPublishedAt(Instant.parse("2020-01-15T10:00:00Z"));
        episode.getFormats().add(activeFormat());
        MediaAsset privateAudio = audio(99L, AssetVisibility.PRIVATE, AssetScope.CONTENT, "alpha/private/audio/ep.mp3");
        MediaAsset publicAudio = audio(99L, AssetVisibility.PUBLIC, AssetScope.TENANT_PUBLIC, "alpha/public/audio/ep.mp3");

        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);
        when(formatService.hasActiveFormats(10L)).thenReturn(true);
        when(episodeMediaApi.requireReadyAudio(99L)).thenReturn(privateAudio);
        when(episodeMediaApi.promoteToPublic(99L)).thenReturn(publicAudio);

        Episode published = publicationWorkflowService.publish(10L, 55L, false, backdated);

        assertThat(published.getPublishedAt()).isEqualTo(backdated);
    }

    @Test
    void publishRejectsFuturePublishedAt() {
        Episode episode = draftEpisode();
        episode.getFormats().add(activeFormat());
        MediaAsset privateAudio = audio(99L, AssetVisibility.PRIVATE, AssetScope.CONTENT, "alpha/private/audio/ep.mp3");

        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);
        when(formatService.hasActiveFormats(10L)).thenReturn(true);
        when(episodeMediaApi.requireReadyAudio(99L)).thenReturn(privateAudio);

        assertThatThrownBy(() -> publicationWorkflowService.publish(
                10L,
                55L,
                false,
                Instant.parse("2099-01-01T00:00:00Z")
        ))
                .isInstanceOf(InvalidPublicationTransitionException.class)
                .hasMessageContaining("publishedAt");
    }

    @Test
    void publishPaidEpisodeKeepsAudioPrivate() {
        Episode episode = draftEpisode();
        episode.setAccessPolicy(AccessPolicy.PAID);
        MediaAsset privateAudio = audio(99L, AssetVisibility.PRIVATE, AssetScope.CONTENT, "alpha/private/audio/ep.mp3");

        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);
        when(formatService.hasActiveFormats(10L)).thenReturn(false);
        when(episodeMediaApi.requireReadyAudio(99L)).thenReturn(privateAudio);

        Episode published = publicationWorkflowService.publish(10L, 55L, false, null);

        assertThat(published.getStatus()).isEqualTo(EpisodeStatus.PUBLISHED);
        assertThat(published.getAudioAsset().getVisibility()).isEqualTo(AssetVisibility.PRIVATE);
        verify(episodeMediaApi).attachEpisode(99L, 55L);
        verify(episodeMediaApi, never()).promoteToPublic(99L);
    }

    @Test
    void overPublishFreeToPaidDemotesPublicAudio() {
        Episode episode = draftEpisode();
        episode.setStatus(EpisodeStatus.PUBLISHED);
        episode.setPublishedAt(Instant.parse("2026-01-01T00:00:00Z"));
        episode.setAccessPolicy(AccessPolicy.PAID);
        episode.setWorkingDraft(java.util.Map.of("accessPolicy", "PAID"));
        MediaAsset publicAudio = audio(99L, AssetVisibility.PUBLIC, AssetScope.TENANT_PUBLIC, "alpha/public/audio/ep.mp3");
        MediaAsset privateAudio = audio(99L, AssetVisibility.PRIVATE, AssetScope.CONTENT, "alpha/private/audio/ep.mp3");
        episode.setAudioAsset(publicAudio);

        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);
        when(formatService.hasActiveFormats(10L)).thenReturn(false);
        when(episodeMediaApi.requireReadyAudio(99L)).thenReturn(publicAudio);
        when(episodeMediaApi.demoteToPrivate(99L)).thenReturn(privateAudio);
        org.mockito.Mockito.doAnswer(invocation -> {
            Episode target = invocation.getArgument(1);
            target.setAccessPolicy(AccessPolicy.PAID);
            target.setWorkingDraft(null);
            return null;
        }).when(episodeService).applyWorkingDraft(eq(10L), eq(episode));

        Episode published = publicationWorkflowService.publish(10L, 55L, false, null);

        assertThat(published.getStatus()).isEqualTo(EpisodeStatus.PUBLISHED);
        assertThat(published.getAccessPolicy()).isEqualTo(AccessPolicy.PAID);
        assertThat(published.getAudioAsset().getVisibility()).isEqualTo(AssetVisibility.PRIVATE);
        verify(episodeMediaApi).demoteToPrivate(99L);
        verify(episodeMediaApi, never()).promoteToPublic(any());
    }

    @Test
    void publishRequiresFormatWhenTenantHasActiveFormats() {
        Episode episode = draftEpisode();
        MediaAsset privateAudio = audio(99L, AssetVisibility.PRIVATE, AssetScope.CONTENT, "alpha/private/audio/ep.mp3");

        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);
        when(episodeMediaApi.requireReadyAudio(99L)).thenReturn(privateAudio);
        when(formatService.hasActiveFormats(10L)).thenReturn(true);

        assertThatThrownBy(() -> publicationWorkflowService.publish(10L, 55L, false, null))
                .isInstanceOf(EpisodeValidationException.class)
                .hasMessageContaining("format");
    }

    @Test
    void publishRejectsInactiveAssignedFormat() {
        Episode episode = draftEpisode();
        Format inactiveFormat = activeFormat();
        inactiveFormat.setActive(false);
        episode.getFormats().add(inactiveFormat);
        MediaAsset privateAudio = audio(99L, AssetVisibility.PRIVATE, AssetScope.CONTENT, "alpha/private/audio/ep.mp3");

        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);
        when(episodeMediaApi.requireReadyAudio(99L)).thenReturn(privateAudio);
        when(formatService.hasActiveFormats(10L)).thenReturn(false);

        assertThatThrownBy(() -> publicationWorkflowService.publish(10L, 55L, false, null))
                .isInstanceOf(EpisodeValidationException.class)
                .hasMessageContaining("format");
    }

    @Test
    void publishAllowsBlankDescription() {
        Episode episode = draftEpisode();
        episode.setDescription(null);

        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);
        when(formatService.hasActiveFormats(10L)).thenReturn(false);
        MediaAsset privateAudio = audio(99L, AssetVisibility.PRIVATE, AssetScope.CONTENT, "alpha/private/audio/ep.mp3");
        when(episodeMediaApi.requireReadyAudio(99L)).thenReturn(privateAudio);

        Episode published = publicationWorkflowService.publish(10L, 55L, false, null);

        assertThat(published.getStatus()).isEqualTo(EpisodeStatus.PUBLISHED);
        assertThat(published.getDescription()).isEmpty();
    }

    @Test
    void scheduleAndCancelScheduleMoveBetweenDraftAndScheduled() {
        Episode episode = draftEpisode();
        Instant future = Instant.now().plusSeconds(3600);

        when(episodeRepository.findByIdAndTenantIdForUpdate(55L, 10L)).thenReturn(java.util.Optional.of(episode));
        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);

        Episode scheduled = publicationWorkflowService.schedule(10L, 55L, future, false);

        assertThat(scheduled.getStatus()).isEqualTo(EpisodeStatus.SCHEDULED);
        assertThat(scheduled.getScheduledAt()).isEqualTo(future);

        Episode canceled = publicationWorkflowService.cancelSchedule(10L, 55L);

        assertThat(canceled.getStatus()).isEqualTo(EpisodeStatus.DRAFT);
        assertThat(canceled.getScheduledAt()).isNull();
    }

    @Test
    void unpublishAppliesWorkingDraftForUnpublishBeforeReturningToDraft() {
        Episode episode = draftEpisode();
        episode.setStatus(EpisodeStatus.PUBLISHED);
        episode.setPublishedAt(Instant.parse("2026-01-01T00:00:00Z"));
        episode.setWorkingDraft(java.util.Map.of("title", "Staged title"));
        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);
        org.mockito.Mockito.doAnswer(invocation -> {
            Episode target = invocation.getArgument(1);
            target.setTitle("Staged title");
            target.setWorkingDraft(null);
            return null;
        }).when(episodeService).applyWorkingDraftForUnpublish(eq(10L), eq(episode));

        Episode unpublished = publicationWorkflowService.unpublish(10L, 55L);

        assertThat(unpublished.getStatus()).isEqualTo(EpisodeStatus.DRAFT);
        assertThat(unpublished.getTitle()).isEqualTo("Staged title");
        assertThat(unpublished.getWorkingDraft()).isNull();
        verify(episodeService).applyWorkingDraftForUnpublish(10L, episode);
    }

    @Test
    void scheduleLocksEpisodeSeriesAndFormatsBeforeValidating() {
        Episode episode = draftEpisode();
        Instant future = Instant.now().plusSeconds(3600);
        when(episodeRepository.findByIdAndTenantIdForUpdate(55L, 10L))
                .thenReturn(java.util.Optional.of(episode));
        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);
        when(episodeRepository.findSeriesIdByIdAndTenantId(55L, 10L))
                .thenReturn(java.util.Optional.of(20L));
        when(episodeRepository.findFormatIdsByIdAndTenantId(55L, 10L)).thenReturn(List.of(2L, 1L));
        when(podcastSeriesRepository.findByIdAndTenantIdForUpdate(20L, 10L))
                .thenReturn(java.util.Optional.of(episode.getSeries()));
        when(formatRepository.findByIdAndTenantIdForUpdate(anyLong(), eq(10L)))
                .thenReturn(java.util.Optional.of(activeFormat()));

        Episode scheduled = publicationWorkflowService.schedule(10L, 55L, future, false);

        assertThat(scheduled.getStatus()).isEqualTo(EpisodeStatus.SCHEDULED);
        InOrder locks = org.mockito.Mockito.inOrder(episodeRepository, podcastSeriesRepository, formatRepository, episodeService);
        locks.verify(episodeRepository).findByIdAndTenantIdForUpdate(55L, 10L);
        locks.verify(episodeRepository).findSeriesIdByIdAndTenantId(55L, 10L);
        locks.verify(podcastSeriesRepository).findByIdAndTenantIdForUpdate(20L, 10L);
        locks.verify(formatRepository).findByIdAndTenantIdForUpdate(1L, 10L);
        locks.verify(formatRepository).findByIdAndTenantIdForUpdate(2L, 10L);
        locks.verify(episodeService).requireEpisode(10L, 55L);
    }

    @Test
    void unpublishDemotesPublicAudioBackToPrivate() {
        Episode episode = draftEpisode();
        episode.setStatus(EpisodeStatus.PUBLISHED);
        episode.setAudioAsset(audio(99L, AssetVisibility.PUBLIC, AssetScope.TENANT_PUBLIC, "alpha/public/audio/ep.mp3"));
        MediaAsset privateAudio = audio(99L, AssetVisibility.PRIVATE, AssetScope.CONTENT, "alpha/private/audio/ep.mp3");

        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);
        when(episodeMediaApi.demoteToPrivate(99L)).thenReturn(privateAudio);

        Episode unpublished = publicationWorkflowService.unpublish(10L, 55L);

        assertThat(unpublished.getStatus()).isEqualTo(EpisodeStatus.DRAFT);
        assertThat(unpublished.getAudioAsset().getVisibility()).isEqualTo(AssetVisibility.PRIVATE);
        verify(episodeMediaApi).demoteToPrivate(99L);
        verify(rssFeedRefreshScheduler).requestRefreshAfterCommit(10L);
    }

    @Test
    void unpublishLeavesAlreadyPrivateAudioAlone() {
        Episode episode = draftEpisode();
        episode.setStatus(EpisodeStatus.PUBLISHED);
        episode.setAccessPolicy(AccessPolicy.PAID);

        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);

        Episode unpublished = publicationWorkflowService.unpublish(10L, 55L);

        assertThat(unpublished.getStatus()).isEqualTo(EpisodeStatus.DRAFT);
        verify(episodeMediaApi, never()).demoteToPrivate(any());
    }

    @Test
    void archiveDemotesPublicAudioBackToPrivate() {
        Episode episode = draftEpisode();
        episode.setStatus(EpisodeStatus.PUBLISHED);
        episode.setAudioAsset(audio(99L, AssetVisibility.PUBLIC, AssetScope.TENANT_PUBLIC, "alpha/public/audio/ep.mp3"));
        MediaAsset privateAudio = audio(99L, AssetVisibility.PRIVATE, AssetScope.CONTENT, "alpha/private/audio/ep.mp3");

        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);
        when(episodeMediaApi.demoteToPrivate(99L)).thenReturn(privateAudio);

        Episode archived = publicationWorkflowService.archive(10L, 55L);

        assertThat(archived.getStatus()).isEqualTo(EpisodeStatus.ARCHIVED);
        assertThat(archived.getAudioAsset().getVisibility()).isEqualTo(AssetVisibility.PRIVATE);
        verify(episodeMediaApi).demoteToPrivate(99L);
        verify(rssFeedRefreshScheduler).requestRefreshAfterCommit(10L);
    }

    @Test
    void publishDueScheduledContinuesAfterFailureAndCountsOnlySuccessful() {
        when(episodeRepository.findDueScheduled(
                eq(EpisodeStatus.SCHEDULED), any(Instant.class), eq(TenantStatus.ACTIVE)))
                .thenReturn(List.of(dueEpisodeStub(10L, 55L), dueEpisodeStub(10L, 56L)));

        Episode failingEpisode = draftEpisode();
        failingEpisode.setStatus(EpisodeStatus.SCHEDULED);
        failingEpisode.setScheduledAt(Instant.now().minusSeconds(60));
        failingEpisode.setAudioAsset(null);

        Episode succeedingEpisode = draftEpisode();
        succeedingEpisode.setId(56L);
        succeedingEpisode.setStatus(EpisodeStatus.SCHEDULED);
        succeedingEpisode.setScheduledAt(Instant.now().minusSeconds(60));

        when(episodeRepository.findByIdAndTenantIdForUpdate(55L, 10L)).thenReturn(java.util.Optional.of(failingEpisode));
        when(episodeRepository.findByIdAndTenantIdForUpdate(56L, 10L)).thenReturn(java.util.Optional.of(succeedingEpisode));
        when(episodeMediaApi.requireReadyAudio(99L)).thenReturn(succeedingEpisode.getAudioAsset());
        when(formatService.hasActiveFormats(10L)).thenReturn(false);

        int published = publicationWorkflowService.publishDueScheduled();

        assertThat(published).isEqualTo(1);
        assertThat(succeedingEpisode.getStatus()).isEqualTo(EpisodeStatus.PUBLISHED);
        assertThat(failingEpisode.getStatus()).isEqualTo(EpisodeStatus.SCHEDULED);
        verify(episodeMediaApi).attachEpisode(99L, 56L);
    }

    @Test
    void publishScheduledEpisodeRechecksThatTheItemIsStillDue() {
        // #1444 review: call the publisher directly so a swallowed failure cannot make the
        // future-scheduled item look like a real skip.
        Episode episode = draftEpisode();
        episode.setStatus(EpisodeStatus.SCHEDULED);
        // Rescheduled after the worker read its due list.
        episode.setScheduledAt(Instant.now().plusSeconds(3600));
        episode.setNotifySubscribersOnPublish(true);
        episode.getFormats().add(activeFormat());
        when(episodeRepository.findByIdAndTenantIdForUpdate(55L, 10L))
                .thenReturn(java.util.Optional.of(episode));
        // Lenient because the guard must stop before these; they let a removed guard publish.
        lenient().when(formatService.hasActiveFormats(10L)).thenReturn(true);
        lenient().when(episodeMediaApi.requireReadyAudio(99L)).thenReturn(episode.getAudioAsset());
        lenient().when(episodeMediaApi.promoteToPublic(99L)).thenReturn(episode.getAudioAsset());
        lenient().when(episodeRepository.claimEmailNotification(eq(10L), eq(55L), any())).thenReturn(1);

        publicationWorkflowService.publishScheduledEpisode(10L, 55L);

        assertThat(episode.getStatus()).isEqualTo(EpisodeStatus.SCHEDULED);
        verify(episodeRepository, never()).save(any());
        verify(episodeMediaApi, never()).attachEpisode(any(), any());
        verify(contentPublishedNotifier, never()).notifyContentPublished(any());
    }

    @Test
    void publishScheduledEpisodeSkipsASuspendedTenant() {
        // Direct call so a swallowed validation failure cannot make the skip look real.
        Episode episode = draftEpisode();
        episode.setStatus(EpisodeStatus.SCHEDULED);
        episode.setScheduledAt(Instant.now().minusSeconds(60));
        episode.setNotifySubscribersOnPublish(true);
        episode.getFormats().add(activeFormat());
        episode.getTenant().setStatus(TenantStatus.SUSPENDED);
        when(episodeRepository.findByIdAndTenantIdForUpdate(55L, 10L))
                .thenReturn(java.util.Optional.of(episode));
        // Lenient because the guard must stop before any of these; they exist so a removed guard
        // reaches the notifier instead of failing on an unstubbed collaborator.
        lenient().when(formatService.hasActiveFormats(10L)).thenReturn(true);
        lenient().when(episodeMediaApi.requireReadyAudio(99L)).thenReturn(episode.getAudioAsset());
        lenient().when(episodeMediaApi.promoteToPublic(99L)).thenReturn(episode.getAudioAsset());
        lenient().when(episodeRepository.claimEmailNotification(eq(10L), eq(55L), any())).thenReturn(1);

        publicationWorkflowService.publishScheduledEpisode(10L, 55L);

        assertThat(episode.getStatus()).isEqualTo(EpisodeStatus.SCHEDULED);
        verify(episodeRepository, never()).save(any());
        verify(episodeMediaApi, never()).attachEpisode(any(), any());
        verify(contentPublishedNotifier, never()).notifyContentPublished(any());
    }

    @Test
    void scheduleRejectsNonDraftEpisode() {
        Episode episode = draftEpisode();
        episode.setStatus(EpisodeStatus.PUBLISHED);

        when(episodeRepository.findByIdAndTenantIdForUpdate(55L, 10L)).thenReturn(java.util.Optional.of(episode));
        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);

        assertThatThrownBy(() -> publicationWorkflowService.schedule(10L, 55L, Instant.now().plusSeconds(3600), false))
                .isInstanceOf(InvalidPublicationTransitionException.class);
    }

    @Test
    void publishRejectsEpisodeOfDraftSeries() {
        Episode episode = draftEpisode();
        episode.getSeries().setStatus(SeriesStatus.DRAFT);

        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);

        assertThatThrownBy(() -> publicationWorkflowService.publish(10L, 55L, false, null))
                .isInstanceOf(EpisodeValidationException.class)
                .hasMessageContaining("series");
        verify(episodeMediaApi, never()).requireReadyAudio(any());
    }

    @Test
    void scheduleRejectsEpisodeOfDraftSeries() {
        Episode episode = draftEpisode();
        episode.getSeries().setStatus(SeriesStatus.DRAFT);

        when(episodeRepository.findByIdAndTenantIdForUpdate(55L, 10L)).thenReturn(java.util.Optional.of(episode));
        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);

        assertThatThrownBy(() -> publicationWorkflowService.schedule(10L, 55L, Instant.now().plusSeconds(3600), false))
                .isInstanceOf(EpisodeValidationException.class)
                .hasMessageContaining("series");
        verify(episodeRepository, never()).save(any());
    }

    @Test
    void publishScheduledEpisodeSkipsWhenNoLongerScheduled() {
        Episode episode = draftEpisode();
        episode.setStatus(EpisodeStatus.DRAFT);

        when(episodeRepository.findByIdAndTenantIdForUpdate(55L, 10L)).thenReturn(java.util.Optional.of(episode));

        publicationWorkflowService.publishScheduledEpisode(10L, 55L);

        assertThat(episode.getStatus()).isEqualTo(EpisodeStatus.DRAFT);
        verify(episodeMediaApi, never()).requireReadyAudio(any());
        verify(episodeRepository, never()).save(any());
    }

    @Test
    void publishScheduledEpisodeSkipsWhenPublishIsDeniedForCreator() {
        Episode episode = draftEpisode();
        episode.setStatus(EpisodeStatus.SCHEDULED);
        episode.setScheduledAt(Instant.now().minusSeconds(60));
        episode.setCreatedBy(5L);

        when(episodeRepository.findByIdAndTenantIdForUpdate(55L, 10L)).thenReturn(java.util.Optional.of(episode));
        when(overrideRepository.findByTenantIdAndUserId(10L, 5L)).thenReturn(List.of(
                override(ContentEntityType.EPISODE, ContentOperation.PUBLISH, RestrictionScope.DENY)));

        publicationWorkflowService.publishScheduledEpisode(10L, 55L);

        assertThat(episode.getStatus()).isEqualTo(EpisodeStatus.SCHEDULED);
        verify(episodeMediaApi, never()).requireReadyAudio(any());
        verify(episodeRepository, never()).save(any());
    }

    @Test
    void scheduleRejectsAnEpisodeWithoutAudioUpFront() {
        Episode episode = draftEpisode();
        episode.setAudioAsset(null);
        when(episodeRepository.findByIdAndTenantIdForUpdate(55L, 10L)).thenReturn(java.util.Optional.of(episode));
        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);

        assertThatThrownBy(() -> publicationWorkflowService.schedule(10L, 55L, Instant.now().plusSeconds(60), false))
                .isInstanceOf(de.pnnit.directwerk.modules.podcast.exception.EpisodeValidationException.class)
                .hasMessageContaining("audio");
    }

    @Test
    void publishDeniedForStrangerWithOwnOnlyRestriction() {
        Episode episode = draftEpisode();
        episode.setCreatedBy(99L);
        episode.getFormats().add(activeFormat());
        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);
        when(overrideRepository.findByTenantIdAndUserId(10L, 5L)).thenReturn(List.of(
                override(ContentEntityType.EPISODE, ContentOperation.PUBLISH, RestrictionScope.OTHERS_ONLY)));
        authenticate(5L, Role.EDITOR);

        assertThatThrownBy(() -> publicationWorkflowService.publish(10L, 55L, false, null))
                .isInstanceOf(ContentAccessDeniedException.class)
                .extracting(ex -> ((ContentAccessDeniedException) ex).getCode())
                .isEqualTo(ContentAccessDeniedException.NOT_CONTENT_OWNER);
        verify(episodeMediaApi, never()).requireReadyAudio(any());
    }

    @Test
    void publishAllowedForOwnerWithOwnOnlyRestriction() {
        Episode episode = draftEpisode();
        episode.setCreatedBy(5L);
        episode.getFormats().add(activeFormat());
        MediaAsset privateAudio = audio(99L, AssetVisibility.PRIVATE, AssetScope.CONTENT, "alpha/private/audio/ep.mp3");
        MediaAsset publicAudio = audio(99L, AssetVisibility.PUBLIC, AssetScope.TENANT_PUBLIC, "alpha/public/audio/ep.mp3");
        episode.setAudioAsset(privateAudio);
        when(episodeService.requireEpisode(10L, 55L)).thenReturn(episode);
        when(overrideRepository.findByTenantIdAndUserId(10L, 5L)).thenReturn(List.of(
                override(ContentEntityType.EPISODE, ContentOperation.PUBLISH, RestrictionScope.OTHERS_ONLY)));
        when(formatService.hasActiveFormats(10L)).thenReturn(true);
        when(episodeMediaApi.requireReadyAudio(99L)).thenReturn(privateAudio);
        when(episodeMediaApi.promoteToPublic(99L)).thenReturn(publicAudio);
        authenticate(5L, Role.EDITOR);

        Episode published = publicationWorkflowService.publish(10L, 55L, false, null);

        assertThat(published.getStatus()).isEqualTo(EpisodeStatus.PUBLISHED);
    }

    @Test
    void bulkPublishPublishesAllWithSingleRefreshAndDedupesIds() {
        Episode first = draftEpisode();
        Episode second = draftEpisode();
        second.setId(56L);
        when(episodeService.requireEpisode(10L, 55L)).thenReturn(first);
        when(episodeService.requireEpisode(10L, 56L)).thenReturn(second);
        when(formatService.hasActiveFormats(10L)).thenReturn(false);
        when(episodeMediaApi.requireReadyAudio(99L)).thenReturn(first.getAudioAsset());

        List<Episode> published = publicationWorkflowService.bulkPublish(
                10L, List.of(55L, 56L, 55L), false, null);

        assertThat(published).hasSize(2);
        assertThat(published).allMatch(episode -> episode.getStatus() == EpisodeStatus.PUBLISHED);
        verify(rssFeedRefreshScheduler, times(1)).requestRefreshAfterCommit(10L);
    }

    @Test
    void bulkPublishFailsFastOnUnknownId() {
        Episode first = draftEpisode();
        when(episodeService.requireEpisode(10L, 55L)).thenReturn(first);
        when(episodeService.requireEpisode(10L, 56L)).thenThrow(new EpisodeNotFoundException(56L));
        when(formatService.hasActiveFormats(10L)).thenReturn(false);
        when(episodeMediaApi.requireReadyAudio(99L)).thenReturn(first.getAudioAsset());

        assertThatThrownBy(() -> publicationWorkflowService.bulkPublish(
                10L, List.of(55L, 56L), false, null))
                .isInstanceOf(EpisodeNotFoundException.class)
                .hasMessageContaining("56");
    }

    @Test
    void bulkUnpublishUnpublishesAllWithSingleRefresh() {
        Episode first = draftEpisode();
        first.setStatus(EpisodeStatus.PUBLISHED);
        Episode second = draftEpisode();
        second.setId(56L);
        second.setStatus(EpisodeStatus.PUBLISHED);
        when(episodeService.requireEpisode(10L, 55L)).thenReturn(first);
        when(episodeService.requireEpisode(10L, 56L)).thenReturn(second);

        List<Episode> unpublished = publicationWorkflowService.bulkUnpublish(10L, List.of(55L, 56L));

        assertThat(unpublished).hasSize(2);
        assertThat(unpublished).allMatch(episode -> episode.getStatus() == EpisodeStatus.DRAFT);
        verify(rssFeedRefreshScheduler, times(1)).requestRefreshAfterCommit(10L);
    }

    private static void authenticate(Long userId, Role... roles) {        List<SimpleGrantedAuthority> authorities = Arrays.stream(roles)
                .map(role -> new SimpleGrantedAuthority("ROLE_" + role.name()))
                .toList();
        DirectwerkUserPrincipal principal = new DirectwerkUserPrincipal(
                userId, "user@example.com", "hash", 10L, authorities);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, authorities));
    }


    private static Episode draftEpisode() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");

        PodcastSeries series = new PodcastSeries();
        series.setId(20L);
        series.setTenant(tenant);
        series.setSlug("main");
        series.setTitle("Main");
        series.setStatus(SeriesStatus.PUBLISHED);

        Episode episode = new Episode();
        episode.setId(55L);
        episode.setTenant(tenant);
        episode.setSeries(series);
        episode.setSlug("episode-1");
        episode.setTitle("Episode 1");
        episode.setDescription("<p>Show notes</p>");
        episode.setAudioAsset(audio(99L, AssetVisibility.PRIVATE, AssetScope.CONTENT, "alpha/private/audio/ep.mp3"));
        episode.setAccessPolicy(AccessPolicy.FREE);
        episode.setStatus(EpisodeStatus.DRAFT);
        return episode;
    }

    private static Episode dueEpisodeStub(Long tenantId, Long episodeId) {
        Tenant tenant = new Tenant();
        tenant.setId(tenantId);
        Episode episode = new Episode();
        episode.setId(episodeId);
        episode.setTenant(tenant);
        return episode;
    }

    private static Format activeFormat() {
        Format format = new Format();
        format.setId(1L);
        format.setSlug("main");
        format.setName("Main");
        format.setActive(true);
        return format;
    }

    private static MediaAsset audio(Long id, AssetVisibility visibility, AssetScope scope, String s3Key) {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");

        MediaAsset asset = new MediaAsset();
        asset.setId(id);
        asset.setTenant(tenant);
        asset.setS3Key(s3Key);
        asset.setVisibility(visibility);
        asset.setScope(scope);
        asset.setAssetType(AssetType.AUDIO);
        asset.setStatus(AssetStatus.READY);
        return asset;
    }
}
