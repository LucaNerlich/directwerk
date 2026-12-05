package de.pnnit.directwerk.modules.email;

import de.pnnit.directwerk.config.DirectwerkConfig;
import de.pnnit.directwerk.modules.email.esp.MailgunHttpEmailSender;
import de.pnnit.directwerk.modules.email.esp.TenantEspConnectionService;
import de.pnnit.directwerk.modules.email.sender.EmailDeliveryException;
import de.pnnit.directwerk.modules.email.sender.EmailMessageValidator;
import de.pnnit.directwerk.modules.email.sender.EmailSender;
import de.pnnit.directwerk.modules.email.sender.OutboundEmail;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

@Service
public class TransactionalEmailService {

    private static final Logger log = LoggerFactory.getLogger(TransactionalEmailService.class);

    private final DirectwerkConfig directwerkConfig;
    private final EmailSender emailSender;
    private final EmailTemplateRenderer templateRenderer;
    private final EmailDeliveryGuard emailDeliveryGuard;
    private final TenantEspConnectionService tenantEspConnectionService;
    private final MailgunHttpEmailSender mailgunHttpEmailSender;

    public TransactionalEmailService(
            DirectwerkConfig directwerkConfig,
            EmailSender emailSender,
            EmailTemplateRenderer templateRenderer,
            EmailDeliveryGuard emailDeliveryGuard,
            TenantEspConnectionService tenantEspConnectionService,
            MailgunHttpEmailSender mailgunHttpEmailSender
    ) {
        this.directwerkConfig = directwerkConfig;
        this.emailSender = emailSender;
        this.templateRenderer = templateRenderer;
        this.emailDeliveryGuard = emailDeliveryGuard;
        this.tenantEspConnectionService = tenantEspConnectionService;
        this.mailgunHttpEmailSender = mailgunHttpEmailSender;
    }

    public void sendFromPayload(
            UUID jobId,
            Long tenantId,
            String to,
            EmailTemplate template,
            Map<String, String> variables
    ) {
        send(jobId, tenantId, to, template, variables);
    }

    private void send(UUID jobId, Long tenantId, String to, EmailTemplate template, Map<String, String> variables) {
        if (!directwerkConfig.isEmailEnabled()) {
            log.debug("Email delivery disabled; skipping template={}", template.name());
            return;
        }
        Optional<TenantEspConnectionService.ResolvedEspCredentials> mailgun =
                tenantId == null ? Optional.empty() : tenantEspConnectionService.resolveActiveMailgun(tenantId);
        // Connection tests must never fall back to the platform sender — that would hide a
        // broken/missing tenant Mailgun setup behind a successful SMTP delivery.
        if (template == EmailTemplate.MAILGUN_CONNECTION_TEST && mailgun.isEmpty()) {
            throw new EmailDeliveryException("Mailgun is not connected for this tenant");
        }
        if (mailgun.isEmpty() && !emailSender.isReady()) {
            throw new EmailDeliveryException(
                    "Email sender is not ready (provider=" + emailSender.providerId() + "); template=" + template.name());
        }
        Optional<EmailDeliveryGuard.DeliveryClaim> claimed = emailDeliveryGuard.tryClaimDelivery(jobId);
        if (claimed.isEmpty()) {
            log.info("Skipping duplicate email delivery for job={} template={}", jobId, template.name());
            return;
        }
        Map<String, String> renderVariables = new HashMap<>(variables == null ? Map.of() : variables);
        Map<String, String> headers = new HashMap<>();
        // Stable message identity lets SMTP relays and HTTP ESPs deduplicate a retry that
        // overlaps a stale sender after ownership has been taken over.
        headers.put("Message-ID", "<" + jobId + "@directwerk.local>");
        if (template == EmailTemplate.CONTACT_FORM) {
            String replyTo = renderVariables.get("email");
            // Reply-To is a convenience header; an address the transport would reject must not
            // fail the whole message (#1426).
            if (org.springframework.util.StringUtils.hasText(replyTo)) {
                if (EmailMessageValidator.isValidAddress(replyTo)) {
                    headers.put("Reply-To", replyTo.trim());
                } else {
                    log.warn("Dropping invalid contact-form Reply-To for job={}", jobId);
                }
            }
        }
        // Issue #396: bulk content/newsletter notifications carry an opt-out link in the body;
        // surface it to mailbox providers via List-Unsubscribe so their native unsubscribe UI
        // works and bulk-sender reputation is preserved. One-click (List-Unsubscribe-Post) is
        // deliberately NOT advertised: the links are GET pages, not POST endpoints.
        String unsubscribeTarget = firstText(
                renderVariables.get("unsubscribeUrl"), renderVariables.get("preferencesUrl"));
        if (unsubscribeTarget != null) {
            headers.put("List-Unsubscribe", "<" + unsubscribeTarget + ">");
        }
        AtomicBoolean outboundCompleted = new AtomicBoolean(false);
        try {
            OutboundEmail outbound = new OutboundEmail(
                    to,
                    mailgun.map(TenantEspConnectionService.ResolvedEspCredentials::fromEmail)
                            .orElseGet(() -> directwerkConfig.email().fromAddress()),
                    mailgun.map(creds -> creds.fromName() != null
                                    ? creds.fromName()
                                    : directwerkConfig.email().fromName())
                            .orElseGet(() -> directwerkConfig.email().fromName()),
                    templateRenderer.renderSubject(template, tenantId, renderVariables),
                    templateRenderer.renderBody(template, tenantId, renderVariables),
                    templateRenderer.renderPlainTextBody(template, tenantId, renderVariables),
                    jobId.toString(),
                    template.name(),
                    headers
            );
            boolean sent = emailDeliveryGuard.finalizeClaim(claimed.get(), () -> {
                if (mailgun.isPresent()) {
                    mailgunHttpEmailSender.send(mailgun.get(), outbound);
                    log.info("Sent email template={} job={} provider=mailgun-tenant", template.name(), jobId);
                } else {
                    emailSender.send(outbound);
                    log.info("Sent email template={} job={} provider={}",
                            template.name(), jobId, emailSender.providerId());
                }
                outboundCompleted.set(true);
            });
            if (!sent) {
                log.info("Skipping email delivery after claim ownership changed for job={} template={}",
                        jobId, template.name());
            }
        } catch (RuntimeException ex) {
            // #948: only release when outbound never completed; releasing after a successful
            // send deletes the provisional row and causes a duplicate on retry.
            if (!outboundCompleted.get()) {
                emailDeliveryGuard.releaseClaim(claimed.get());
            } else {
                log.error(
                        "Email outbound succeeded but post-send failed for job={} template={}; keeping claim",
                        jobId,
                        template.name(),
                        ex);
            }
            throw ex;
        }
    }

    /** First non-blank value, trimmed; {@code null} when neither has text. */
    private static String firstText(String first, String second) {
        if (org.springframework.util.StringUtils.hasText(first)) {
            return first.trim();
        }
        if (org.springframework.util.StringUtils.hasText(second)) {
            return second.trim();
        }
        return null;
    }
}
