package de.pnnit.directwerk.job;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.core.service.MembershipPermissionService;
import de.pnnit.directwerk.modules.podcast.exception.SeriesNotFoundException;
import de.pnnit.directwerk.modules.podcast.service.SeriesPurgeService;
import de.pnnit.directwerk.modules.queue.JobStatus;
import de.pnnit.directwerk.modules.queue.QueueJob;
import de.pnnit.directwerk.modules.queue.QueueNames;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import de.pnnit.directwerk.security.SecurityUtils;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import tools.jackson.databind.ObjectMapper;

class SeriesPurgeJobHandlerTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final SeriesPurgeService seriesPurgeService = mock(SeriesPurgeService.class);
    private final MembershipPermissionService permissionService = mock(MembershipPermissionService.class);
    private final SeriesPurgeJobHandler handler = new SeriesPurgeJobHandler(
            objectMapper, seriesPurgeService, permissionService);

    @Test
    void runsPurgeAsTheRequestingEditor() {
        DirectwerkUserPrincipal requester = requester();
        when(permissionService.principalForMember(10L, 7L)).thenReturn(Optional.of(requester));
        when(seriesPurgeService.purge(10L, 4L, "show")).thenAnswer(invocation -> {
            assertThat(SecurityUtils.currentPrincipal()).isEqualTo(requester);
            return new SeriesPurgeService.SeriesPurgeResult(4L, 3, 1, List.of(21L), List.of(20L));
        });

        handler.handle(job(new SeriesPurgeJobPayload(4L, "show", 7L)));

        verify(seriesPurgeService).purge(10L, 4L, "show");
        assertThat(SecurityUtils.currentPrincipal()).isNull();
    }

    @Test
    void completesWhenSeriesIsAlreadyGone() {
        when(permissionService.principalForMember(10L, 7L)).thenReturn(Optional.of(requester()));
        when(seriesPurgeService.purge(10L, 4L, "show")).thenThrow(new SeriesNotFoundException(4L));

        assertThatCode(() -> handler.handle(job(new SeriesPurgeJobPayload(4L, "show", 7L))))
                .doesNotThrowAnyException();
    }

    @Test
    void rejectsPayloadWithoutSeriesOrSlug() {
        assertThatThrownBy(() -> handler.handle(job(new SeriesPurgeJobPayload(null, "show", 7L))))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> handler.handle(job(new SeriesPurgeJobPayload(4L, " ", 7L))))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void failsWhenRequesterIsNoLongerAnActiveMember() {
        when(permissionService.principalForMember(10L, 7L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> handler.handle(job(new SeriesPurgeJobPayload(4L, "show", 7L))))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("not an active member");
    }

    private static DirectwerkUserPrincipal requester() {
        return new DirectwerkUserPrincipal(
                7L, "editor@example.com", "hash", 10L,
                List.of(new SimpleGrantedAuthority("ROLE_EDITOR")));
    }

    private QueueJob job(SeriesPurgeJobPayload payload) {
        Instant now = Instant.parse("2026-07-18T10:00:00Z");
        return new QueueJob(
                UUID.randomUUID(),
                QueueNames.PODCAST_SERIES_PURGE,
                objectMapper.valueToTree(payload),
                0,
                JobStatus.PROCESSING,
                now,
                0,
                5,
                null,
                null,
                null,
                10L,
                null,
                null,
                now,
                now
        );
    }
}
