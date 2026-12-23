package de.pnnit.directwerk.modules.core.service;

import de.pnnit.directwerk.modules.core.audit.PlatformAuditActions;
import de.pnnit.directwerk.modules.core.audit.PlatformAuditService;
import de.pnnit.directwerk.modules.core.exception.ConflictException;
import de.pnnit.directwerk.modules.core.exception.ConflictCodes;
import de.pnnit.directwerk.modules.core.entity.InvitationType;
import de.pnnit.directwerk.modules.core.entity.MembershipStatus;
import de.pnnit.directwerk.modules.core.entity.Role;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantMembership;
import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.core.entity.UserStatus;
import de.pnnit.directwerk.modules.core.repository.TenantMembershipRepository;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.core.util.EmailNormalizer;
import de.pnnit.directwerk.modules.email.TransactionalEmailNotifier;
import java.time.Instant;
import java.util.EnumSet;
import java.util.Map;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

@Service
@RequiredArgsConstructor
public class TenantInvitationService {

    private static final Logger log = LoggerFactory.getLogger(TenantInvitationService.class);
    private static final Set<Role> INVITABLE_ROLES = EnumSet.of(
            Role.TENANT_ADMIN,
            Role.EDITOR,
            Role.SUBSCRIBER,
            Role.GUEST
    );

    private final TenantRepository tenantRepository;
    private final TenantMembershipRepository tenantMembershipRepository;
    private final InvitationTokenService invitationTokenService;
    private final TransactionalEmailNotifier transactionalEmailNotifier;
    private final UserProvisioningService userProvisioningService;
    private final PlatformAuditService platformAuditService;
    private final MembershipPermissionService membershipPermissionService;
    private final TenantMembershipLock tenantMembershipLock;

    @Transactional
    public InvitationResult invite(Long tenantId, String email, String name, String roleName) {
        if (!StringUtils.hasText(email)) {
            throw new IllegalArgumentException("Email is required");
        }
        if (!StringUtils.hasText(roleName)) {
            throw new IllegalArgumentException("Role is required");
        }

        Role role;
        try {
            role = Role.valueOf(roleName.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            throw new IllegalArgumentException("Unknown role: " + roleName, ex);
        }
        if (!INVITABLE_ROLES.contains(role)) {
            throw new IllegalArgumentException("Role cannot be invited: " + role.name());
        }

        tenantMembershipLock.acquire(tenantId);
        String normalizedEmail = EmailNormalizer.normalize(email);
        Tenant tenant = tenantRepository.findById(tenantId)
                .orElseThrow(() -> new IllegalArgumentException("Tenant not found"));

        User user = userProvisioningService.findOrCreatePendingUser(normalizedEmail, name);

        Optional<TenantMembership> existingMembership = tenantMembershipRepository
                .findByUserIdAndTenantId(user.getId(), tenant.getId());
        if (existingMembership.map(membership -> membership.getStatus() == MembershipStatus.ACTIVE).orElse(false)) {
            throw new ConflictException(ConflictCodes.USER_ALREADY_MEMBER, "User is already an active member of this tenant");
        }

        // A re-invite of an existing (necessarily non-ACTIVE) membership is a fresh grant: any
        // DENY/OTHERS_ONLY rows from the old membership would silently reactivate on acceptance
        // (#1414), even when the role itself did not change.
        boolean clearStaleRestrictions = existingMembership.isPresent();
        TenantMembership membership = existingMembership.orElseGet(() -> {
            TenantMembership created = new TenantMembership();
            created.setUser(user);
            created.setTenant(tenant);
            return created;
        });

        membership.setRoles(EnumSet.of(role));
        membership.setStatus(MembershipStatus.INVITED);
        membership.setInvitedAt(Instant.now());
        membership.setAcceptedAt(null);
        membership = tenantMembershipRepository.save(membership);
        if (clearStaleRestrictions) {
            membershipPermissionService.clearForMembership(tenant.getId(), membership.getId());
        }

        // Active users already have credentials — issue a join-only invite (no password setup).
        InvitationType invitationType = user.getStatus() == UserStatus.ACTIVE
                ? InvitationType.TENANT_JOIN
                : InvitationType.TENANT_MEMBER;
        String inviteToken = invitationTokenService.issue(user, membership, invitationType);
        deliverInvitation(
                tenant.getId(),
                user.getEmail(),
                user.getName(),
                tenant.getName(),
                tenant.getSlug(),
                role.name(),
                inviteToken
        );
        platformAuditService.record(
                PlatformAuditActions.USER_INVITED,
                tenant.getId(),
                Map.of("email", user.getEmail(), "role", role.name())
        );
        return new InvitationResult(user.getEmail(), role.name(), membership.getStatus().name(), inviteToken);
    }

    /**
     * Re-issues an invitation email for a pending tenant membership.
     */
    @Transactional
    public InvitationResult resendInvite(Long tenantId, Long userId) {
        tenantMembershipLock.acquire(tenantId);
        TenantMembership membership = tenantMembershipRepository.findByTenantIdAndUserId(tenantId, userId)
                .orElseThrow(() -> new IllegalArgumentException("Tenant membership not found"));
        if (membership.getStatus() != MembershipStatus.INVITED) {
            throw new ConflictException(
                    ConflictCodes.INVALID_MEMBERSHIP_STATE,
                    "Only invited users can receive a resent invitation"
            );
        }

        User user = membership.getUser();
        Tenant tenant = membership.getTenant();
        Role role = membership.getRoles().stream()
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("Invited membership has no role"));

        membership.setInvitedAt(Instant.now());
        tenantMembershipRepository.save(membership);

        InvitationType invitationType = user.getStatus() == UserStatus.ACTIVE
                ? InvitationType.TENANT_JOIN
                : InvitationType.TENANT_MEMBER;
        String inviteToken = invitationTokenService.issue(user, membership, invitationType);
        deliverInvitation(
                tenant.getId(),
                user.getEmail(),
                user.getName(),
                tenant.getName(),
                tenant.getSlug(),
                role.name(),
                inviteToken
        );
        platformAuditService.record(
                PlatformAuditActions.USER_INVITED,
                tenant.getId(),
                Map.of("email", user.getEmail(), "role", role.name(), "resend", true)
        );
        return new InvitationResult(user.getEmail(), role.name(), membership.getStatus().name(), inviteToken);
    }

    private void deliverInvitation(
            Long tenantId,
            String email,
            String recipientName,
            String tenantName,
            String tenantSlug,
            String role,
            String inviteToken
    ) {
        transactionalEmailNotifier.sendTenantInvitation(
                tenantId,
                email,
                recipientName,
                tenantName,
                role,
                inviteToken,
                InvitationTokenService.tokenLifetime()
        );
        log.info("Invitation queued for tenant={} role={}", tenantSlug, role);
    }

    public record InvitationResult(String email, String role, String status, String inviteToken) {
    }
}
