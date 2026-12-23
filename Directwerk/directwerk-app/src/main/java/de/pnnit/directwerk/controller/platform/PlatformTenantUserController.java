package de.pnnit.directwerk.controller.platform;

import de.pnnit.directwerk.api.dto.EffectiveRightsView;
import de.pnnit.directwerk.api.dto.InvitationResponseMapper;
import de.pnnit.directwerk.api.dto.PermissionRestrictionView;
import de.pnnit.directwerk.api.response.Response;
import de.pnnit.directwerk.modules.core.service.MembershipPermissionService;
import de.pnnit.directwerk.modules.core.service.TenantInvitationService;
import de.pnnit.directwerk.modules.core.service.TenantMembershipManagementService;
import de.pnnit.directwerk.modules.core.service.TenantUserQueryService;
import de.pnnit.directwerk.modules.core.service.TenantUserQueryService.TenantUserPage;
import de.pnnit.directwerk.modules.core.service.TenantUserQueryService.TenantUserView;
import de.pnnit.directwerk.multitenancy.TenantContext;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import io.swagger.v3.oas.annotations.responses.ApiResponse;

@RestController
@Validated
@PreAuthorize("hasRole('PLATFORM_ADMIN')")
@RequestMapping("/api/v1/platform/tenants/{tenantId}/users")
public class PlatformTenantUserController {

    private final TenantUserQueryService tenantUserQueryService;
    private final TenantInvitationService tenantInvitationService;
    private final TenantMembershipManagementService tenantMembershipManagementService;
    private final MembershipPermissionService membershipPermissionService;
    private final InvitationResponseMapper invitationResponseMapper;

    public PlatformTenantUserController(
            TenantUserQueryService tenantUserQueryService,
            TenantInvitationService tenantInvitationService,
            TenantMembershipManagementService tenantMembershipManagementService,
            MembershipPermissionService membershipPermissionService,
            InvitationResponseMapper invitationResponseMapper
    ) {
        this.tenantUserQueryService = tenantUserQueryService;
        this.tenantInvitationService = tenantInvitationService;
        this.tenantMembershipManagementService = tenantMembershipManagementService;
        this.membershipPermissionService = membershipPermissionService;
        this.invitationResponseMapper = invitationResponseMapper;
    }

    /**
     * Lists one page of members for a tenant (#561).
     *
     * @param page zero-based page index
     * @param size page size, 1-100
     * @param q    optional case-insensitive email/name search
     */
    @GetMapping
    ResponseEntity<Response<TenantUserListResponse>> listUsers(
            @PathVariable Long tenantId,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "50") @Min(1) @Max(100) int size,
            @RequestParam(required = false) @Size(max = 100) String q
    ) {
        TenantUserPage userPage = tenantUserQueryService.listTenantUsers(tenantId, page, size, q);
        return ResponseEntity.ok(Response.ok(
                new TenantUserListResponse(userPage.content()),
                Map.of(
                        "page", userPage.page(),
                        "size", userPage.size(),
                        "totalElements", userPage.totalElements()
                )
        ));
    }

    @ApiResponse(responseCode = "201", description = "Created")
    @PostMapping("/invite")
    ResponseEntity<Response<de.pnnit.directwerk.api.dto.InviteUserResponse>> inviteUser(
            @PathVariable Long tenantId,
            @Valid @RequestBody InviteTenantUserRequest request
    ) {
                TenantInvitationService.InvitationResult invitation = tenantInvitationService.invite(
                tenantId,
                request.email(),
                request.name(),
                request.role()
        );
        return invitationResponseMapper.toCreatedResponse(invitation);
    }

    /**
     * Deactivates a user's membership in the given tenant.
     *
     * @param tenantId the tenant the membership belongs to
     * @param userId   the identifier of the user to deactivate
     * @return the updated membership view
     */
    @PostMapping("/{userId}/deactivate")
    ResponseEntity<Response<TenantUserView>> deactivateUser(
            @PathVariable Long tenantId,
            @PathVariable Long userId
    ) {
        return ResponseEntity.ok(Response.ok(
                tenantMembershipManagementService.deactivateMembership(tenantId, userId)
        ));
    }

    /**
     * Reactivates a previously deactivated user's membership in the given tenant.
     *
     * @param tenantId the tenant the membership belongs to
     * @param userId   the identifier of the user to reactivate
     * @return the updated membership view
     */
    @PostMapping("/{userId}/reactivate")
    ResponseEntity<Response<TenantUserView>> reactivateUser(
            @PathVariable Long tenantId,
            @PathVariable Long userId
    ) {
        return ResponseEntity.ok(Response.ok(
                tenantMembershipManagementService.reactivateMembership(tenantId, userId)
        ));
    }

    /**
     * Re-sends an invitation email for a pending tenant membership.
     */
    @ApiResponse(responseCode = "201", description = "Created")
    @PostMapping("/{userId}/resend-invite")
    ResponseEntity<Response<de.pnnit.directwerk.api.dto.InviteUserResponse>> resendInvite(
            @PathVariable Long tenantId,
            @PathVariable Long userId
    ) {
        TenantInvitationService.InvitationResult invitation = tenantInvitationService.resendInvite(
                tenantId,
                userId
        );
        return invitationResponseMapper.toCreatedResponse(invitation);
    }

    @PatchMapping("/{userId}")
    ResponseEntity<Response<TenantUserView>> updateUserRole(
            @PathVariable Long tenantId,
            @PathVariable Long userId,
            @Valid @RequestBody UpdateTenantUserRoleRequest request
    ) {
        return ResponseEntity.ok(Response.ok(
                tenantMembershipManagementService.updateRole(tenantId, userId, request.role())
        ));
    }

    /**
     * Read-only effective rights of one member for the platform RBAC overview.
     * Computed server-side, same matrix as the tenant dashboard.
     */
    @GetMapping("/{userId}/effective-rights")
    ResponseEntity<Response<EffectiveRightsView>> effectiveRights(
            @PathVariable Long tenantId,
            @PathVariable Long userId
    ) {
        MembershipPermissionService.MemberRights rights = TenantContext.callWithTenant(
                tenantId,
                () -> membershipPermissionService.effectiveRightsForMember(tenantId, userId));
        return ResponseEntity.ok(Response.ok(toView(rights)));
    }

    /**
     * Batch variant of {@link #effectiveRights} (#345). The platform tenant page shows one rights
     * row per editor, so calling the single-member route per editor cost one HTTP round trip (and
     * three queries) each; this resolves the whole page in one request and three queries.
     *
     * <p>Ids without a membership are omitted rather than failing the batch.
     */
    @GetMapping("/effective-rights")
    ResponseEntity<Response<List<EffectiveRightsView>>> effectiveRightsBatch(
            @PathVariable Long tenantId,
            @RequestParam @Size(max = 200) List<Long> userIds
    ) {
        List<EffectiveRightsView> views = TenantContext.callWithTenant(
                        tenantId,
                        () -> membershipPermissionService.effectiveRightsForMembers(tenantId, userIds))
                .stream()
                .map(PlatformTenantUserController::toView)
                .toList();
        return ResponseEntity.ok(Response.ok(views));
    }

    private static EffectiveRightsView toView(MembershipPermissionService.MemberRights rights) {
        List<PermissionRestrictionView> restrictions = rights.restrictions().stream()
                .map(override -> new PermissionRestrictionView(
                        override.getEntityType(), override.getOperation(), override.getScope()))
                .toList();
        return new EffectiveRightsView(
                rights.userId(), rights.roles(), restrictions, rights.effective());
    }

    public record TenantUserListResponse(List<TenantUserView> content) {
    }

    public record InviteTenantUserRequest(
            @NotBlank @Email @Size(max = 255) String email,
            @Size(max = 255) String name,
            @NotBlank String role
    ) {
    }

    public record UpdateTenantUserRoleRequest(@NotBlank String role) {
    }
}
