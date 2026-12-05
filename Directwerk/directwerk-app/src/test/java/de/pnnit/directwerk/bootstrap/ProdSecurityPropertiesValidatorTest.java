package de.pnnit.directwerk.bootstrap;

import de.pnnit.directwerk.config.DirectwerkConfig;
import de.pnnit.directwerk.config.DirectwerkProperties;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class ProdSecurityPropertiesValidatorTest {

    private static final String STRONG_SECRET = "a".repeat(32);

    @Mock
    private DirectwerkConfig directwerkConfig;

    private static DirectwerkProperties.Security security(
            String platformClientSecret, String tenantClientSecret) {
        return security("https://api.example.com", platformClientSecret, tenantClientSecret);
    }

    private static DirectwerkProperties.Security security(
            String issuer, String platformClientSecret, String tenantClientSecret) {
        return new DirectwerkProperties.Security(
                issuer,
                "directwerk-api",
                "platform-client",
                "tenant-client",
                platformClientSecret,
                tenantClientSecret,
                "private-key",
                "public-key",
                "jdbc",
                null,
                null,
                null,
                null,
                List.of()
        );
    }

    @Test
    void rejectsMissingProductionSecrets() {
        when(directwerkConfig.security()).thenReturn(security("", STRONG_SECRET));
        when(directwerkConfig.isExposeDevTokens()).thenReturn(false);

        ProdSecurityPropertiesValidator validator = new ProdSecurityPropertiesValidator(directwerkConfig);

        assertThatThrownBy(validator::validateProductionSecurity)
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("DIRECTWERK_PLATFORM_CLIENT_SECRET");
    }

    @Test
    void rejectsExposeDevTokensInProduction() {
        when(directwerkConfig.security()).thenReturn(security(STRONG_SECRET, STRONG_SECRET));
        when(directwerkConfig.isExposeDevTokens()).thenReturn(true);

        ProdSecurityPropertiesValidator validator = new ProdSecurityPropertiesValidator(directwerkConfig);

        assertThatThrownBy(validator::validateProductionSecurity)
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("EXPOSE_DEV_TOKENS");
    }

    @Test
    void rejectsAnIssuerWithoutAHost() {
        when(directwerkConfig.security()).thenReturn(security("https:///api", STRONG_SECRET, STRONG_SECRET));

        ProdSecurityPropertiesValidator validator = new ProdSecurityPropertiesValidator(directwerkConfig);

        assertThatThrownBy(validator::validateProductionSecurity)
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("must include a host");
    }

    @Test
    void rejectsAnUnparseableOrHttpIssuer() {
        for (String issuer : new String[] {"https://", "http://issuer.example.com"}) {
            when(directwerkConfig.security()).thenReturn(security(issuer, STRONG_SECRET, STRONG_SECRET));
            ProdSecurityPropertiesValidator validator = new ProdSecurityPropertiesValidator(directwerkConfig);

            assertThatThrownBy(validator::validateProductionSecurity)
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessageContaining("DIRECTWERK_ISSUER");
        }
    }

    @Test
    void rejectsAPaddedOrNonCanonicalIssuer() {
        for (String issuer : new String[] {
                " https://issuer.example.com",
                "https://issuer.example.com?x=1",
                "https://issuer.example.com#frag",
                "https://user@issuer.example.com"
        }) {
            when(directwerkConfig.security()).thenReturn(security(issuer, STRONG_SECRET, STRONG_SECRET));
            ProdSecurityPropertiesValidator validator = new ProdSecurityPropertiesValidator(directwerkConfig);

            assertThatThrownBy(validator::validateProductionSecurity)
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessageContaining("DIRECTWERK_ISSUER");
        }
    }

    @Test
    void rejectsWeakPlatformClientSecret() {
        when(directwerkConfig.security()).thenReturn(security("too-short", STRONG_SECRET));
        when(directwerkConfig.isExposeDevTokens()).thenReturn(false);

        ProdSecurityPropertiesValidator validator = new ProdSecurityPropertiesValidator(directwerkConfig);

        assertThatThrownBy(validator::validateProductionSecurity)
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("DIRECTWERK_PLATFORM_CLIENT_SECRET")
                .hasMessageContaining("32 characters");
    }

    @Test
    void allowsEmptyTrustedProxiesWithFrameworkForwardHeaders() {
        when(directwerkConfig.security()).thenReturn(security(STRONG_SECRET, STRONG_SECRET));
        when(directwerkConfig.isExposeDevTokens()).thenReturn(false);

        ProdSecurityPropertiesValidator validator = new ProdSecurityPropertiesValidator(directwerkConfig);

        validator.validateProductionSecurity();
    }
}
