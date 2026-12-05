package de.pnnit.directwerk.modules.core.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.core.authorization.ContentEntityType;
import de.pnnit.directwerk.modules.core.audit.PlatformAuditActions;
import de.pnnit.directwerk.modules.core.audit.PlatformAuditService;
import de.pnnit.directwerk.modules.core.authorization.ContentOperation;
import de.pnnit.directwerk.modules.core.authorization.RestrictionScope;
import de.pnnit.directwerk.modules.core.entity.MembershipPermissionOverride;
import de.pnnit.directwerk.modules.core.entity.Role;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.core.entity.MembershipStatus;
import de.pnnit.directwerk.modules.core.entity.TenantMembership;
import de.pnnit.directwerk.modules.core.exception.ContentAccessDeniedException;
import de.pnnit.directwerk.modules.core.repository.MembershipPermissionOverrideRepository;
import de.pnnit.directwerk.modules.core.repository.TenantMembershipRepository;
import org.springframework.data.jpa.repository.Lock;
import jakarta.persistence.LockModeType;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.InOrder;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.core.context.SecurityContextHolder;

@ExtendWith(MockitoExtension.class)
class MembershipPermissionServiceTest {

    @Mock
    private PlatformAuditService platformAuditService;

    @Mock
    private MembershipPermissionOverrideRepository overrideRepository;

    @Mock
    private TenantMembershipRepository tenantMembershipRepository;

    @Mock
    private TenantRepository tenantRepository;

    private MembershipPermissionService service;

    @BeforeEach
    void setUp() {
        service = new MembershipPermissionService(
                overrideRepository, tenantMembershipRepository, tenantRepository,
                platformAuditService);
        lenient().when(overrideRepository.save(any(MembershipPermissionOverride.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void replaceForUserPersistsDistinctValidatedRows() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        TenantMembership membership = membership(7L, tenant, EnumSet.of(Role.EDITOR));
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        when(tenantMembershipRepository.findByTenantIdAndUserIdForUpdate(10L, 5L))
                .thenReturn(Optional.of(membership));

        List<MembershipPermissionOverride> saved = service.replaceForUser(10L, 5L, List.of(
                new MembershipPermissionService.OverrideInput(
                        ContentEntityType.EPISODE, ContentOperation.PUBLISH, RestrictionScope.DENY),
                new MembershipPermissionService.OverrideInput(
                        ContentEntityType.EPISODE, ContentOperation.PUBLISH, RestrictionScope.DENY),
                new MembershipPermissionService.OverrideInput(
                        ContentEntityType.ARTICLE, ContentOperation.DELETE, RestrictionScope.OTHERS_ONLY)));

        assertThat(saved).hasSize(2);
        verify(overrideRepository).deleteByTenantIdAndMembershipId(10L, 7L);
        verify(platformAuditService).record(
                eq(PlatformAuditActions.MEMBER_RESTRICTIONS_CHANGED),
                eq(10L),
                any(Map.class));
    }

    @Test
    void isDeniedForOwnerRejectsACreatorDemotedToSubscriber() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        TenantMembership membership = membership(7L, tenant, EnumSet.of(Role.SUBSCRIBER));
        de.pnnit.directwerk.modules.core.entity.User user =
                new de.pnnit.directwerk.modules.core.entity.User();
        user.setId(5L);
        user.setEmail("creator@example.com");
        membership.setUser(user);
        when(tenantMembershipRepository.findByTenantIdAndUserId(10L, 5L))
                .thenReturn(Optional.of(membership));
        when(overrideRepository.findByTenantIdAndUserId(10L, 5L)).thenReturn(List.of());

        assertThat(service.isDeniedForOwner(
                10L, 5L, ContentEntityType.EPISODE, ContentOperation.PUBLISH)).isTrue();
    }

    @Test
    void isDeniedForOwnerAllowsAnActiveEditor() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        TenantMembership membership = membership(7L, tenant, EnumSet.of(Role.EDITOR));
        de.pnnit.directwerk.modules.core.entity.User user =
                new de.pnnit.directwerk.modules.core.entity.User();
        user.setId(5L);
        user.setEmail("creator@example.com");
        membership.setUser(user);
        when(tenantMembershipRepository.findByTenantIdAndUserId(10L, 5L))
                .thenReturn(Optional.of(membership));
        when(overrideRepository.findByTenantIdAndUserId(10L, 5L)).thenReturn(List.of());

        assertThat(service.isDeniedForOwner(
                10L, 5L, ContentEntityType.EPISODE, ContentOperation.PUBLISH)).isFalse();
    }

    @Test
    void principalForMemberRejectsADisabledMembership() {
        // #748: a queued import must not run as an identity whose membership was revoked.
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        TenantMembership disabled = membership(7L, tenant, EnumSet.of(Role.EDITOR));
        disabled.setStatus(MembershipStatus.DISABLED);
        when(tenantMembershipRepository.findByTenantIdAndUserId(10L, 5L))
                .thenReturn(Optional.of(disabled));

        assertThat(service.principalForMember(10L, 5L)).isEmpty();
    }

    @Test
    void listForUserRejectsUnknownMembership() {
        when(tenantRepository.requireById(10L)).thenReturn(new Tenant());
        when(tenantMembershipRepository.findByTenantIdAndUserId(10L, 99L))
                .thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.listForUser(10L, 99L))
                .isInstanceOf(TenantMembershipNotFoundException.class);
    }

    @Test
    void replaceForUserCollapsesMixedScopesWithDenyWinning() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        TenantMembership membership = membership(7L, tenant, EnumSet.of(Role.EDITOR));
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        when(tenantMembershipRepository.findByTenantIdAndUserIdForUpdate(10L, 5L))
                .thenReturn(Optional.of(membership));

        List<MembershipPermissionOverride> saved = service.replaceForUser(10L, 5L, List.of(
                new MembershipPermissionService.OverrideInput(
                        ContentEntityType.EPISODE, ContentOperation.DELETE, RestrictionScope.OTHERS_ONLY),
                new MembershipPermissionService.OverrideInput(
                        ContentEntityType.EPISODE, ContentOperation.DELETE, RestrictionScope.DENY)));

        assertThat(saved).hasSize(1);
        assertThat(saved.getFirst().getScope()).isEqualTo(RestrictionScope.DENY);
    }

    @Test
    void replaceForUserWithEmptyInputLiftsAllRestrictions() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        when(tenantMembershipRepository.findByTenantIdAndUserIdForUpdate(10L, 5L))
                .thenReturn(Optional.of(membership(7L, tenant, EnumSet.of(Role.EDITOR))));

        assertThat(service.replaceForUser(10L, 5L, List.of())).isEmpty();
        verify(overrideRepository).deleteByTenantIdAndMembershipId(10L, 7L);
    }

    @Test
    void replaceForUserFlushesTheDeleteBeforeReinsertingRows() {
        // #528: re-saving a restriction pair that already exists raised a unique-constraint
        // violation, because the derived delete stays queued while the IDENTITY-id insert runs
        // immediately (and InsertAction sorts before DeleteAction at flush time).
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        when(tenantMembershipRepository.findByTenantIdAndUserIdForUpdate(10L, 5L))
                .thenReturn(Optional.of(membership(7L, tenant, EnumSet.of(Role.EDITOR))));

        service.replaceForUser(10L, 5L, List.of(
                new MembershipPermissionService.OverrideInput(
                        ContentEntityType.EPISODE, ContentOperation.UPDATE, RestrictionScope.DENY)));

        InOrder order = inOrder(overrideRepository);
        order.verify(overrideRepository).deleteByTenantIdAndMembershipId(10L, 7L);
        order.verify(overrideRepository).flush();
        order.verify(overrideRepository).save(any(MembershipPermissionOverride.class));
    }

    @Test
    void replaceForUserRejectsUnknownMembership() {
        when(tenantRepository.requireById(10L)).thenReturn(new Tenant());
        when(tenantMembershipRepository.findByTenantIdAndUserIdForUpdate(10L, 99L))
                .thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.replaceForUser(10L, 99L, List.of()))
                .isInstanceOf(TenantMembershipNotFoundException.class);
    }

    @Test
    void replaceForUserRejectsTenantAdminTargets() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        when(tenantMembershipRepository.findByTenantIdAndUserIdForUpdate(10L, 5L))
                .thenReturn(Optional.of(membership(7L, tenant, EnumSet.of(Role.TENANT_ADMIN))));

        assertThatThrownBy(() -> service.replaceForUser(10L, 5L, List.of(
                        new MembershipPermissionService.OverrideInput(
                                ContentEntityType.EPISODE, ContentOperation.DELETE, RestrictionScope.DENY))))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("EDITOR");
    }

    @Test
    void replaceForUserRejectsUnreadableAndOwnOnlyMisuse() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        when(tenantMembershipRepository.findByTenantIdAndUserIdForUpdate(10L, 5L))
                .thenReturn(Optional.of(membership(7L, tenant, EnumSet.of(Role.EDITOR))));

        assertThatThrownBy(() -> service.replaceForUser(10L, 5L, List.of(
                        new MembershipPermissionService.OverrideInput(
                                ContentEntityType.EPISODE, ContentOperation.READ, RestrictionScope.DENY))))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("READ");

        assertThatThrownBy(() -> service.replaceForUser(10L, 5L, List.of(
                        new MembershipPermissionService.OverrideInput(
                                ContentEntityType.EPISODE, ContentOperation.CREATE, RestrictionScope.OTHERS_ONLY))))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("CREATE");
    }

    @Test
    void gateFailsClosedWhenNoPrincipalIsPresent() {
        // #303: an empty security context used to read as 'trusted system path' and let the
        // operation through, so any servlet-layer regression became an authorization bypass.
        SecurityContextHolder.clearContext();

        assertThatThrownBy(() -> service.requireEpisodeAccess(ContentOperation.CREATE, null))
                .isInstanceOf(ContentAccessDeniedException.class)
                .hasMessageContaining("Authentication is required")
                .extracting(ex -> ((ContentAccessDeniedException) ex).getCode())
                .isEqualTo(ContentAccessDeniedException.OPERATION_DENIED_BY_POLICY);
    }

    @Test
    void effectiveRightsForMembersResolvesTheBatchAndOmitsNonMembers() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        when(tenantRepository.requireById(10L)).thenReturn(tenant);

        User editor = new User();
        editor.setId(5L);
        editor.setEmail("editor@example.com");
        TenantMembership member = membership(7L, tenant, EnumSet.of(Role.EDITOR));
        member.setUser(editor);

        when(tenantMembershipRepository.findByTenantIdAndUserIdIn(eq(10L), any()))
                .thenReturn(List.of(member));
        when(overrideRepository.findByTenantIdAndUserIdIn(eq(10L), any()))
                .thenReturn(List.of());

        // #345: one batched lookup for the whole page; a userId with no membership is omitted
        // rather than failing the batch.
        List<MembershipPermissionService.MemberRights> rights =
                service.effectiveRightsForMembers(10L, List.of(5L, 99L));

        assertThat(rights).hasSize(1);
        assertThat(rights.getFirst().userId()).isEqualTo(5L);
        assertThat(rights.getFirst().roles()).containsExactly("EDITOR");
        verify(tenantMembershipRepository).findByTenantIdAndUserIdIn(eq(10L), any());
    }

    @Test
    void restrictionReplacementLocksTheMembershipRow() throws Exception {
        // #1442: without the pessimistic write lock, two concurrent replacements can interleave
        // delete/insert and leave a mixed set. Pin the mechanism the service relies on.
        var method = TenantMembershipRepository.class.getMethod(
                "findByTenantIdAndUserIdForUpdate", Long.class, Long.class);

        Lock lock = method.getAnnotation(Lock.class);

        assertThat(lock).isNotNull();
        assertThat(lock.value()).isEqualTo(LockModeType.PESSIMISTIC_WRITE);
    }

    private static TenantMembership membership(Long id, Tenant tenant, EnumSet<Role> roles) {
        TenantMembership membership = new TenantMembership();
        membership.setId(id);
        membership.setTenant(tenant);
        membership.setRoles(roles);
        membership.setStatus(MembershipStatus.ACTIVE);
        return membership;
    }
}
