package de.pnnit.directwerk.modules.stripebilling;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

@Validated
@ConfigurationProperties(prefix = "directwerk.stripe")
public record StripeProperties(
        String secretKey,
        String webhookSecret
) {

    public StripeProperties {
        secretKey = secretKey == null ? "" : secretKey.trim();
        webhookSecret = webhookSecret == null ? "" : webhookSecret.trim();
    }

    public boolean isConfigured() {
        return !secretKey.isBlank();
    }

    public boolean isWebhookConfigured() {
        return isConfigured() && !webhookSecret.isBlank();
    }
}
