package de.pnnit.directwerk.controller.tenant;

import de.pnnit.directwerk.api.dto.DomainView;
import de.pnnit.directwerk.api.dto.EffectiveRightsView;
import de.pnnit.directwerk.api.dto.InvitationResponseMapper;
import de.pnnit.directwerk.api.dto.PermissionRestrictionView;
import de.pnnit.directwerk.api.dto.ReplaceRestrictionsRequest;
import de.pnnit.directwerk.api.response.Response;
import de.pnnit.directwerk.modules.core.FeatureModuleKeys;
import de.pnnit.directwerk.modules.core.RequiresModule;
import de.pnnit.directwerk.modules.core.entity.TenantBranding;
import de.pnnit.directwerk.modules.core.entity.TenantDomain;
import de.pnnit.directwerk.modules.core.service.MembershipPermissionService;
import de.pnnit.directwerk.modules.core.service.TenantBrandingService;
import de.pnnit.directwerk.modules.core.service.TenantDomainService;
import de.pnnit.directwerk.modules.core.service.TenantInvitationService;
import de.pnnit.directwerk.modules.core.service.TenantManagementService;
import de.pnnit.directwerk.modules.core.service.TenantManagementService.TenantDetailView;
import de.pnnit.directwerk.modules.core.service.TenantMembershipManagementService;
import de.pnnit.directwerk.modules.core.service.TenantUserQueryService;
import de.pnnit.directwerk.modules.core.service.TenantUserQueryService.TenantUserPage;
import de.pnnit.directwerk.modules.core.service.TenantUserQueryService.TenantUserView;
import de.pnnit.directwerk.multitenancy.TenantContext;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import io.swagger.v3.oas.annotations.responses.ApiResponse;

@RestController
@Validated
@PreAuthorize("hasRole('TENANT_ADMIN')")
@RequestMapping("/api/v1/tenant")
public class TenantAdminController {

    private final TenantBrandingService tenantBrandingService;
    private final TenantDomainService tenantDomainService;
    private final TenantInvitationService tenantInvitationService;
    private final TenantManagementService tenantManagementService;
    private final TenantUserQueryService tenantUserQueryService;
    private final TenantMembershipManagementService tenantMembershipManagementService;
    private final MembershipPermissionService membershipPermissionService;
    private final InvitationResponseMapper invitationResponseMapper;

    public TenantAdminController(
            TenantBrandingService tenantBrandingService,
            TenantDomainService tenantDomainService,
            TenantInvitationService tenantInvitationService,
            TenantManagementService tenantManagementService,
            TenantUserQueryService tenantUserQueryService,
            TenantMembershipManagementService tenantMembershipManagementService,
            MembershipPermissionService membershipPermissionService,
            InvitationResponseMapper invitationResponseMapper
    ) {
        this.tenantBrandingService = tenantBrandingService;
        this.tenantDomainService = tenantDomainService;
        this.tenantInvitationService = tenantInvitationService;
        this.tenantManagementService = tenantManagementService;
        this.tenantUserQueryService = tenantUserQueryService;
        this.tenantMembershipManagementService = tenantMembershipManagementService;
        this.membershipPermissionService = membershipPermissionService;
        this.invitationResponseMapper = invitationResponseMapper;
    }

    /**
     * Podcast-directory contact email used in generated RSS/iTunes owner tags.
     */
    @GetMapping("/contact-email")
    ResponseEntity<Response<ContactEmailView>> getContactEmail() {
        TenantDetailView tenant = tenantManagementService.getTenant(TenantContext.requireTenantId());
        return ResponseEntity.ok(Response.ok(new ContactEmailView(tenant.contactEmail())));
    }

    /**
     * Sets the podcast contact email (required). Changing the value marks podcast RSS
     * snapshots stale. Blank/null is rejected — owner tags always have an address once set
     * via this tenant-admin endpoint.
     */
    @PutMapping("/contact-email")
    ResponseEntity<Response<ContactEmailView>> updateContactEmail(
            @Valid @RequestBody ContactEmailUpdateRequest request
    ) {
        TenantDetailView tenant = tenantManagementService.updateContactEmail(
                TenantContext.requireTenantId(),
                request.contactEmail()
        );
        return ResponseEntity.ok(Response.ok(new ContactEmailView(tenant.contactEmail())));
    }

    /**
     * Retrieves the branding configuration for the current tenant.
     *
     * @return the current tenant's branding configuration
     */
    @GetMapping("/branding")
    ResponseEntity<Response<BrandingView>> getBranding() {
        TenantBranding branding = tenantBrandingService.getBranding(TenantContext.requireTenantId());
        return ResponseEntity.ok(Response.ok(toView(branding)));
    }

    @PutMapping("/branding")
    @RequiresModule(FeatureModuleKeys.WHITELABEL)
    ResponseEntity<Response<BrandingView>> updateBranding(@Valid @RequestBody BrandingUpdateRequest request) {
        TenantBranding branding = tenantBrandingService.updateBranding(
                TenantContext.requireTenantId(),
                request.siteTitle(),
                request.primaryColor(),
                request.secondaryColor(),
                request.logoUrl(),
                request.faviconUrl(),
                request.umamiWebsiteId(),
                request.umamiHostUrl()
        );
        return ResponseEntity.ok(Response.ok(toView(branding)));
    }

    @GetMapping("/domains")
    ResponseEntity<Response<List<DomainView>>> listDomains() {
        List<DomainView> domains = tenantDomainService.listDomains(TenantContext.requireTenantId()).stream()
                .map(domain -> new DomainView(domain.getHost(), domain.isPrimary(), domain.isVerified()))
                .toList();
        return ResponseEntity.ok(Response.ok(domains));
    }

    /**
     * Adds a domain to the current tenant.
     *
     * @param request the domain details, including its host and primary status
     * @return a created response containing the added domain
     */
    @ApiResponse(responseCode = "201", description = "Created")
    @PostMapping("/domains")
    ResponseEntity<Response<DomainView>> addDomain(@Valid @RequestBody AddDomainRequest request) {
        TenantDomain domain = tenantDomainService.addDomain(
                TenantContext.requireTenantId(),
                request.host(),
                request.isPrimary()
        );
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Response.created(new DomainView(domain.getHost(), domain.isPrimary(), domain.isVerified())));
    }

    /**
     * Retrieves the DNS verification challenge for a tenant domain.
     *
     * @param host the domain host for which to retrieve verification details
     * @return the domain verification challenge
     */
    @GetMapping("/domains/{host:.+}/verification")
    ResponseEntity<Response<DomainVerificationView>> getDomainVerification(@PathVariable String host) {
        TenantDomainService.DomainVerificationChallenge challenge =
                tenantDomainService.getVerificationChallenge(TenantContext.requireTenantId(), host);
        return ResponseEntity.ok(Response.ok(new DomainVerificationView(
                challenge.host(),
                challenge.token(),
                challenge.dnsTxtValue(),
                challenge.dnsNameHint()
        )));
    }

    /**
     * Verifies a tenant domain using DNS-based ownership verification.
     *
     * @param host    the domain host to verify
     * @param request the optional request (ignored - DNS verification only)
     * @return the verified domain details
     */
    @PostMapping("/domains/{host:.+}/verify")
    ResponseEntity<Response<DomainView>> verifyDomain(@PathVariable String host) {
        TenantDomain domain = tenantDomainService.verifyDomain(
                TenantContext.requireTenantId(),
                host
        );
        return ResponseEntity.ok(Response.ok(new DomainView(domain.getHost(), domain.isPrimary(), domain.isVerified())));
    }

    /**
     * Invites a user to the current tenant.
     *
     * @param request the invitation details, including the user's email, name, and role
     * @return the created invitation response, or a conflict response if the user is already a member
     */
    @ApiResponse(responseCode = "201", description = "Created")
    @PostMapping("/users/invite")
    ResponseEntity<Response<de.pnnit.directwerk.api.dto.InviteUserResponse>> inviteUser(
            @Valid @RequestBody InviteRequest request
    ) {
                TenantInvitationService.InvitationResult invitation = tenantInvitationService.invite(
                TenantContext.requireTenantId(),
                request.email(),
                request.name(),
                request.role()
        );
        return invitationResponseMapper.toCreatedResponse(invitation);
    }

    /**
     * Lists one page of tenant members (#561).
     *
     * @param page zero-based page index
     * @param size page size, 1-100
     * @param q    optional case-insensitive email/name search
     */
    @GetMapping("/users")
    ResponseEntity<Response<List<TenantUserView>>> listUsers(
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "50") @Min(1) @Max(100) int size,
            @RequestParam(required = false) @Size(max = 100) String q
    ) {
        TenantUserPage userPage = tenantUserQueryService.listTenantUsers(
                TenantContext.requireTenantId(),
                page,
                size,
                q
        );
        return ResponseEntity.ok(Response.ok(
                userPage.content(),
                Map.of(
                        "page", userPage.page(),
                        "size", userPage.size(),
                        "totalElements", userPage.totalElements()
                )
        ));
    }

    /**
     * Deactivates a user's membership in the current tenant.
     *
     * @param userId the identifier of the user to deactivate
     * @return the updated membership view
     */
    @PostMapping("/users/{userId}/deactivate")
    ResponseEntity<Response<TenantUserView>> deactivateUser(@PathVariable Long userId) {
        return ResponseEntity.ok(Response.ok(
                tenantMembershipManagementService.deactivateMembership(TenantContext.requireTenantId(), userId)
        ));
    }

    /**
     * Reactivates a previously deactivated user's membership in the current tenant.
     *
     * @param userId the identifier of the user to reactivate
     * @return the updated membership view
     */
    @PostMapping("/users/{userId}/reactivate")
    ResponseEntity<Response<TenantUserView>> reactivateUser(@PathVariable Long userId) {
        return ResponseEntity.ok(Response.ok(
                tenantMembershipManagementService.reactivateMembership(TenantContext.requireTenantId(), userId)
        ));
    }

    /**
     * Lists a member's permission restrictions (issue #148). Rows are deny-only
     * overrides of the role baseline; an empty list means unrestricted.
     */
    @GetMapping("/users/{userId}/restrictions")
    ResponseEntity<Response<List<PermissionRestrictionView>>> listRestrictions(@PathVariable Long userId) {
        Long tenantId = TenantContext.requireTenantId();
        List<PermissionRestrictionView> restrictions = membershipPermissionService
                .listForUser(tenantId, userId).stream()
                .map(override -> new PermissionRestrictionView(
                        override.getEntityType(), override.getOperation(), override.getScope()))
                .toList();
        return ResponseEntity.ok(Response.ok(restrictions));
    }

    /**
     * Atomically replaces a member's permission restrictions. An empty list lifts
     * every restriction. Restrictions only apply to editors; tenant admins always
     * keep full rights.
     */
    @PutMapping("/users/{userId}/restrictions")
    ResponseEntity<Response<List<PermissionRestrictionView>>> replaceRestrictions(
            @PathVariable Long userId,
            @Valid @RequestBody ReplaceRestrictionsRequest request
    ) {
        Long tenantId = TenantContext.requireTenantId();
        List<PermissionRestrictionView> restrictions = membershipPermissionService.replaceForUser(
                        tenantId,
                        userId,
                        request.restrictions().stream()
                                .map(input -> new MembershipPermissionService.OverrideInput(
                                        input.entityType(), input.operation(), input.scope()))
                                .toList()).stream()
                .map(override -> new PermissionRestrictionView(
                        override.getEntityType(), override.getOperation(), override.getScope()))
                .toList();
        return ResponseEntity.ok(Response.ok(restrictions));
    }

    /**
     * Resolves a member's effective rights matrix for the RBAC dashboard and
     * studio UI adaptation. Computed server-side so the UI cannot drift from
     * the backend matrix.
     */
    @GetMapping("/users/{userId}/effective-rights")
    ResponseEntity<Response<EffectiveRightsView>> effectiveRights(@PathVariable Long userId) {
        Long tenantId = TenantContext.requireTenantId();
        MembershipPermissionService.MemberRights rights =
                membershipPermissionService.effectiveRightsForMember(tenantId, userId);
        List<PermissionRestrictionView> restrictions = rights.restrictions().stream()
                .map(override -> new PermissionRestrictionView(
                        override.getEntityType(), override.getOperation(), override.getScope()))
                .toList();
        return ResponseEntity.ok(Response.ok(new EffectiveRightsView(
                rights.userId(), rights.roles(), restrictions, rights.effective())));
    }

    private BrandingView toView(TenantBranding branding) {
        return new BrandingView(
                branding.getSiteTitle(),
                branding.getPrimaryColor(),
                branding.getSecondaryColor(),
                branding.getLogoUrl(),
                branding.getFaviconUrl(),
                branding.getUmamiWebsiteId(),
                branding.getUmamiHostUrl()
        );
    }

    public record ContactEmailUpdateRequest(
            @NotBlank @Email @Size(max = 255) String contactEmail
    ) {
    }

    public record ContactEmailView(String contactEmail) {
    }

    public record BrandingUpdateRequest(
            @Size(max = 255) String siteTitle,
            @Pattern(regexp = "^\\s*$|^#[0-9A-Fa-f]{6}$") String primaryColor,
            @Pattern(regexp = "^\\s*$|^#[0-9A-Fa-f]{6}$") String secondaryColor,
            @Size(max = 512) String logoUrl,
            @Size(max = 512) String faviconUrl,
            // Null leaves the stored value untouched; blank/whitespace clears. Non-blank must be
            // 8–64 chars of [a-zA-Z0-9-] (covers numeric ids and real Umami website UUIDs).
            // Website id alone is valid (platform Umami host fallback); host without id is rejected.
            @Pattern(regexp = "^\\s*$|^[a-zA-Z0-9-]{8,64}$") String umamiWebsiteId,
            @Pattern(regexp = "^\\s*$|^https://[^/\\s?#@]+/?$") @Size(max = 512) String umamiHostUrl
    ) {
    }

    public record BrandingView(
            String siteTitle,
            String primaryColor,
            String secondaryColor,
            String logoUrl,
            String faviconUrl,
            String umamiWebsiteId,
            String umamiHostUrl
    ) {
    }

    public record AddDomainRequest(@NotBlank String host, boolean isPrimary) {
    }


    public record DomainVerificationView(
            String host,
            String token,
            String dnsTxtValue,
            String dnsNameHint
    ) {
    }

    public record InviteRequest(
            @NotBlank @Email @Size(max = 255) String email,
            @Size(max = 255) String name,
            @NotBlank String role
    ) {
    }
}
