package de.pnnit.directwerk.modules.core.util;

public final class TitleNormalizer {

    public static final int MAX_TITLE_LENGTH = 255;

    private TitleNormalizer() {
    }

    public static String normalize(String rawTitle, String label) {
        if (rawTitle == null || rawTitle.isBlank()) {
            throw new IllegalArgumentException(label + " is required");
        }
        String normalized = rawTitle.trim();
        if (normalized.length() > MAX_TITLE_LENGTH) {
            throw new IllegalArgumentException(
                    label + " must be at most " + MAX_TITLE_LENGTH + " characters"
            );
        }
        return normalized;
    }

    public static String normalizeOptional(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
