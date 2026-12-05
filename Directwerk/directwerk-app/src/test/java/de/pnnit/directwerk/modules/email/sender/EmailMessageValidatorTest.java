package de.pnnit.directwerk.modules.email.sender;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class EmailMessageValidatorTest {

    @ParameterizedTest
    @ValueSource(strings = {
            "visitor@example.com",
            " visitor@example.com ",
            "visitor@example.com ",
            "\"John Doe\"@example.com"
    })
    void acceptsAddressesTheTransportAccepts(String value) {
        assertThat(EmailMessageValidator.isValidAddress(value)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "",
            "not-an-address",
            "a@b, c@d",
            "Team:a@b.com,c@d.com;",
            "visitor@example.com\r\nBcc: attacker@example.com",
            "visitor\u00a0@example.com",
            "visitor\u200b@example.com",
            "\ufeffvisitor@example.com"
    })
    void rejectsMalformedOrMultipleAddresses(String value) {
        assertThat(EmailMessageValidator.isValidAddress(value)).isFalse();
    }

    @Test
    void requireAddressThrowsForAnInvalidValue() {
        org.assertj.core.api.Assertions.assertThatThrownBy(
                        () -> EmailMessageValidator.requireAddress("Reply-To", "nope"))
                .isInstanceOf(EmailDeliveryException.class);
    }
}
