package de.pnnit.directwerk.controller.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.podcast.access.SubscriberPortalAccessService;
import de.pnnit.directwerk.api.response.Response;
import de.pnnit.directwerk.controller.auth.MeDownloadsController.DownloadView;
import de.pnnit.directwerk.modules.digital.entity.AssetStatus;
import de.pnnit.directwerk.modules.digital.entity.AssetType;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import de.pnnit.directwerk.security.RoleConstants;
import java.net.URI;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

@ExtendWith(MockitoExtension.class)
class MeDownloadsControllerTest {

    @Mock
    private SubscriberPortalAccessService subscriberContentAccessService;

    private MeDownloadsController controller;

    @BeforeEach
    void setUp() {
        controller = new MeDownloadsController(subscriberContentAccessService);
    }

    @Test
    void listDownloadsMapsAccessResultsToViews() throws Exception {
        DirectwerkUserPrincipal principal = principal(1L, 5L);
        MediaAsset ready = asset(71L, AssetStatus.READY, "bonus.pdf");
        when(subscriberContentAccessService.listDownloadPage(principal, 0, 50)).thenReturn(
                new SubscriberPortalAccessService.DownloadPage(List.of(
                        new SubscriberPortalAccessService.AssetDownload(
                                ready,
                                URI.create("https://cdn.example.test/bonus.pdf").toURL(), null)),
                        true));

        ResponseEntity<Response<List<DownloadView>>> response = controller.listDownloads(principal, 0, 50);

        assertThat(response.getStatusCode().value()).isEqualTo(200);
        assertThat(response.getBody().data()).hasSize(1);
        assertThat(response.getBody().data().getFirst().title()).isEqualTo("bonus.pdf");
        assertThat(response.getBody().data().getFirst().downloadUrl())
                .isEqualTo("https://cdn.example.test/bonus.pdf");
        assertThat(response.getBody().metadata()).containsEntry("hasMore", true)
                .containsEntry("offset", 0)
                .containsEntry("limit", 50);
    }

    @Test
    void listDownloadsReturnsEmptyListWhenNothingAccessible() {
        DirectwerkUserPrincipal principal = principal(1L, 5L);
        // Fail-closed skipping lives in the access module; the controller sees an empty list.
        when(subscriberContentAccessService.listDownloadPage(principal, 0, 50))
                .thenReturn(new SubscriberPortalAccessService.DownloadPage(List.of(), false));

        ResponseEntity<Response<List<DownloadView>>> response = controller.listDownloads(principal, 0, 50);

        assertThat(response.getBody().data()).isEmpty();
    }

    private static DirectwerkUserPrincipal principal(Long userId, Long tenantId) {
        return new DirectwerkUserPrincipal(
                userId,
                "user-" + userId + "@example.test",
                "hash",
                tenantId,
                List.of(new SimpleGrantedAuthority(RoleConstants.SUBSCRIBER))
        );
    }

    private static MediaAsset asset(Long id, AssetStatus status, String filename) {
        MediaAsset mediaAsset = new MediaAsset();
        mediaAsset.setId(id);
        mediaAsset.setStatus(status);
        mediaAsset.setAssetType(AssetType.DOCUMENT);
        mediaAsset.setOriginalFilename(filename);
        mediaAsset.setMimeType("application/pdf");
        mediaAsset.setSizeBytes(1024L);
        return mediaAsset;
    }
}
