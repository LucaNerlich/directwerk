package de.pnnit.directwerk.modules.podcast.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.podcast.entity.EpisodeStatus;
import de.pnnit.directwerk.modules.podcast.entity.Format;
import de.pnnit.directwerk.modules.podcast.entity.SeriesStatus;
import de.pnnit.directwerk.modules.podcast.exception.FormatNotFoundException;
import de.pnnit.directwerk.modules.podcast.job.RssFeedRefreshJobProducer;
import de.pnnit.directwerk.modules.podcast.repository.EpisodeRepository;
import de.pnnit.directwerk.modules.podcast.repository.FormatRepository;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Pageable;

@ExtendWith(MockitoExtension.class)
class FormatServiceTest {

    @Mock
    private FormatRepository formatRepository;

    @Mock
    private EpisodeRepository episodeRepository;

    @Mock
    private TenantRepository tenantRepository;

    @Mock
    private RssFeedRefreshJobProducer rssFeedRefreshScheduler;

    @Mock
    private PodcastCoverAssetResolver podcastCoverAssetResolver;

    private FormatService formatService;
    private Tenant tenant;

    @BeforeEach
    void setUp() {
        formatService = new FormatService(
                formatRepository,
                episodeRepository,
                tenantRepository,
                podcastCoverAssetResolver,
                rssFeedRefreshScheduler
        );
        tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
    }

    @Test
    void createFormatNormalizesSlugAndDefaultsActive() {
        when(tenantRepository.getReferenceById(10L)).thenReturn(tenant);
        when(formatRepository.existsByTenantIdAndSlug(10L, "bonus")).thenReturn(false);
        when(formatRepository.save(any(Format.class))).thenAnswer(invocation -> invocation.getArgument(0));

        Format created = formatService.createFormat(
                10L,
                "Bonus",
                "Bonus",
                "Extra episodes",
                2,
                5,
                null
        );

        assertThat(created.getSlug()).isEqualTo("bonus");
        assertThat(created.getName()).isEqualTo("Bonus");
        assertThat(created.getRequiredLevelSortOrder()).isEqualTo(2);
        assertThat(created.getSortOrder()).isEqualTo(5);
        assertThat(created.isActive()).isTrue();
        verify(formatRepository).save(created);
    }

    @Test
    void createFormatRejectsDuplicateSlug() {
        when(formatRepository.existsByTenantIdAndSlug(10L, "bonus")).thenReturn(true);

        assertThatThrownBy(() -> formatService.createFormat(10L, "bonus", "Bonus", null, null, null, null))
                .isInstanceOf(de.pnnit.directwerk.modules.core.exception.ConflictException.class)
                .hasMessageContaining("bonus");
    }

    @Test
    void createFormatRejectedWhenScheduledEpisodesHaveNoFormat() {
        when(formatRepository.existsByTenantIdAndSlug(10L, "bonus")).thenReturn(false);
        when(episodeRepository.existsByTenantIdAndStatusAndFormatsEmpty(10L, EpisodeStatus.SCHEDULED))
                .thenReturn(true);

        assertThatThrownBy(() -> formatService.createFormat(10L, "bonus", "Bonus", null, null, null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("scheduled");
        verify(formatRepository, never()).save(any(Format.class));
    }

    @Test
    void reactivatingFormatIsRejectedWhenScheduledEpisodesHaveNoFormat() {
        Format format = format(1L, false);
        when(formatRepository.findByIdAndTenantIdForUpdate(1L, 10L)).thenReturn(Optional.of(format));
        when(episodeRepository.existsByTenantIdAndStatusAndFormatsEmpty(10L, EpisodeStatus.SCHEDULED))
                .thenReturn(true);

        assertThatThrownBy(() -> formatService.updateFormat(10L, 1L, null, null, null, null, null, true, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("scheduled");
        assertThat(format.isActive()).isFalse();
        verify(formatRepository, never()).save(any(Format.class));
        verify(rssFeedRefreshScheduler, never()).requestRefreshAfterCommit(10L);
    }

    @Test
    void listFormatsCanFilterToActiveOnly() {
        Format active = format(1L, true);
        when(formatRepository.findByTenantIdAndActiveTrueOrderBySortOrderAscIdAsc(10L))
                .thenReturn(List.of(active));

        assertThat(formatService.listFormats(10L, true)).containsExactly(active);
    }

    @Test
    void listPublicFormatsPassesTheOffsetToTheRepository() {
        when(formatRepository.findPublicFormatsByTenantId(
                eq(10L),
                eq(EpisodeStatus.PUBLISHED),
                eq(SeriesStatus.PUBLISHED),
                any(Pageable.class)))
                .thenReturn(List.of());
        ArgumentCaptor<Pageable> page = ArgumentCaptor.forClass(Pageable.class);

        formatService.listPublicFormats(10L, 25, 30);

        verify(formatRepository).findPublicFormatsByTenantId(
                eq(10L),
                eq(EpisodeStatus.PUBLISHED),
                eq(SeriesStatus.PUBLISHED),
                page.capture());
        assertThat(page.getValue().getPageSize()).isEqualTo(25);
        assertThat(page.getValue().getOffset()).isEqualTo(30);
    }

    @Test
    void deactivateFormatIsRejectedWhenScheduledEpisodesUseIt() {
        Format format = format(1L, true);
        when(formatRepository.findByIdAndTenantIdForUpdate(1L, 10L)).thenReturn(Optional.of(format));
        when(episodeRepository.existsByTenantIdAndFormatsIdAndStatus(10L, 1L, EpisodeStatus.SCHEDULED))
                .thenReturn(true);

        assertThatThrownBy(() -> formatService.deactivateFormat(10L, 1L))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("scheduled");
        assertThat(format.isActive()).isTrue();
        verify(formatRepository, never()).save(any(Format.class));
        verify(rssFeedRefreshScheduler, never()).requestRefreshAfterCommit(10L);
    }

    @Test
    void deactivateFormatMarksInactive() {
        Format format = format(1L, true);
        when(formatRepository.findByIdAndTenantIdForUpdate(1L, 10L)).thenReturn(Optional.of(format));
        when(formatRepository.save(any(Format.class))).thenAnswer(invocation -> invocation.getArgument(0));

        Format deactivated = formatService.deactivateFormat(10L, 1L);

        assertThat(deactivated.isActive()).isFalse();
        verify(rssFeedRefreshScheduler).requestRefreshAfterCommit(10L);
    }

    @Test
    void updateFormatRequiredLevelRequestsRssRefresh() {
        Format format = format(1L, true);
        format.setRequiredLevelSortOrder(1);
        when(formatRepository.findByIdAndTenantIdForUpdate(1L, 10L)).thenReturn(Optional.of(format));
        when(formatRepository.save(any(Format.class))).thenAnswer(invocation -> invocation.getArgument(0));

        formatService.updateFormat(10L, 1L, null, null, null, 3, null, null, null);

        verify(rssFeedRefreshScheduler).requestRefreshAfterCommit(10L);
    }

    @Test
    void updateFormatNameDoesNotRequestRssRefresh() {
        Format format = format(1L, true);
        when(formatRepository.findByIdAndTenantIdForUpdate(1L, 10L)).thenReturn(Optional.of(format));
        when(formatRepository.save(any(Format.class))).thenAnswer(invocation -> invocation.getArgument(0));

        formatService.updateFormat(10L, 1L, null, "Renamed", null, null, null, null, null);

        verify(rssFeedRefreshScheduler, never()).requestRefreshAfterCommit(10L);
    }

    @Test
    void updateFormatSortOrderChangeRequestsRssRefresh() {
        Format format = format(1L, true);
        format.setSortOrder(0);
        when(formatRepository.findByIdAndTenantIdForUpdate(1L, 10L)).thenReturn(Optional.of(format));
        when(formatRepository.save(any(Format.class))).thenAnswer(invocation -> invocation.getArgument(0));

        formatService.updateFormat(10L, 1L, null, null, null, null, 2, null, null);

        verify(rssFeedRefreshScheduler).requestRefreshAfterCommit(10L);
    }

    @Test
    void updateFormatUnchangedSortOrderDoesNotRequestRssRefresh() {
        Format format = format(1L, true);
        format.setSortOrder(1);
        when(formatRepository.findByIdAndTenantIdForUpdate(1L, 10L)).thenReturn(Optional.of(format));
        when(formatRepository.save(any(Format.class))).thenAnswer(invocation -> invocation.getArgument(0));

        formatService.updateFormat(10L, 1L, null, null, null, null, 1, null, null);

        verify(rssFeedRefreshScheduler, never()).requestRefreshAfterCommit(10L);
    }

    @Test
    void updateFormatThrowsWhenMissing() {
        when(formatRepository.findByIdAndTenantIdForUpdate(404L, 10L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> formatService.updateFormat(10L, 404L, null, null, null, null, null, null, null))
                .isInstanceOf(FormatNotFoundException.class);
    }

    private Format format(Long id, boolean active) {
        Format format = new Format();
        format.setId(id);
        format.setTenant(tenant);
        format.setSlug("main");
        format.setName("Main");
        format.setActive(active);
        return format;
    }
}
