package de.pnnit.directwerk.modules.core.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.core.entity.InvitationType;
import de.pnnit.directwerk.modules.core.entity.MembershipStatus;
import de.pnnit.directwerk.modules.core.entity.Role;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantMembership;
import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.core.entity.UserStatus;
import de.pnnit.directwerk.modules.core.exception.ConflictCodes;
import de.pnnit.directwerk.modules.core.exception.ConflictException;
import de.pnnit.directwerk.modules.core.repository.TenantMembershipRepository;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.email.TransactionalEmailNotifier;
import java.time.Instant;
import java.util.EnumSet;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import de.pnnit.directwerk.modules.core.audit.PlatformAuditService;

@ExtendWith(MockitoExtension.class)
class TenantInvitationServiceTest {

    @Mock
    private TenantRepository tenantRepository;

    @Mock
    private TenantMembershipRepository tenantMembershipRepository;

    @Mock
    private InvitationTokenService invitationTokenService;

    @Mock
    private TransactionalEmailNotifier transactionalEmailNotifier;

    @Mock
    private UserProvisioningService userProvisioningService;

    @Mock
    private PlatformAuditService platformAuditService;

    @Mock
    private MembershipPermissionService membershipPermissionService;

    @Mock
    private TenantMembershipLock tenantMembershipLock;

    @Mock
    private ApplicationEventPublisher eventPublisher;

    @InjectMocks
    private TenantInvitationService tenantInvitationService;

    @Test
    void inviteCreatesPendingMembershipAndReturnsInviteToken() {
        Tenant tenant = tenant(1L);
        User user = new User();
        user.setId(10L);
        user.setEmail("editor@example.com");
        user.setName("Editor");
        user.setStatus(UserStatus.PENDING_VERIFICATION);

        when(tenantRepository.findById(1L)).thenReturn(Optional.of(tenant));
        when(userProvisioningService.findOrCreatePendingUser("editor@example.com", "Editor")).thenReturn(user);
        when(tenantMembershipRepository.findByUserIdAndTenantId(10L, 1L)).thenReturn(Optional.empty());
        when(tenantMembershipRepository.save(any(TenantMembership.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(invitationTokenService.issue(any(User.class), any(TenantMembership.class), any()))
                .thenReturn("raw-invite-token");

        TenantInvitationService.InvitationResult result = tenantInvitationService.invite(
                1L,
                "editor@example.com",
                "Editor",
                "EDITOR"
        );

        ArgumentCaptor<TenantMembership> membershipCaptor = ArgumentCaptor.forClass(TenantMembership.class);
        verify(tenantMembershipRepository).save(membershipCaptor.capture());
        assertThat(membershipCaptor.getValue().getStatus()).isEqualTo(MembershipStatus.INVITED);
        assertThat(membershipCaptor.getValue().getRoles()).containsExactly(Role.EDITOR);
        assertThat(result.status()).isEqualTo("INVITED");
        assertThat(result.inviteToken()).isEqualTo("raw-invite-token");
        // Issue #572: the invite is the moment editor/admin access is granted; it belongs in the
        // platform audit trail like revocations and role changes.
        verify(platformAuditService).record(
                de.pnnit.directwerk.modules.core.audit.PlatformAuditActions.USER_INVITED,
                1L,
                java.util.Map.of("email", "editor@example.com", "role", "EDITOR")
        );
        verify(invitationTokenService).issue(eq(user), any(TenantMembership.class), eq(InvitationType.TENANT_MEMBER));
        verify(transactionalEmailNotifier).sendTenantInvitation(
                eq(1L),
                eq("editor@example.com"),
                eq("Editor"),
                eq("Tenant 1"),
                eq("EDITOR"),
                eq("raw-invite-token"),
                eq(InvitationTokenService.tokenLifetime())
        );
    }

    @Test
    void inviteAcquiresTenantAdvisoryLockBeforeReadingMembership() {
        Tenant tenant = tenant(1L);
        User user = new User();
        user.setId(10L);
        user.setEmail("editor@example.com");
        user.setName("Editor");
        user.setStatus(UserStatus.PENDING_VERIFICATION);

        when(tenantRepository.findById(1L)).thenReturn(Optional.of(tenant));
        when(userProvisioningService.findOrCreatePendingUser("editor@example.com", "Editor")).thenReturn(user);
        when(tenantMembershipRepository.findByUserIdAndTenantId(10L, 1L)).thenReturn(Optional.empty());
        when(tenantMembershipRepository.save(any(TenantMembership.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(invitationTokenService.issue(any(User.class), any(TenantMembership.class), any()))
                .thenReturn("token");

        tenantInvitationService.invite(1L, "editor@example.com", "Editor", "EDITOR");

        org.mockito.InOrder inOrder = org.mockito.Mockito.inOrder(tenantMembershipLock, tenantMembershipRepository);
        inOrder.verify(tenantMembershipLock).acquire(1L);
        inOrder.verify(tenantMembershipRepository).findByUserIdAndTenantId(10L, 1L);
    }

    @Test
    void reinvitingWithANewRoleClearsStaleRestrictions() {
        Tenant tenant = tenant(1L);
        User user = new User();
        user.setId(10L);
        user.setEmail("editor@example.com");
        user.setName("Editor");
        user.setStatus(UserStatus.PENDING_VERIFICATION);

        TenantMembership existing = new TenantMembership();
        existing.setId(50L);
        existing.setUser(user);
        existing.setTenant(tenant);
        existing.setRoles(EnumSet.of(Role.EDITOR));
        existing.setStatus(MembershipStatus.DISABLED);

        when(tenantRepository.findById(1L)).thenReturn(Optional.of(tenant));
        when(userProvisioningService.findOrCreatePendingUser("editor@example.com", "Editor")).thenReturn(user);
        when(tenantMembershipRepository.findByUserIdAndTenantId(10L, 1L)).thenReturn(Optional.of(existing));
        when(tenantMembershipRepository.save(any(TenantMembership.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(invitationTokenService.issue(any(User.class), any(TenantMembership.class), any()))
                .thenReturn("token");

        tenantInvitationService.invite(1L, "editor@example.com", "Editor", "SUBSCRIBER");

        verify(membershipPermissionService).clearForMembership(1L, 50L);
    }

    @Test
    void reinvitingWithTheSameRoleClearsExistingRestrictions() {
        Tenant tenant = tenant(1L);
        User user = new User();
        user.setId(10L);
        user.setEmail("editor@example.com");
        user.setName("Editor");
        user.setStatus(UserStatus.PENDING_VERIFICATION);

        TenantMembership existing = new TenantMembership();
        existing.setId(50L);
        existing.setUser(user);
        existing.setTenant(tenant);
        existing.setRoles(EnumSet.of(Role.EDITOR));
        existing.setStatus(MembershipStatus.DISABLED);

        when(tenantRepository.findById(1L)).thenReturn(Optional.of(tenant));
        when(userProvisioningService.findOrCreatePendingUser("editor@example.com", "Editor")).thenReturn(user);
        when(tenantMembershipRepository.findByUserIdAndTenantId(10L, 1L)).thenReturn(Optional.of(existing));
        when(tenantMembershipRepository.save(any(TenantMembership.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(invitationTokenService.issue(any(User.class), any(TenantMembership.class), any()))
                .thenReturn("token");

        tenantInvitationService.invite(1L, "editor@example.com", "Editor", "EDITOR");

        verify(membershipPermissionService).clearForMembership(1L, 50L);
    }

    @Test
    void inviteActiveUserIssuesJoinOnlyToken() {
        Tenant tenant = tenant(1L);
        User user = new User();
        user.setId(10L);
        user.setEmail("active@example.com");
        user.setName("Active");
        user.setStatus(UserStatus.ACTIVE);

        when(tenantRepository.findById(1L)).thenReturn(Optional.of(tenant));
        when(userProvisioningService.findOrCreatePendingUser("active@example.com", "Active")).thenReturn(user);
        when(tenantMembershipRepository.findByUserIdAndTenantId(10L, 1L)).thenReturn(Optional.empty());
        when(tenantMembershipRepository.save(any(TenantMembership.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(invitationTokenService.issue(any(User.class), any(TenantMembership.class), eq(InvitationType.TENANT_JOIN)))
                .thenReturn("join-token");

        TenantInvitationService.InvitationResult result = tenantInvitationService.invite(
                1L,
                "active@example.com",
                "Active",
                "EDITOR"
        );

        assertThat(result.inviteToken()).isEqualTo("join-token");
        verify(invitationTokenService).issue(eq(user), any(TenantMembership.class), eq(InvitationType.TENANT_JOIN));
    }

    @Test
    void reinviteOfAcceptedMemberClearsAcceptedAtSoCanceledInviteCannotBeReactivated() {
        Tenant tenant = tenant(1L);
        User user = new User();
        user.setId(10L);
        user.setEmail("editor@example.com");
        user.setName("Editor");
        user.setStatus(UserStatus.ACTIVE);

        TenantMembership membership = new TenantMembership();
        membership.setId(50L);
        membership.setUser(user);
        membership.setTenant(tenant);
        membership.setRoles(EnumSet.of(Role.EDITOR));
        membership.setStatus(MembershipStatus.DISABLED);
        membership.setAcceptedAt(Instant.now());

        when(tenantRepository.findById(1L)).thenReturn(Optional.of(tenant));
        when(userProvisioningService.findOrCreatePendingUser("editor@example.com", "Editor")).thenReturn(user);
        when(tenantMembershipRepository.findByUserIdAndTenantId(10L, 1L)).thenReturn(Optional.of(membership));
        when(tenantMembershipRepository.save(any(TenantMembership.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));
        when(invitationTokenService.issue(any(User.class), any(TenantMembership.class), any()))
                .thenReturn("token");
        tenantInvitationService.invite(1L, "editor@example.com", "Editor", "TENANT_ADMIN");
        assertThat(membership.getStatus()).isEqualTo(MembershipStatus.INVITED);
        assertThat(membership.getAcceptedAt()).isNull();

        TenantMembershipManagementService managementService = new TenantMembershipManagementService(
                tenantMembershipRepository,
                platformAuditService,
                membershipPermissionService,
                tenantMembershipLock,
                eventPublisher
        );
        managementService.deactivateMembership(1L, 10L);
        assertThat(membership.getStatus()).isEqualTo(MembershipStatus.DISABLED);

        assertThatThrownBy(() -> managementService.reactivateMembership(1L, 10L))
                .isInstanceOf(ConflictException.class)
                .extracting("code")
                .isEqualTo(ConflictCodes.INVALID_MEMBERSHIP_STATE);
        assertThat(membership.getStatus()).isEqualTo(MembershipStatus.DISABLED);
    }

    private static Tenant tenant(Long id) {
        Tenant tenant = new Tenant();
        tenant.setId(id);
        tenant.setSlug("tenant-" + id);
        tenant.setName("Tenant " + id);
        return tenant;
    }
}
