package de.pnnit.directwerk.modules.email.esp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import de.pnnit.directwerk.modules.email.entity.EspProvider;
import de.pnnit.directwerk.modules.email.sender.EmailDeliveryException;
import de.pnnit.directwerk.modules.email.sender.OutboundEmail;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.RestClient;

class MailgunHttpEmailSenderTest {

    private static final TenantEspConnectionService.ResolvedEspCredentials CREDENTIALS =
            new TenantEspConnectionService.ResolvedEspCredentials(
                    EspProvider.MAILGUN,
                    "tenant.example.com",
                    "noreply@tenant.example.com",
                    "Tenant Sender",
                    "EU",
                    "api-key"
            );

    private MailgunHttpEmailSender sender;

    @BeforeEach
    void setUp() {
        sender = new MailgunHttpEmailSender(RestClient.builder());
    }

    @Test
    void rejectsLineBreaksInRecipient() {
        assertThatThrownBy(() -> sender.send(CREDENTIALS, email(
                "victim@example.com\r\nBcc: attacker@example.com",
                "noreply@tenant.example.com",
                "Tenant Sender",
                "Subject",
                Map.of()
        ))).isInstanceOf(EmailDeliveryException.class);
    }

    @Test
    void rejectsLineBreaksInFromName() {
        assertThatThrownBy(() -> sender.send(CREDENTIALS, email(
                "user@example.com",
                "noreply@tenant.example.com",
                "Evil\r\nBcc: attacker@example.com",
                "Subject",
                Map.of()
        ))).isInstanceOf(EmailDeliveryException.class);
    }

    @Test
    void rejectsLineBreaksInSubjectAndHeaders() {
        assertThatThrownBy(() -> sender.send(CREDENTIALS, email(
                "user@example.com",
                "noreply@tenant.example.com",
                "Tenant Sender",
                "Hello\r\nX-Injected: yes",
                Map.of()
        ))).isInstanceOf(EmailDeliveryException.class);

        assertThatThrownBy(() -> sender.send(CREDENTIALS, email(
                "user@example.com",
                "noreply@tenant.example.com",
                "Tenant Sender",
                "Subject",
                Map.of("Reply-To", "user@example.com\r\nBcc: attacker@example.com")
        ))).isInstanceOf(EmailDeliveryException.class);
    }

    @Test
    void quotesDisplayNamesThatWouldBreakTheFromHeader() {
        assertThat(MailgunHttpEmailSender.formatFrom("ACME, Inc.", "noreply@tenant.example.com"))
                .isEqualTo("\"ACME, Inc.\" <noreply@tenant.example.com>");
        assertThat(MailgunHttpEmailSender.formatFrom("Tenant Sender", "noreply@tenant.example.com"))
                .isEqualTo("Tenant Sender <noreply@tenant.example.com>");
    }

    @Test
    void escapesQuotesBackslashesAnglesAndKeepsNonAsciiNames() {
        assertThat(MailgunHttpEmailSender.formatFrom("ACME <Team>", "noreply@tenant.example.com"))
                .isEqualTo("\"ACME <Team>\" <noreply@tenant.example.com>");
        assertThat(MailgunHttpEmailSender.formatFrom("ACME \"North\"", "noreply@tenant.example.com"))
                .isEqualTo("\"ACME \\\"North\\\"\" <noreply@tenant.example.com>");
        assertThat(MailgunHttpEmailSender.formatFrom("ACME\\Inc", "noreply@tenant.example.com"))
                .isEqualTo("\"ACME\\\\Inc\" <noreply@tenant.example.com>");
        assertThat(MailgunHttpEmailSender.formatFrom("   ", "noreply@tenant.example.com"))
                .isEqualTo("noreply@tenant.example.com");
        assertThat(MailgunHttpEmailSender.formatFrom("Müller", "noreply@tenant.example.com"))
                .isEqualTo("\"Müller\" <noreply@tenant.example.com>");
    }

    @Test
    void rejectsMalformedAddresses() {
        assertThatThrownBy(() -> sender.send(CREDENTIALS, email(
                "not-an-address",
                "noreply@tenant.example.com",
                "Tenant Sender",
                "Subject",
                Map.of()
        ))).isInstanceOf(EmailDeliveryException.class);
    }

    @Test
    void rejectsDomainWithPathMetacharacters() {
        TenantEspConnectionService.ResolvedEspCredentials badDomain =
                new TenantEspConnectionService.ResolvedEspCredentials(
                        EspProvider.MAILGUN,
                        "tenant.example.com/evil?x=1",
                        "noreply@tenant.example.com",
                        "Tenant Sender",
                        "EU",
                        "api-key"
                );

        assertThatThrownBy(() -> sender.send(badDomain, email(
                "user@example.com",
                "noreply@tenant.example.com",
                "Tenant Sender",
                "Subject",
                Map.of()
        ))).isInstanceOf(EmailDeliveryException.class);
    }

    private static OutboundEmail email(
            String to,
            String fromAddress,
            String fromName,
            String subject,
            Map<String, String> headers
    ) {
        return new OutboundEmail(
                to,
                fromAddress,
                fromName,
                subject,
                "<p>body</p>",
                "body",
                "job-1",
                "PASSWORD_RESET",
                headers
        );
    }
}
