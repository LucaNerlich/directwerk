package de.pnnit.directwerk.modules.email;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.config.DirectwerkConfig;
import de.pnnit.directwerk.config.DirectwerkProperties;
import de.pnnit.directwerk.modules.email.entity.EspProvider;
import de.pnnit.directwerk.modules.email.esp.TenantEspConnectionService;
import de.pnnit.directwerk.modules.email.sender.EmailDeliveryException;
import de.pnnit.directwerk.modules.email.sender.EmailSender;
import de.pnnit.directwerk.modules.email.sender.OutboundEmail;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class TransactionalEmailServiceTest {

    private static final UUID JOB_ID = UUID.fromString("00000000-0000-0000-0000-000000000001");
    private static final EmailDeliveryGuard.DeliveryClaim CLAIM =
            new EmailDeliveryGuard.DeliveryClaim(
                    JOB_ID,
                    UUID.fromString("00000000-0000-0000-0000-000000000002")
            );

    @Mock
    private DirectwerkConfig directwerkConfig;

    @Mock
    private EmailSender emailSender;

    @Mock
    private EmailDeliveryGuard emailDeliveryGuard;

    @Mock
    private de.pnnit.directwerk.modules.email.esp.TenantEspConnectionService tenantEspConnectionService;

    @Mock
    private de.pnnit.directwerk.modules.email.esp.MailgunHttpEmailSender mailgunHttpEmailSender;

    private EmailTemplateRenderer templateRenderer;
    private TransactionalEmailService transactionalEmailService;

    @BeforeEach
    void setUp() {
        lenient().when(emailDeliveryGuard.finalizeClaim(eq(CLAIM), any(Runnable.class)))
                .thenAnswer(invocation -> {
                    invocation.<Runnable>getArgument(1).run();
                    return true;
                });
        templateRenderer = new EmailTemplateRenderer(new ClasspathEmailTemplateSource());
        transactionalEmailService = new TransactionalEmailService(
                directwerkConfig,
                emailSender,
                templateRenderer,
                emailDeliveryGuard,
                tenantEspConnectionService,
                mailgunHttpEmailSender
        );
    }

    @Test
    void sendFromPayloadSkipsDeliveryWhenEmailDisabled() {
        when(directwerkConfig.isEmailEnabled()).thenReturn(false);

        transactionalEmailService.sendFromPayload(
                JOB_ID,
                null,
                "user@example.com",
                EmailTemplate.PASSWORD_RESET,
                Map.of("resetUrl", "http://localhost/reset", "expiresIn", "1 hour")
        );

        verify(emailSender, never()).send(any());
    }

    @Test
    void sendFromPayloadFailsWhenSenderNotReady() {
        when(directwerkConfig.isEmailEnabled()).thenReturn(true);
        when(emailSender.isReady()).thenReturn(false);
        when(emailSender.providerId()).thenReturn("smtp");

        assertThatThrownBy(() -> transactionalEmailService.sendFromPayload(
                JOB_ID,
                null,
                "user@example.com",
                EmailTemplate.PASSWORD_RESET,
                Map.of("resetUrl", "http://localhost/reset", "expiresIn", "1 hour")
        )).isInstanceOf(EmailDeliveryException.class).hasMessageContaining("not ready");

        verify(emailSender, never()).send(any());
    }

    @Test
    void sendFromPayloadSkipsDuplicateDelivery() {
        when(directwerkConfig.isEmailEnabled()).thenReturn(true);
        when(emailSender.isReady()).thenReturn(true);
        when(emailDeliveryGuard.tryClaimDelivery(JOB_ID)).thenReturn(Optional.empty());

        transactionalEmailService.sendFromPayload(
                JOB_ID,
                null,
                "user@example.com",
                EmailTemplate.PASSWORD_RESET,
                Map.of("resetUrl", "http://localhost/reset", "expiresIn", "1 hour")
        );

        verify(emailSender, never()).send(any());
    }

    @Test
    void sendFromPayloadDelegatesRenderedMessageToSender() {
        when(directwerkConfig.isEmailEnabled()).thenReturn(true);
        when(emailSender.isReady()).thenReturn(true);
        when(emailDeliveryGuard.tryClaimDelivery(JOB_ID)).thenReturn(Optional.of(CLAIM));
        when(directwerkConfig.email()).thenReturn(sampleEmailConfig());
        when(emailSender.providerId()).thenReturn("smtp");

        transactionalEmailService.sendFromPayload(
                JOB_ID,
                null,
                "user@example.com",
                EmailTemplate.PASSWORD_RESET,
                Map.of(
                        "resetUrl", "http://localhost:3004/reset-password?token=reset-token",
                        "expiresIn", "1 hour"
                )
        );

        ArgumentCaptor<OutboundEmail> messageCaptor = ArgumentCaptor.forClass(OutboundEmail.class);
        verify(emailSender).send(messageCaptor.capture());
        OutboundEmail sent = messageCaptor.getValue();
        assertThat(sent.to()).isEqualTo("user@example.com");
        assertThat(sent.fromAddress()).isEqualTo("noreply@directwerk.local");
        assertThat(sent.subject()).isEqualTo("Reset your password");
        assertThat(sent.htmlBody()).contains("http://localhost:3004/reset-password?token=reset-token");
        assertThat(sent.template()).isEqualTo("PASSWORD_RESET");
        assertThat(sent.jobId()).isEqualTo(JOB_ID.toString());
        assertThat(sent.headers()).containsEntry(
                "Message-ID",
                "<00000000-0000-0000-0000-000000000001@directwerk.local>"
        );
        verify(emailDeliveryGuard).finalizeClaim(eq(CLAIM), any(Runnable.class));
    }

    @Test
    void sendFromPayloadReleasesClaimWhenDeliveryFails() {
        when(directwerkConfig.isEmailEnabled()).thenReturn(true);
        when(emailSender.isReady()).thenReturn(true);
        when(emailDeliveryGuard.tryClaimDelivery(JOB_ID)).thenReturn(Optional.of(CLAIM));
        when(directwerkConfig.email()).thenReturn(sampleEmailConfig());
        doThrow(new EmailDeliveryException("Email delivery failed", null))
                .when(emailSender)
                .send(any());

        assertThatThrownBy(() -> transactionalEmailService.sendFromPayload(
                JOB_ID,
                null,
                "user@example.com",
                EmailTemplate.PASSWORD_RESET,
                Map.of("resetUrl", "http://localhost/reset", "expiresIn", "1 hour")
        )).isInstanceOf(EmailDeliveryException.class).hasMessageContaining("Email delivery failed");

        verify(emailDeliveryGuard).releaseClaim(CLAIM);
    }

    @Test
    void sendFromPayloadReleasesClaimOnAnyRuntimeException() {
        when(directwerkConfig.isEmailEnabled()).thenReturn(true);
        when(emailSender.isReady()).thenReturn(true);
        when(emailDeliveryGuard.tryClaimDelivery(JOB_ID)).thenReturn(Optional.of(CLAIM));
        when(directwerkConfig.email()).thenReturn(sampleEmailConfig());
        doThrow(new IllegalStateException("render failed"))
                .when(emailSender)
                .send(any());

        assertThatThrownBy(() -> transactionalEmailService.sendFromPayload(
                JOB_ID,
                null,
                "user@example.com",
                EmailTemplate.PASSWORD_RESET,
                Map.of("resetUrl", "http://localhost/reset", "expiresIn", "1 hour")
        )).isInstanceOf(IllegalStateException.class).hasMessageContaining("render failed");

        verify(emailDeliveryGuard).releaseClaim(CLAIM);
    }

    @Test
    void sendFromPayloadDoesNotReleaseClaimWhenOutboundSucceededButFinalizeThrows() {
        // #948: post-send finalize failure must not releaseClaim (that causes duplicate sends).
        when(directwerkConfig.isEmailEnabled()).thenReturn(true);
        when(emailSender.isReady()).thenReturn(true);
        when(emailDeliveryGuard.tryClaimDelivery(JOB_ID)).thenReturn(Optional.of(CLAIM));
        when(directwerkConfig.email()).thenReturn(sampleEmailConfig());
        when(emailSender.providerId()).thenReturn("smtp");
        when(emailDeliveryGuard.finalizeClaim(eq(CLAIM), any(Runnable.class))).thenAnswer(invocation -> {
            invocation.<Runnable>getArgument(1).run();
            throw new RuntimeException("finalize TX failed");
        });

        assertThatThrownBy(() -> transactionalEmailService.sendFromPayload(
                JOB_ID,
                null,
                "user@example.com",
                EmailTemplate.PASSWORD_RESET,
                Map.of("resetUrl", "http://localhost/reset", "expiresIn", "1 hour")
        )).isInstanceOf(RuntimeException.class).hasMessageContaining("finalize TX failed");

        verify(emailSender).send(any());
        verify(emailDeliveryGuard, never()).releaseClaim(CLAIM);
    }

    @Test
    void sendAddsListUnsubscribeForNotificationTemplates() {
        when(directwerkConfig.isEmailEnabled()).thenReturn(true);
        when(emailSender.isReady()).thenReturn(true);
        when(emailDeliveryGuard.tryClaimDelivery(JOB_ID)).thenReturn(Optional.of(CLAIM));
        when(emailDeliveryGuard.finalizeClaim(eq(CLAIM), any(Runnable.class))).thenAnswer(inv -> {
            inv.getArgument(1, Runnable.class).run();
            return true;
        });
        when(directwerkConfig.email()).thenReturn(sampleEmailConfig());

        transactionalEmailService.sendFromPayload(
                JOB_ID,
                10L,
                "subscriber@example.com",
                EmailTemplate.CONTENT_EPISODE_PUBLISHED,
                Map.of(
                        "contentUrl", "https://tenant.example/episodes/ep-1",
                        "preferencesUrl", "https://tenant.example/account/notifications"
                )
        );

        ArgumentCaptor<OutboundEmail> messageCaptor = ArgumentCaptor.forClass(OutboundEmail.class);
        verify(emailSender).send(messageCaptor.capture());

        // Issue #396: mailbox providers get the opt-out target for bulk notifications.
        assertThat(messageCaptor.getValue().headers()).containsEntry(
                "List-Unsubscribe",
                "<https://tenant.example/account/notifications>"
        );
    }

    @Test
    void sendFromPayloadRefusesMailgunConnectionTestWithoutTenantMailgun() {
        when(directwerkConfig.isEmailEnabled()).thenReturn(true);
        when(tenantEspConnectionService.resolveActiveMailgun(5L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> transactionalEmailService.sendFromPayload(
                JOB_ID,
                5L,
                "admin@example.com",
                EmailTemplate.MAILGUN_CONNECTION_TEST,
                Map.of("recipientName", "Admin")
        )).isInstanceOf(EmailDeliveryException.class)
                .hasMessageContaining("Mailgun is not connected");

        verify(emailSender, never()).send(any());
        verify(mailgunHttpEmailSender, never()).send(any(), any());
    }

    @Test
    void sendFromPayloadUsesTenantMailgunCredentialsAndProvider() {
        when(directwerkConfig.isEmailEnabled()).thenReturn(true);
        when(emailDeliveryGuard.tryClaimDelivery(JOB_ID)).thenReturn(Optional.of(CLAIM));
        TenantEspConnectionService.ResolvedEspCredentials credentials =
                new TenantEspConnectionService.ResolvedEspCredentials(
                        EspProvider.MAILGUN,
                        "tenant.example.com",
                        "noreply@tenant.example.com",
                        "Tenant Sender",
                        "EU",
                        "api-key"
                );
        when(tenantEspConnectionService.resolveActiveMailgun(5L)).thenReturn(Optional.of(credentials));

        transactionalEmailService.sendFromPayload(
                JOB_ID,
                5L,
                "user@example.com",
                EmailTemplate.PASSWORD_RESET,
                Map.of("resetUrl", "http://localhost/reset", "expiresIn", "1 hour")
        );

        ArgumentCaptor<OutboundEmail> messageCaptor = ArgumentCaptor.forClass(OutboundEmail.class);
        verify(mailgunHttpEmailSender).send(eq(credentials), messageCaptor.capture());
        OutboundEmail sent = messageCaptor.getValue();
        assertThat(sent.to()).isEqualTo("user@example.com");
        assertThat(sent.fromAddress()).isEqualTo("noreply@tenant.example.com");
        assertThat(sent.fromName()).isEqualTo("Tenant Sender");
        assertThat(sent.subject()).isEqualTo("Reset your password");
        verify(emailSender, never()).send(any());
        verify(emailSender, never()).isReady();
    }

    @Test
    void sendFromPayloadReleasesClaimWhenTenantMailgunFails() {
        when(directwerkConfig.isEmailEnabled()).thenReturn(true);
        when(directwerkConfig.email()).thenReturn(sampleEmailConfig());
        when(emailDeliveryGuard.tryClaimDelivery(JOB_ID)).thenReturn(Optional.of(CLAIM));
        TenantEspConnectionService.ResolvedEspCredentials credentials =
                new TenantEspConnectionService.ResolvedEspCredentials(
                        EspProvider.MAILGUN,
                        "tenant.example.com",
                        "noreply@tenant.example.com",
                        null,
                        "EU",
                        "api-key"
                );
        when(tenantEspConnectionService.resolveActiveMailgun(5L)).thenReturn(Optional.of(credentials));
        doThrow(new EmailDeliveryException("Mailgun send failed", null))
                .when(mailgunHttpEmailSender)
                .send(eq(credentials), any());

        assertThatThrownBy(() -> transactionalEmailService.sendFromPayload(
                JOB_ID,
                5L,
                "user@example.com",
                EmailTemplate.PASSWORD_RESET,
                Map.of("resetUrl", "http://localhost/reset", "expiresIn", "1 hour")
        )).isInstanceOf(EmailDeliveryException.class).hasMessageContaining("Mailgun send failed");

        verify(emailDeliveryGuard).releaseClaim(CLAIM);
        verify(emailSender, never()).send(any());
    }

    @Test
    void contactFormOmitsAnInvalidReplyToInsteadOfFailingTheMessage() {
        // #1426: a visitor address the transport rejects must not block delivery; the body still
        // shows it and Reply-To is only a convenience header.
        when(directwerkConfig.isEmailEnabled()).thenReturn(true);
        when(emailSender.isReady()).thenReturn(true);
        when(emailDeliveryGuard.tryClaimDelivery(JOB_ID)).thenReturn(Optional.of(CLAIM));
        when(directwerkConfig.email()).thenReturn(sampleEmailConfig());
        when(emailSender.providerId()).thenReturn("smtp");

        transactionalEmailService.sendFromPayload(
                JOB_ID,
                null,
                "owner@example.com",
                EmailTemplate.CONTACT_FORM,
                Map.of(
                        "email", "visitor\u00a0@example.com",
                        "name", "John Doe",
                        "message", "Hallo"
                )
        );

        ArgumentCaptor<OutboundEmail> sent = ArgumentCaptor.forClass(OutboundEmail.class);
        verify(emailSender).send(sent.capture());
        assertThat(sent.getValue().headers()).doesNotContainKey("Reply-To");
    }

    @Test
    void contactFormSetsReplyToForAQuotedVisitorAddress() {
        when(directwerkConfig.isEmailEnabled()).thenReturn(true);
        when(emailSender.isReady()).thenReturn(true);
        when(emailDeliveryGuard.tryClaimDelivery(JOB_ID)).thenReturn(Optional.of(CLAIM));
        when(directwerkConfig.email()).thenReturn(sampleEmailConfig());
        when(emailSender.providerId()).thenReturn("smtp");

        transactionalEmailService.sendFromPayload(
                JOB_ID,
                null,
                "owner@example.com",
                EmailTemplate.CONTACT_FORM,
                Map.of(
                        "email", "\"John Doe\"@example.com",
                        "name", "John Doe",
                        "message", "Hallo"
                )
        );

        ArgumentCaptor<OutboundEmail> sent = ArgumentCaptor.forClass(OutboundEmail.class);
        verify(emailSender).send(sent.capture());
        assertThat(sent.getValue().headers()).containsEntry("Reply-To", "\"John Doe\"@example.com");
    }

    private static DirectwerkProperties.Email sampleEmailConfig() {
        return new DirectwerkProperties.Email(
                "smtp",
                "noreply@directwerk.local",
                "Directwerk",
                "http://localhost:3004",
                "http://localhost:3001",
                "/accept-invite",
                "/reset-password",
                "/verify-email",
                7L
        );
    }
}
