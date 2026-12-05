package de.pnnit.directwerk.bootstrap;

import java.net.URI;
import org.springframework.util.StringUtils;

/** Shared fail-fast checks for the {@code Prod*PropertiesValidator} startup validators. */
final class ProdPropertyValidation {

    private ProdPropertyValidation() {
    }

    static void requireConfigured(String value, String propertyName) {
        if (!StringUtils.hasText(value)) {
            throw new IllegalStateException("Production " + propertyName + " must be configured");
        }
    }

    static void requireMinLength(String value, String propertyName, int minLength) {
        requireConfigured(value, propertyName);
        if (value.trim().length() < minLength) {
            throw new IllegalStateException(
                    "Production " + propertyName + " must be at least " + minLength + " characters");
        }
    }

    static void requireHttpsUrl(String value, String propertyName) {
        requireConfigured(value, propertyName);
        URI uri;
        try {
            uri = URI.create(value.trim());
        } catch (IllegalArgumentException ex) {
            throw new IllegalStateException("Production " + propertyName + " must be an absolute HTTPS URL", ex);
        }
        if (!uri.isAbsolute() || !"https".equalsIgnoreCase(uri.getScheme())) {
            throw new IllegalStateException("Production " + propertyName + " must be an absolute HTTPS URL");
        }
        if (!StringUtils.hasText(uri.getHost())) {
            throw new IllegalStateException("Production " + propertyName + " must include a host");
        }
    }

    /** An OAuth issuer is a bare origin/URL: no userinfo, query, or fragment. */
    static void requireIssuer(String value, String propertyName) {
        if (!value.equals(value.trim())) {
            // The issuer is emitted verbatim as `iss`; a padded value would boot but be invalid.
            throw new IllegalStateException(
                    "Production " + propertyName + " must not have surrounding whitespace");
        }
        requireHttpsUrl(value, propertyName);
        URI uri = URI.create(value);
        if (uri.getRawUserInfo() != null || uri.getRawQuery() != null || uri.getRawFragment() != null) {
            throw new IllegalStateException(
                    "Production " + propertyName + " must not include userinfo, query, or fragment");
        }
    }
}
