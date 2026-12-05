package de.pnnit.directwerk.modules.email.sender;

import jakarta.mail.internet.AddressException;
import jakarta.mail.internet.InternetAddress;
import java.util.Map;
import org.springframework.util.StringUtils;

/**
 * Header-bound validation for the email transports, mirroring the checks the SMTP sender
 * applies before touching Jakarta Mail.
 *
 * <p>All values that end up in an RFC 5322 header ({@code to}, {@code from}, display name,
 * subject, custom headers) must reject CR/LF sequences: user-controlled inputs such as a
 * contact-form Reply-To address or an episode title rendered into a notification subject
 * would otherwise allow header/recipient injection.
 */
public final class EmailMessageValidator {

    public static final int MAX_ADDRESS_LENGTH = 254;
    public static final int MAX_DISPLAY_NAME_LENGTH = 200;
    public static final int MAX_HEADER_NAME_LENGTH = 100;
    public static final int MAX_HEADER_VALUE_LENGTH = 2000;

    private EmailMessageValidator() {
    }

    public static void requireAddress(String field, String value) {
        if (!isValidAddress(value)) {
            throw new EmailDeliveryException("Email " + field + " is invalid");
        }
    }

    /**
     * True when the transport accepts {@code value} as exactly one address. Delegates to the
     * same Jakarta Mail parser the sender uses, so quoted local parts are accepted and
     * NBSP/zero-width/BOM spellings that would throw later are rejected here (#1426 review).
     */
    public static boolean isValidAddress(String value) {
        if (value == null || containsLineBreak(value)) {
            return false;
        }
        // The transport trims the header value, so surrounding whitespace must not make an
        // otherwise valid address fail here (#1426 review). Internal whitespace stays invalid.
        String trimmed = value.trim();
        if (trimmed.length() > MAX_ADDRESS_LENGTH || containsUnquotedWhitespace(trimmed)) {
            return false;
        }
        try {
            InternetAddress[] parsed = InternetAddress.parse(trimmed, true);
            return parsed.length == 1
                    && !parsed[0].isGroup()
                    && parsed[0].getAddress() != null
                    && parsed[0].getAddress().indexOf('@') > 0
                    && parsed[0].getAddress().length() <= MAX_ADDRESS_LENGTH;
        } catch (AddressException ex) {
            return false;
        }
    }

    /** Whitespace is legal inside a quoted local part, but not elsewhere in an address. */
    private static boolean containsUnquotedWhitespace(String value) {
        boolean quoted = false;
        for (int index = 0; index < value.length(); index++) {
            char current = value.charAt(index);
            if (current == '"') {
                quoted = !quoted;
                continue;
            }
            if (!quoted
                    && (Character.isWhitespace(current)
                            || current == '\u00a0'
                            || current == '\u200b'
                            || current == '\ufeff'
                            || Character.isISOControl(current))) {
                return true;
            }
        }
        return false;
    }

    public static void requireDisplayName(String value) {
        if (!StringUtils.hasText(value)) {
            return;
        }
        if (value.length() > MAX_DISPLAY_NAME_LENGTH || containsLineBreak(value)) {
            throw new EmailDeliveryException("Email fromName is invalid");
        }
    }

    public static void requireNoLineBreaks(String field, String value) {
        if (containsLineBreak(value)) {
            throw new EmailDeliveryException("Email " + field + " must not contain line breaks");
        }
    }

    public static void requireHeaders(Map<String, String> headers) {
        if (headers == null) {
            return;
        }
        for (var header : headers.entrySet()) {
            String name = header.getKey();
            String value = header.getValue();
            if (!StringUtils.hasText(name) || value == null) {
                continue;
            }
            if (name.length() > MAX_HEADER_NAME_LENGTH
                    || name.indexOf(':') >= 0
                    || containsLineBreak(name)) {
                throw new EmailDeliveryException("Email header name is invalid");
            }
            if (value.length() > MAX_HEADER_VALUE_LENGTH || containsLineBreak(value)) {
                throw new EmailDeliveryException("Email header value is invalid");
            }
        }
    }

    public static boolean containsLineBreak(String value) {
        return value != null && (value.indexOf('\r') >= 0 || value.indexOf('\n') >= 0);
    }
}
