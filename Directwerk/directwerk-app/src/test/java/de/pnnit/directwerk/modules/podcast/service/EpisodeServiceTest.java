package de.pnnit.directwerk.modules.podcast.service;

import static de.pnnit.directwerk.testsupport.RbacTestFixtures.override;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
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
import de.pnnit.directwerk.modules.core.repository.TenantMembershipRepository;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.core.service.MembershipPermissionService;
import de.pnnit.directwerk.modules.core.repository.MembershipPermissionOverrideRepository;
import de.pnnit.directwerk.modules.digital.service.EpisodeMediaService;
import de.pnnit.directwerk.modules.digital.entity.AccessPolicy;
import de.pnnit.directwerk.modules.digital.entity.AssetVisibility;
import de.pnnit.directwerk.modules.digital.entity.Category;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.modules.digital.exception.MediaAssetNotFoundException;
import de.pnnit.directwerk.modules.digital.service.CategoryService;
import de.pnnit.directwerk.modules.digital.service.HtmlSanitizer;
import de.pnnit.directwerk.modules.podcast.entity.Episode;
import de.pnnit.directwerk.modules.podcast.entity.EpisodeStatus;
import de.pnnit.directwerk.modules.podcast.entity.Format;
import de.pnnit.directwerk.modules.podcast.exception.EpisodeNotFoundException;
import de.pnnit.directwerk.modules.podcast.exception.EpisodeValidationException;
import de.pnnit.directwerk.modules.podcast.job.RssFeedRefreshJobProducer;
import de.pnnit.directwerk.modules.podcast.repository.EpisodeRepository;
import de.pnnit.directwerk.modules.search.SearchIndex;
import de.pnnit.directwerk.modules.podcast.repository.FormatRepository;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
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
class EpisodeServiceTest {

    private static final Long TENANT_ID = 10L;
    private static final Long EPISODE_ID = 7L;

    @Mock
    private EpisodeRepository episodeRepository;

    @Mock
    private SeriesService seriesService;

    @Mock
    private FormatRepository formatRepository;

    @Mock
    private CategoryService categoryService;

    @Mock
    private TenantRepository tenantRepository;

    @Mock
    private EpisodeMediaService episodeMediaApi;

    @Mock
    private HtmlSanitizer htmlSanitizer;

    @Mock
    private PodcastCoverAssetResolver podcastCoverAssetResolver;

    @Mock
    private RssFeedRefreshJobProducer rssFeedRefreshScheduler;

    @Mock
    private PlatformAuditService platformAuditService;

    @Mock
    private MembershipPermissionOverrideRepository overrideRepository;

    @Mock
    private TenantMembershipRepository tenantMembershipRepository;


    private EpisodeService episodeService;

    @BeforeEach
    void wireService() {
        episodeService = new EpisodeService(
                episodeRepository,
                seriesService,
                formatRepository,
                categoryService,
                tenantRepository,
                episodeMediaApi,
                htmlSanitizer,
                podcastCoverAssetResolver,
                rssFeedRefreshScheduler,
                new MembershipPermissionService(
                        overrideRepository, tenantMembershipRepository, tenantRepository,
                        platformAuditService),
                org.mockito.Mockito.mock(SearchIndex.class)
        );
        authenticate(5L, Role.EDITOR);
    }

    @Test
    void countEpisodesDelegatesToRepository() {
        when(episodeRepository.countByTenantId(TENANT_ID)).thenReturn(42L);

        assertThat(episodeService.countEpisodes(TENANT_ID)).isEqualTo(42L);
    }

    @Test
    void importedDraftDropsAFuturePubDateButKeepsAPastOne() {
        de.pnnit.directwerk.modules.podcast.entity.PodcastSeries series =
                new de.pnnit.directwerk.modules.podcast.entity.PodcastSeries();
        series.setId(1L);
        series.setDefaultRequiredLevelSortOrder(null);
        when(seriesService.requireSeries(TENANT_ID, 1L)).thenReturn(series);
        when(tenantRepository.getReferenceById(TENANT_ID)).thenReturn(new Tenant());
        when(htmlSanitizer.sanitize(any())).thenAnswer(invocation -> invocation.getArgument(0));
        when(categoryService.resolveActiveCategories(eq(TENANT_ID), any(), any())).thenReturn(java.util.Set.of());
        when(podcastCoverAssetResolver.resolveCoverAsset(TENANT_ID, null)).thenReturn(null);
        when(episodeRepository.existsByTenantIdAndSlug(eq(TENANT_ID), any())).thenReturn(false);
        java.util.concurrent.atomic.AtomicReference<Episode> saved =
                new java.util.concurrent.atomic.AtomicReference<>();
        when(episodeRepository.save(any(Episode.class))).thenAnswer(invocation -> {
            Episode episode = invocation.getArgument(0);
            episode.setId(EPISODE_ID);
            saved.set(episode);
            return episode;
        });
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID))
                .thenAnswer(invocation -> Optional.ofNullable(saved.get()));

        Episode past = createImported("past-slug", java.time.Instant.now().minusSeconds(3600));
        Episode future = createImported("future-slug", java.time.Instant.now().plusSeconds(3600));

        assertThat(past.getPublishedAt()).isNotNull();
        assertThat(future.getPublishedAt()).isNull();
    }

    private Episode createImported(String slug, java.time.Instant publishedAt) {
        return episodeService.createImportedDraft(
                TENANT_ID, 1L, 1, slug, "Episode", null, null, null, 1800,
                AccessPolicy.FREE, null, java.util.Set.of(), java.util.Set.of(),
                "a".repeat(64), publishedAt);
    }

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void listEpisodesPassesTrueRowOffsetToRepository() {
        when(episodeRepository.searchIdsByTenantId(eq(TENANT_ID), eq(0L), eq(""), any(Pageable.class)))
                .thenReturn(List.of());

        episodeService.listEpisodes(TENANT_ID, null, null, 100, 50, PublicationSort.CREATED, false);

        ArgumentCaptor<Pageable> pageable = ArgumentCaptor.forClass(Pageable.class);
        verify(episodeRepository).searchIdsByTenantId(eq(TENANT_ID), eq(0L), eq(""), pageable.capture());
        assertThat(pageable.getValue().getOffset()).isEqualTo(50);
        assertThat(pageable.getValue().getPageSize()).isEqualTo(100);
        assertThat(pageable.getValue().getSort().getOrderFor("createdAt")).isNotNull();
    }

    @Test
    void listEpisodesAppliesRequestedSort() {
        when(episodeRepository.searchIdsByTenantId(eq(TENANT_ID), eq(0L), eq(""), any(Pageable.class)))
                .thenReturn(List.of());

        episodeService.listEpisodes(TENANT_ID, null, null, 100, 0, PublicationSort.TITLE, false);

        ArgumentCaptor<Pageable> pageable = ArgumentCaptor.forClass(Pageable.class);
        verify(episodeRepository).searchIdsByTenantId(eq(TENANT_ID), eq(0L), eq(""), pageable.capture());
        assertThat(pageable.getValue().getSort().getOrderFor("title")).isNotNull();
    }

    @Test
    void listEpisodesNormalisesBlankSearchToNoFilter() {
        when(episodeRepository.searchIdsByTenantId(eq(TENANT_ID), eq(0L), eq(""), any(Pageable.class)))
                .thenReturn(List.of());

        episodeService.listEpisodes(TENANT_ID, null, "   ", 100, 0, PublicationSort.CREATED, false);

        verify(episodeRepository).searchIdsByTenantId(eq(TENANT_ID), eq(0L), eq(""), any(Pageable.class));
    }

    @Test
    void deletePublishedEpisodeDeletesAndRequestsFeedRefresh() {
        Episode published = episode(EpisodeStatus.PUBLISHED);
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(published));

        episodeService.deleteEpisode(TENANT_ID, EPISODE_ID);

        verify(episodeRepository).delete(published);
        verify(rssFeedRefreshScheduler).requestRefreshAfterCommit(TENANT_ID);
    }

    @Test
    void deleteDraftEpisodeDeletesWithoutFeedRefresh() {
        Episode draft = episode(EpisodeStatus.DRAFT);
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(draft));

        episodeService.deleteEpisode(TENANT_ID, EPISODE_ID);

        verify(episodeRepository).delete(draft);
        verify(rssFeedRefreshScheduler, never()).requestRefreshAfterCommit(anyLong());
    }

    @Test
    void deleteEpisodeThrowsWhenMissing() {
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> episodeService.deleteEpisode(TENANT_ID, EPISODE_ID))
                .isInstanceOf(EpisodeNotFoundException.class);
    }

    @Test
    void bulkDeleteDeletesAllWithSingleRefreshAndDedupesIds() {
        Episode published = episode(EpisodeStatus.PUBLISHED);
        Episode draft = episode(EpisodeStatus.DRAFT);
        draft.setId(8L);
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(published));
        when(episodeRepository.findByIdAndTenantId(8L, TENANT_ID)).thenReturn(Optional.of(draft));

        List<Long> deleted = episodeService.bulkDelete(TENANT_ID, List.of(EPISODE_ID, 8L, EPISODE_ID));

        assertThat(deleted).containsExactly(EPISODE_ID, 8L);
        verify(episodeRepository).delete(published);
        verify(episodeRepository).delete(draft);
        verify(rssFeedRefreshScheduler, times(1)).requestRefreshAfterCommit(TENANT_ID);
    }

    @Test
    void bulkDeleteDraftsOnlySkipsRefresh() {
        Episode first = episode(EpisodeStatus.DRAFT);
        Episode second = episode(EpisodeStatus.DRAFT);
        second.setId(8L);
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(first));
        when(episodeRepository.findByIdAndTenantId(8L, TENANT_ID)).thenReturn(Optional.of(second));

        List<Long> deleted = episodeService.bulkDelete(TENANT_ID, List.of(EPISODE_ID, 8L));

        assertThat(deleted).containsExactly(EPISODE_ID, 8L);
        verify(rssFeedRefreshScheduler, never()).requestRefreshAfterCommit(anyLong());
    }

    @Test
    void bulkDeleteFailsFastOnUnknownId() {
        Episode draft = episode(EpisodeStatus.DRAFT);
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(draft));
        when(episodeRepository.findByIdAndTenantId(9L, TENANT_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> episodeService.bulkDelete(TENANT_ID, List.of(EPISODE_ID, 9L)))
                .isInstanceOf(EpisodeNotFoundException.class)
                .hasMessageContaining("9");
    }

    @Test
    void updateDraftCanClearCoverAsset() {
        Episode draft = episode(EpisodeStatus.DRAFT);
        draft.setCoverAsset(new MediaAsset());
        when(episodeRepository.findByIdAndTenantIdForUpdate(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(draft));
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(draft));
        when(episodeRepository.save(draft)).thenReturn(draft);

        Episode updated = episodeService.updateDraft(
                TENANT_ID,
                EPISODE_ID,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                true,
                null
        );

        assertThat(updated.getCoverAsset()).isNull();
        verify(episodeRepository).save(draft);
    }

    @Test
    void updateDraftCanClearEpisodeNumber() {
        Episode draft = episode(EpisodeStatus.DRAFT);
        draft.setEpisodeNumber(7);
        when(episodeRepository.findByIdAndTenantIdForUpdate(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(draft));
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(draft));
        when(episodeRepository.save(draft)).thenReturn(draft);

        Episode updated = episodeService.updateDraft(
                TENANT_ID,
                EPISODE_ID,
                null,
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

        assertThat(updated.getEpisodeNumber()).isNull();
        verify(episodeRepository).save(draft);
    }

    @Test
    void applyWorkingDraftForUnpublishDropsInactiveRefsAndKeepsLiveValues() {
        Episode published = episode(EpisodeStatus.PUBLISHED);
        MediaAsset liveAudio = new MediaAsset();
        liveAudio.setId(77L);
        published.setAudioAsset(liveAudio);
        MediaAsset liveCover = new MediaAsset();
        liveCover.setId(88L);
        published.setCoverAsset(liveCover);
        Category inactiveCategory = new Category();
        inactiveCategory.setId(42L);
        inactiveCategory.setActive(false);
        Category activeCategory = new Category();
        activeCategory.setId(44L);
        activeCategory.setActive(true);
        Format inactiveFormat = new Format();
        inactiveFormat.setId(31L);
        inactiveFormat.setActive(false);
        Format activeFormat = new Format();
        activeFormat.setId(32L);
        activeFormat.setActive(true);
        published.setWorkingDraft(Map.of(
                "slug", "claimed-slug",
                "title", "Staged title",
                "coverAssetId", 99L,
                "audioAssetId", 98L,
                "formatIds", List.of(31L, 32L),
                "categoryIds", List.of(42L, 44L)));
        when(episodeRepository.existsByTenantIdAndSlugAndIdNot(TENANT_ID, "claimed-slug", EPISODE_ID))
                .thenReturn(true);
        when(podcastCoverAssetResolver.resolveCoverAsset(TENANT_ID, 99L))
                .thenThrow(new MediaAssetNotFoundException(99L));
        when(episodeMediaApi.requireReadyAudio(98L))
                .thenThrow(new MediaAssetNotFoundException(98L));
        when(formatRepository.findByIdAndTenantId(31L, TENANT_ID)).thenReturn(Optional.of(inactiveFormat));
        when(formatRepository.findByIdAndTenantId(32L, TENANT_ID)).thenReturn(Optional.of(activeFormat));
        when(categoryService.resolveActiveCategories(eq(TENANT_ID), eq(Set.of(42L, 44L)), any()))
                .thenReturn(new LinkedHashSet<>(List.of(inactiveCategory, activeCategory)));

        episodeService.applyWorkingDraftForUnpublish(TENANT_ID, published);

        assertThat(published.getTitle()).isEqualTo("Staged title");
        assertThat(published.getSlug()).isEqualTo("episode-one");
        assertThat(published.getCoverAsset()).isSameAs(liveCover);
        assertThat(published.getAudioAsset()).isSameAs(liveAudio);
        assertThat(published.getFormats()).containsExactly(activeFormat);
        assertThat(published.getCategories()).containsExactly(activeCategory);
        assertThat(published.getWorkingDraft()).isNull();
        verify(episodeMediaApi, never()).attachEpisode(any(), any());
    }

    private static Episode episode(EpisodeStatus status) {
        Tenant tenant = new Tenant();
        tenant.setId(TENANT_ID);
        Episode episode = new Episode();
        episode.setId(EPISODE_ID);
        episode.setTenant(tenant);
        episode.setSlug("episode-one");
        episode.setTitle("Episode One");
        episode.setStatus(status);
        return episode;
    }

    @Test
    void replaceFormatsLocksEpisodeRowBeforeEditing() {
        Episode draft = episode(EpisodeStatus.DRAFT);
        when(episodeRepository.findByIdAndTenantIdForUpdate(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(draft));
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(draft));
        when(episodeRepository.save(draft)).thenReturn(draft);

        Episode updated = episodeService.replaceFormats(TENANT_ID, EPISODE_ID, Set.of());

        assertThat(updated.getFormats()).isEmpty();
        verify(episodeRepository).findByIdAndTenantIdForUpdate(EPISODE_ID, TENANT_ID);
    }

    @Test
    void updateDraftDeniedForStrangerWithOwnOnlyRestriction() {
        Episode draft = episode(EpisodeStatus.DRAFT);
        draft.setCreatedBy(99L);
        when(episodeRepository.findByIdAndTenantIdForUpdate(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(draft));
        when(overrideRepository.findByTenantIdAndUserId(TENANT_ID, 5L)).thenReturn(List.of(
                override(ContentEntityType.EPISODE, ContentOperation.UPDATE, RestrictionScope.OTHERS_ONLY)));
        authenticate(5L, Role.EDITOR);

        assertThatThrownBy(() -> episodeService.updateDraft(
                        TENANT_ID, EPISODE_ID, null, null, null, null, null, null, null, null, null, null))
                .isInstanceOf(ContentAccessDeniedException.class)
                .extracting(ex -> ((ContentAccessDeniedException) ex).getCode())
                .isEqualTo(ContentAccessDeniedException.NOT_CONTENT_OWNER);
        verify(episodeRepository, never()).save(any());
    }

    @Test
    void updateDraftAllowedForOwnerWithOwnOnlyRestriction() {
        Episode draft = episode(EpisodeStatus.DRAFT);
        draft.setCreatedBy(5L);
        when(episodeRepository.findByIdAndTenantIdForUpdate(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(draft));
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(draft));
        when(episodeRepository.save(draft)).thenReturn(draft);
        when(overrideRepository.findByTenantIdAndUserId(TENANT_ID, 5L)).thenReturn(List.of(
                override(ContentEntityType.EPISODE, ContentOperation.UPDATE, RestrictionScope.OTHERS_ONLY)));
        authenticate(5L, Role.EDITOR);

        episodeService.updateDraft(TENANT_ID, EPISODE_ID, null, null, null, null, null, null, null, null, null, null);

        verify(episodeRepository).save(draft);
    }

    @Test
    void deleteDeniedWithDenyOverrideEvenForOwner() {
        Episode draft = episode(EpisodeStatus.DRAFT);
        draft.setCreatedBy(5L);
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(draft));
        when(overrideRepository.findByTenantIdAndUserId(TENANT_ID, 5L)).thenReturn(List.of(
                override(ContentEntityType.EPISODE, ContentOperation.DELETE, RestrictionScope.DENY)));
        authenticate(5L, Role.EDITOR);

        assertThatThrownBy(() -> episodeService.deleteEpisode(TENANT_ID, EPISODE_ID))
                .isInstanceOf(ContentAccessDeniedException.class)
                .extracting(ex -> ((ContentAccessDeniedException) ex).getCode())
                .isEqualTo(ContentAccessDeniedException.OPERATION_DENIED_BY_POLICY);
        verify(episodeRepository, never()).delete(any());
    }

    @Test
    void tenantAdminBypassesRestrictions() {
        Episode draft = episode(EpisodeStatus.DRAFT);
        draft.setCreatedBy(99L);
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(draft));
        authenticate(5L, Role.TENANT_ADMIN);

        episodeService.deleteEpisode(TENANT_ID, EPISODE_ID);

        verify(episodeRepository).delete(draft);
        verify(overrideRepository, never()).findByTenantIdAndUserId(anyLong(), anyLong());
    }

    @Test
    void bulkDeleteWithAnUnknownLaterIdDemotesNothing() {
        Episode published = episode(EpisodeStatus.PUBLISHED);
        MediaAsset audio = new MediaAsset();
        audio.setId(77L);
        audio.setVisibility(AssetVisibility.PUBLIC);
        published.setAudioAsset(audio);
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(published));
        when(episodeRepository.findByIdAndTenantId(99L, TENANT_ID)).thenReturn(Optional.empty());
        authenticate(5L, Role.TENANT_ADMIN);

        assertThatThrownBy(() -> episodeService.bulkDelete(TENANT_ID, List.of(EPISODE_ID, 99L)))
                .isInstanceOf(de.pnnit.directwerk.modules.podcast.exception.EpisodeNotFoundException.class);
        verify(episodeMediaApi, never()).demoteToPrivate(77L);
        verify(episodeRepository, never()).delete(published);
    }

    @Test
    void deletingAPublishedEpisodeDemotesItsPromotedAudio() {
        Episode published = episode(EpisodeStatus.PUBLISHED);
        MediaAsset audio = new MediaAsset();
        audio.setId(77L);
        audio.setVisibility(AssetVisibility.PUBLIC);
        published.setAudioAsset(audio);
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(published));
        authenticate(5L, Role.TENANT_ADMIN);

        episodeService.deleteEpisode(TENANT_ID, EPISODE_ID);

        verify(episodeMediaApi).demoteToPrivate(77L);
    }

    @Test
    void demotingPublicAudioRepointsTheEpisodeToThePrivateAsset() {
        Episode published = episode(EpisodeStatus.PUBLISHED);
        published.setAccessPolicy(AccessPolicy.PAID);
        MediaAsset publicAudio = new MediaAsset();
        publicAudio.setId(77L);
        publicAudio.setVisibility(AssetVisibility.PUBLIC);
        published.setAudioAsset(publicAudio);
        MediaAsset privateAudio = new MediaAsset();
        privateAudio.setId(77L);
        privateAudio.setVisibility(AssetVisibility.PRIVATE);
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(published));
        when(episodeMediaApi.requireReadyAudio(77L)).thenReturn(publicAudio);
        when(episodeMediaApi.demoteToPrivate(77L)).thenReturn(privateAudio);
        when(episodeRepository.save(published)).thenReturn(published);
        authenticate(5L, Role.TENANT_ADMIN);

        Episode updated = episodeService.demoteAudio(TENANT_ID, EPISODE_ID);

        assertThat(updated.getAudioAsset().getVisibility()).isEqualTo(AssetVisibility.PRIVATE);
        verify(episodeMediaApi).demoteToPrivate(77L);
    }

    @Test
    void demotingFreeEpisodeAudioIsRejected() {
        Episode published = episode(EpisodeStatus.PUBLISHED);
        published.setAccessPolicy(AccessPolicy.FREE);
        MediaAsset publicAudio = new MediaAsset();
        publicAudio.setId(77L);
        publicAudio.setVisibility(AssetVisibility.PUBLIC);
        published.setAudioAsset(publicAudio);
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(published));
        authenticate(5L, Role.TENANT_ADMIN);

        assertThatThrownBy(() -> episodeService.demoteAudio(TENANT_ID, EPISODE_ID))
                .isInstanceOf(EpisodeValidationException.class)
                .hasMessageContaining("FREE");
        verify(episodeMediaApi, never()).demoteToPrivate(77L);
    }

    @Test
    void demotingAlreadyPrivateAudioLeavesTheAssetAlone() {
        Episode draft = episode(EpisodeStatus.DRAFT);
        draft.setAccessPolicy(AccessPolicy.PAID);
        MediaAsset privateAudio = new MediaAsset();
        privateAudio.setId(77L);
        privateAudio.setVisibility(AssetVisibility.PRIVATE);
        draft.setAudioAsset(privateAudio);
        when(episodeRepository.findByIdAndTenantId(EPISODE_ID, TENANT_ID)).thenReturn(Optional.of(draft));
        when(episodeMediaApi.requireReadyAudio(77L)).thenReturn(privateAudio);
        authenticate(5L, Role.TENANT_ADMIN);

        episodeService.demoteAudio(TENANT_ID, EPISODE_ID);

        verify(episodeMediaApi, never()).demoteToPrivate(anyLong());
        verify(episodeRepository, never()).save(any());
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
