package de.pnnit.directwerk.modules.subscription.service;

import java.security.SecureRandom;

/**
 * Human-friendly 16-character access codes grouped as XXXX-XXXX-XXXX-XXXX.
 * Excludes easily confused letters/digits (0/O, 1/I).
 */
final class AccessCodeCodes {

    private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int LENGTH = 16;
    private static final int GROUP_SIZE = 4;
    private static final SecureRandom RANDOM = new SecureRandom();

    private AccessCodeCodes() {
    }

    static String generate() {
        StringBuilder compact = new StringBuilder(LENGTH);
        for (int i = 0; i < LENGTH; i++) {
            compact.append(ALPHABET.charAt(RANDOM.nextInt(ALPHABET.length())));
        }
        return format(compact);
    }

    /**
     * Normalizes user input to the canonical hyphenated form. Returns null for malformed
     * or unknown-character codes so callers can fail closed with the generic invalid code.
     */
    static String normalize(String raw) {
        if (raw == null) {
            return null;
        }
        StringBuilder compact = new StringBuilder(LENGTH);
        for (int i = 0; i < raw.length(); i++) {
            char c = Character.toUpperCase(raw.charAt(i));
            if (c == '-' || Character.isWhitespace(c)) {
                continue;
            }
            if (ALPHABET.indexOf(c) < 0) {
                return null;
            }
            compact.append(c);
            if (compact.length() > LENGTH) {
                return null;
            }
        }
        if (compact.length() != LENGTH) {
            return null;
        }
        return format(compact);
    }

    private static String format(CharSequence compact) {
        StringBuilder formatted = new StringBuilder(LENGTH + 3);
        for (int i = 0; i < LENGTH; i++) {
            if (i > 0 && i % GROUP_SIZE == 0) {
                formatted.append('-');
            }
            formatted.append(compact.charAt(i));
        }
        return formatted.toString();
    }
}
