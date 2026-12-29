package de.pnnit.directwerk.modules.core.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.content.TenantMembershipActivatedEvent;
import de.pnnit.directwerk.modules.core.entity.InvitationToken;
import de.pnnit.directwerk.modules.core.entity.InvitationType;
import de.pnnit.directwerk.modules.core.entity.MembershipStatus;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantMembership;
import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.core.entity.UserStatus;
import de.pnnit.directwerk.modules.core.repository.InvitationTokenRepository;
import de.pnnit.directwerk.modules.core.repository.TenantMembershipRepository;
import de.pnnit.directwerk.modules.core.repository.UserRepository;
import de.pnnit.directwerk.modules.core.util.TokenHashUtil;
import de.pnnit.directwerk.modules.email.TransactionalEmailNotifier;
import jakarta.persistence.EntityManager;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;

@ExtendWith(MockitoExtension.class)
class EmailVerificationServiceTest {

    private static final Instant NOW = Instant.parse("2026-07-17T12:00:00Z");

    @Mock
    private InvitationTokenService invitationTokenService;

    @Mock
    private TransactionalEmailNotifier transactionalEmailNotifier;

    @Mock
    private InvitationTokenRepository invitationTokenRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private TenantMembershipRepository tenantMembershipRepository;

    @Mock
    private ApplicationEventPublisher eventPublisher;

    @Mock
    private TenantMembershipLock tenantMembershipLock;

    @Mock
    private EntityManager entityManager;

    private EmailVerificationService service;

    @BeforeEach
    void setUp() {
        service = new EmailVerificationService(
                invitationTokenService,
                transactionalEmailNotifier,
                invitationTokenRepository,
                userRepository,
                tenantMembershipRepository,
                Clock.fixed(NOW, ZoneOffset.UTC),
                eventPublisher,
                tenantMembershipLock,
                entityManager
        );
    }

    @Test
    void verifyAcquiresTenantAdvisoryLockAndRefreshesMembershipBeforeActivation() {
        User user = new User();
        user.setId(10L);
        user.setEmail("invited@example.com");
        user.setStatus(UserStatus.PENDING_VERIFICATION);
        Tenant tenant = new Tenant();
        tenant.setId(5L);
        TenantMembership membership = new TenantMembership();
        membership.setTenant(tenant);
        membership.setStatus(MembershipStatus.INVITED);

        InvitationToken token = new InvitationToken();
        token.setUser(user);
        token.setTenantMembership(membership);
        token.setType(InvitationType.EMAIL_VERIFICATION);
        token.setExpiresAt(NOW.plusSeconds(60));
        when(invitationTokenRepository.findTenantIdByTokenHash(TokenHashUtil.sha256Hex("raw-token")))
                .thenReturn(Optional.of(5L));
        when(invitationTokenRepository.findByTokenHash(TokenHashUtil.sha256Hex("raw-token")))
                .thenReturn(Optional.of(token));

        service.verify("raw-token");

        assertThat(user.getStatus()).isEqualTo(UserStatus.ACTIVE);
        assertThat(membership.getStatus()).isEqualTo(MembershipStatus.ACTIVE);
        assertThat(membership.getAcceptedAt()).isEqualTo(NOW);
        org.mockito.InOrder inOrder = org.mockito.Mockito.inOrder(
                tenantMembershipLock, invitationTokenRepository, entityManager, tenantMembershipRepository);
        inOrder.verify(tenantMembershipLock).acquire(5L);
        inOrder.verify(invitationTokenRepository).findByTokenHash(TokenHashUtil.sha256Hex("raw-token"));
        inOrder.verify(entityManager).refresh(membership);
        inOrder.verify(tenantMembershipRepository).save(membership);
        verify(eventPublisher).publishEvent(new TenantMembershipActivatedEvent(5L, 10L));
    }
}
