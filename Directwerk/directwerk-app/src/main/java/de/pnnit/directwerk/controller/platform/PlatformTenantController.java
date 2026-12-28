package de.pnnit.directwerk.controller.platform;

import de.pnnit.directwerk.api.dto.DomainView;
import de.pnnit.directwerk.api.response.Response;
import de.pnnit.directwerk.config.DirectwerkConfig;
import de.pnnit.directwerk.modules.core.entity.TenantBranding;
import de.pnnit.directwerk.modules.core.entity.TenantDomain;
import de.pnnit.directwerk.modules.core.service.TenantBrandingService;
import de.pnnit.directwerk.modules.core.service.TenantDomainService;
import de.pnnit.directwerk.modules.core.service.TenantInvitationService;
import de.pnnit.directwerk.modules.core.service.TenantManagementService;
import de.pnnit.directwerk.modules.core.service.TenantManagementService.TenantPage;
import de.pnnit.directwerk.modules.core.service.TenantManagementService.TenantCreationResult;
import de.pnnit.directwerk.modules.core.service.TenantManagementService.TenantDetailView;
import de.pnnit.directwerk.modules.core.service.TenantManagementService.TenantListItemView;
import de.pnnit.directwerk.modules.core.service.TenantUploadLimits;
import de.pnnit.directwerk.modules.core.util.SlugNormalizer;
import java.util.Map;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.RestController;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import io.swagger.v3.oas.annotations.responses.ApiResponse;

@RestController
@Validated
@PreAuthorize("hasRole('PLATFORM_ADMIN')")
@RequestMapping("/api/v1/platform/tenants")
public class PlatformTenantController {

    private final TenantManagementService tenantManagementService;
    private final TenantDomainService tenantDomainService;
    private final TenantBrandingService tenantBrandingService;
    private final DirectwerkConfig directwerkConfig;
    private final PlatformTenantStatsService platformTenantStatsService;

    public PlatformTenantController(
            TenantManagementService tenantManagementService,
            TenantDomainService tenantDomainService,
            TenantBrandingService tenantBrandingService,
            DirectwerkConfig directwerkConfig,
            PlatformTenantStatsService platformTenantStatsService
    ) {
        this.tenantManagementService = tenantManagementService;
        this.tenantDomainService = tenantDomainService;
        this.tenantBrandingService = tenantBrandingService;
        this.directwerkConfig = directwerkConfig;
        this.platformTenantStatsService = platformTenantStatsService;
    }

    /**
     * Lists one page of tenants.
     *
     * <p>Previously the first 1000 tenants with no way to page further (#438).
     *
     * @param page  zero-based page index
     * @param size  page size, 1-100
     * @param q     optional estate-wide search over name, slug and custom domains
     * @return the page of tenants, with paging metadata in the envelope
     */
    @GetMapping
    ResponseEntity<Response<TenantListResponse>> listTenants(
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "50") @Min(1) @Max(100) int size,
            @RequestParam(required = false) @Size(max = 100) String q
    ) {
        TenantPage tenantPage = tenantManagementService.listTenants(page, size, q);
        return ResponseEntity.ok(Response.ok(
                new TenantListResponse(tenantPage.content()),
                Map.of(
                        "page", tenantPage.page(),
                        "size", tenantPage.size(),
                        "totalElements", tenantPage.totalElements()
                )
        ));
    }

    @ApiResponse(responseCode = "201", description = "Created")
    @PostMapping
    ResponseEntity<Response<TenantCreationResponse>> createTenant(@Valid @RequestBody CreateTenantRequest request) {
                TenantCreationResult result = tenantManagementService.createTenant(
                request.name(),
                request.slug(),
                request.primaryDomain(),
                request.modulePreset(),
                request.adminEmail(),
                request.adminName()
        );
        TenantDetailView tenant = result.tenant();
        TenantInvitationService.InvitationResult invitation = result.adminInvitation();
        AdminInvitationResponse adminInvitation = invitation == null
                ? null
                : new AdminInvitationResponse(
                        invitation.email(),
                        invitation.status(),
                        directwerkConfig.isExposeDevTokens() ? invitation.inviteToken() : null
                );
        return ResponseEntity.status(HttpStatus.CREATED).body(Response.created(
                new TenantCreationResponse(
                        tenant.id(),
                        tenant.slug(),
                        tenant.name(),
                        tenant.status(),
                        adminInvitation
                )
        ));
    }

    @GetMapping("/{tenantId}")
    ResponseEntity<Response<TenantDetailResponse>> getTenant(@PathVariable Long tenantId) {
        TenantDetailView tenant = tenantManagementService.getTenant(tenantId);
        PlatformTenantStatsService.TenantStatsView stats = platformTenantStatsService.statsFor(tenantId);
        return ResponseEntity.ok(Response.ok(new TenantDetailResponse(tenant, stats.episodeCount(), stats.subscriberCount())));
    }

    @PatchMapping("/{tenantId}")
    ResponseEntity<Response<TenantDetailView>> updateTenant(
            @PathVariable Long tenantId,
            @Valid @RequestBody UpdateTenantRequest request
    ) {
        boolean updateContactEmail = request.contactEmail() != null;
        return ResponseEntity.ok(Response.ok(
                tenantManagementService.updateTenant(
                        tenantId,
                        request.name(),
                        request.slug(),
                        request.contactEmail(),
                        updateContactEmail
                )
        ));
    }

    @PutMapping("/{tenantId}/upload-limits")
    ResponseEntity<Response<TenantUploadLimits>> updateUploadLimits(
            @PathVariable Long tenantId,
            @Valid @RequestBody UpdateUploadLimitsRequest request
    ) {
        return ResponseEntity.ok(Response.ok(
                tenantManagementService.updateUploadLimits(
                        tenantId,
                        new TenantUploadLimits(
                                request.maxAudioBytes(),
                                request.maxImageBytes(),
                                request.maxVideoBytes(),
                                request.maxDocumentBytes()
                        )
                )
        ));
    }

    @PostMapping("/{tenantId}/suspend")
    ResponseEntity<Response<TenantDetailView>> suspendTenant(@PathVariable Long tenantId) {
        return ResponseEntity.ok(Response.ok(tenantManagementService.suspendTenant(tenantId)));
    }

    @PostMapping("/{tenantId}/reactivate")
    ResponseEntity<Response<TenantDetailView>> reactivateTenant(@PathVariable Long tenantId) {
        return ResponseEntity.ok(Response.ok(tenantManagementService.reactivateTenant(tenantId)));
    }

    @PostMapping("/{tenantId}/domains/{host:.+}/verify")
    ResponseEntity<Response<DomainView>> forceVerifyDomain(
            @PathVariable Long tenantId,
            @PathVariable String host
    ) {
        TenantDomain domain = tenantDomainService.forceVerifyDomain(tenantId, host);
        return ResponseEntity.ok(Response.ok(new DomainView(domain.getHost(), domain.isPrimary(), domain.isVerified())));
    }

    @GetMapping("/{tenantId}/branding")
    ResponseEntity<Response<PlatformBrandingView>> getBranding(@PathVariable Long tenantId) {
        // Ensures tenant exists (404 otherwise), then returns branding incl. Umami config read-only.
        tenantManagementService.getTenant(tenantId);
        TenantBranding branding = tenantBrandingService.getBranding(tenantId);
        return ResponseEntity.ok(Response.ok(new PlatformBrandingView(
                branding.getSiteTitle(),
                branding.getUmamiWebsiteId(),
                branding.getUmamiHostUrl()
        )));
    }

    public record PlatformBrandingView(
            String siteTitle,
            String umamiWebsiteId,
            String umamiHostUrl
    ) {
    }

    public record TenantListResponse(List<TenantListItemView> content) {
    }

    public record TenantDetailResponse(
            TenantDetailView tenant,
            long episodeCount,
            long subscriberCount
    ) {
    }

    public record CreateTenantRequest(
            @NotBlank @Size(max = 255) String name,
            @NotBlank
            @Pattern(regexp = SlugNormalizer.SLUG_REGEX)
            String slug,
            String primaryDomain,
            String modulePreset,
            @Email @Size(max = 255) String adminEmail,
            @Size(max = 255) String adminName
    ) {
    }

    public record UpdateTenantRequest(
            @Size(max = 255) String name,
            @Pattern(regexp = "^$|" + SlugNormalizer.SLUG_REGEX)
            String slug,
            /** Absent leaves unchanged; blank string clears. */
            @Email @Size(max = 255) String contactEmail
    ) {
    }

    /**
     * Per-asset-type upload size overrides in bytes. A {@code null} value resets
     * that type to the platform default.
     */
    public record UpdateUploadLimitsRequest(
            @Min(1) @Max(5368709120L) Long maxAudioBytes,
            @Min(1) @Max(5368709120L) Long maxImageBytes,
            @Min(1) @Max(5368709120L) Long maxVideoBytes,
            @Min(1) @Max(5368709120L) Long maxDocumentBytes
    ) {
    }

    public record TenantCreationResponse(
            Long id,
            String slug,
            String name,
            String status,
            AdminInvitationResponse adminInvitation
    ) {
    }

    public record AdminInvitationResponse(String email, String status, String inviteToken) {
    }
}
