package de.pnnit.directwerk.controller.studio;

import de.pnnit.directwerk.api.dto.StudioOverviewView;
import de.pnnit.directwerk.api.response.Response;
import de.pnnit.directwerk.studio.StudioOverviewService;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import de.pnnit.directwerk.security.SecurityUtils;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@PreAuthorize("hasAnyRole('EDITOR', 'TENANT_ADMIN')")
@RequestMapping("/api/v1/studio/overview")
public class StudioOverviewController {

    private final StudioOverviewService studioOverviewService;

    public StudioOverviewController(StudioOverviewService studioOverviewService) {
        this.studioOverviewService = studioOverviewService;
    }

    @GetMapping
    ResponseEntity<Response<StudioOverviewView>> overview(
            @AuthenticationPrincipal DirectwerkUserPrincipal principal
    ) {
        DirectwerkUserPrincipal user = SecurityUtils.requireTenantPrincipal(principal);
        return ResponseEntity.ok(Response.ok(studioOverviewService.overview(user.tenantId())));
    }
}
