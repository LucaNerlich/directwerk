package de.pnnit.directwerk.modules.core.util;

import java.util.Locale;
import java.util.regex.Pattern;

public final class SlugNormalizer {

    /**
     * DTO validation pattern for client-supplied slugs. Allows uppercase letters and
     * consecutive hyphens because {@link #normalize(String)} is the single runtime normalizer.
     */
    public static final String SLUG_REGEX = "^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,62}[a-zA-Z0-9])?$";

    private static final Pattern SLUG_PATTERN = Pattern.compile(SLUG_REGEX);

    private SlugNormalizer() {
    }

    public static String normalize(String rawSlug) {
        if (rawSlug == null) {
            throw new IllegalArgumentException("Slug is required");
        }
        String normalized = rawSlug.trim().toLowerCase(Locale.ROOT);
        if (!SLUG_PATTERN.matcher(normalized).matches()) {
            throw new IllegalArgumentException(
                    "Slug must be 1-64 lowercase letters, digits, or hyphens"
            );
        }
        return normalized;
    }
}
