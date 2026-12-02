package de.pnnit.directwerk.controller.auth;

import de.pnnit.directwerk.modules.podcast.access.SubscriberPortalAccessService;
import de.pnnit.directwerk.api.response.Response;
import de.pnnit.directwerk.modules.core.RequiresModule;
import de.pnnit.directwerk.modules.digital.BonusContentModule;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import de.pnnit.directwerk.security.SecurityUtils;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@PreAuthorize("isAuthenticated()")
@RequestMapping("/api/v1/me/downloads")
public class MeDownloadsController {

    private final SubscriberPortalAccessService subscriberContentAccessService;

    public MeDownloadsController(SubscriberPortalAccessService subscriberContentAccessService) {
        this.subscriberContentAccessService = subscriberContentAccessService;
    }

    @GetMapping
    @RequiresModule(BonusContentModule.KEY)
    ResponseEntity<Response<List<DownloadView>>> listDownloads(
            @AuthenticationPrincipal DirectwerkUserPrincipal principal,
            @RequestParam(defaultValue = "0") @Min(0) int offset,
            @RequestParam(defaultValue = "50") @Min(1) @Max(50) int limit
    ) {
        DirectwerkUserPrincipal user = SecurityUtils.requireTenantPrincipal(principal);
        SubscriberPortalAccessService.DownloadPage page =
                subscriberContentAccessService.listDownloadPage(user, offset, limit);
        List<DownloadView> downloads = page.downloads().stream()
                .map(download -> {
                    var asset = download.asset();
                    String title = download.title() != null && !download.title().isBlank()
                            ? download.title()
                            : (asset.getOriginalFilename() != null
                                    ? asset.getOriginalFilename()
                                    : ("Datei #" + asset.getId()));
                    return new DownloadView(
                            asset.getId(),
                            title,
                            asset.getAssetType().name(),
                            asset.getMimeType(),
                            asset.getSizeBytes(),
                            download.url().toString()
                    );
                })
                .toList();
        return ResponseEntity.ok(Response.ok(
                downloads,
                Map.of("offset", offset, "limit", limit, "hasMore", page.hasMore())
        ));
    }

    public record DownloadView(
            Long id,
            String title,
            String assetType,
            String mimeType,
            Long sizeBytes,
            String downloadUrl
    ) {
    }
}
