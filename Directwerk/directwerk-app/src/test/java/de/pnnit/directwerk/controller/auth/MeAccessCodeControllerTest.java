package de.pnnit.directwerk.controller.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.api.response.Response;
import de.pnnit.directwerk.controller.auth.MeAccessCodeController.RedeemAccessCodeRequest;
import de.pnnit.directwerk.controller.auth.MeAccessCodeController.RedeemAccessCodeView;
import de.pnnit.directwerk.modules.subscription.service.AccessCodeService;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import de.pnnit.directwerk.security.RoleConstants;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

@ExtendWith(MockitoExtension.class)
class MeAccessCodeControllerTest {

    @Mock
    private AccessCodeService accessCodeService;

    @Test
    void redeemDelegatesWithTenantAndUserAndReturnsAccessUntil() {
        Instant until = Instant.parse("2026-02-01T00:00:00Z");
        when(accessCodeService.redeem(5L, 1L, "abcd-efgh-jklm-npqr"))
                .thenReturn(new AccessCodeService.Redemption(7L, "Fan", until));
        MeAccessCodeController controller = new MeAccessCodeController(accessCodeService);
        DirectwerkUserPrincipal principal = new DirectwerkUserPrincipal(
                1L,
                "reader@example.test",
                "hash",
                5L,
                List.of(new SimpleGrantedAuthority(RoleConstants.SUBSCRIBER))
        );

        ResponseEntity<Response<RedeemAccessCodeView>> response = controller.redeem(
                principal,
                new RedeemAccessCodeRequest("abcd-efgh-jklm-npqr")
        );

        assertThat(response.getStatusCode().value()).isEqualTo(200);
        assertThat(response.getBody().data().productId()).isEqualTo(7L);
        assertThat(response.getBody().data().productTitle()).isEqualTo("Fan");
        assertThat(response.getBody().data().accessUntil()).isEqualTo(until);
    }
}
