package de.pnnit.directwerk.modules.core.util;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

class CoreUtilTest {

    @Test
    void emailNormalizerTrimsAndLowercases() {
        assertThat(EmailNormalizer.normalize(" Admin@Example.com ")).isEqualTo("admin@example.com");
    }

    @Test
    void emailNormalizerRejectsBlank() {
        assertThatThrownBy(() -> EmailNormalizer.normalize(" "))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void passwordPolicyEnforcesLength() {
        assertThatThrownBy(() -> PasswordPolicy.validate("short"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("at most 72 bytes");
        PasswordPolicy.validate("valid-password");
    }

    @Test
    void titleNormalizerTrimsAndLabelsErrors() {
        assertThat(TitleNormalizer.normalize("  Hello world  ", "Series title")).isEqualTo("Hello world");
        assertThatThrownBy(() -> TitleNormalizer.normalize(" ", "Series title"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Series title is required");
        assertThatThrownBy(() -> TitleNormalizer.normalize("a".repeat(256), "Episode title"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Episode title must be at most 255 characters");
    }

    @Test
    void tokenHashUtilGeneratesDistinctTokens() {
        String first = TokenHashUtil.generateUrlSafeToken(32);
        String second = TokenHashUtil.generateUrlSafeToken(32);
        assertThat(first).isNotEqualTo(second);
        assertThat(TokenHashUtil.sha256Hex(first)).isNotEqualTo(first);
    }

    @Test
    void tokenHashUtilRejectsLowEntropyLengths() {
        assertThatThrownBy(() -> TokenHashUtil.generateUrlSafeToken(0))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("128 bits");
        assertThatThrownBy(() -> TokenHashUtil.generateUrlSafeToken(15))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("128 bits");
        assertThat(TokenHashUtil.generateUrlSafeToken(16)).isNotBlank();
    }

    @Test
    void slugNormalizerNormalizesProductLikeSlug() {
        assertThat(SlugNormalizer.normalize(" Supporter-1 ")).isEqualTo("supporter-1");
    }
}
