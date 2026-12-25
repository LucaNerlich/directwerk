package de.pnnit.directwerk.controller.auth;

import de.pnnit.directwerk.api.response.Response;
import de.pnnit.directwerk.modules.core.RequiresModule;
import de.pnnit.directwerk.modules.subscription.SubscriptionModule;
import de.pnnit.directwerk.modules.subscription.service.AccessCodeService;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import de.pnnit.directwerk.security.SecurityUtils;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Validated
@RequiresModule(SubscriptionModule.MODULE_KEY)
@PreAuthorize("isAuthenticated()")
@RequestMapping("/api/v1/me/access-codes")
public class MeAccessCodeController {

    private final AccessCodeService accessCodeService;

    public MeAccessCodeController(AccessCodeService accessCodeService) {
        this.accessCodeService = accessCodeService;
    }

    @PostMapping("/redeem")
    ResponseEntity<Response<RedeemAccessCodeView>> redeem(
            @AuthenticationPrincipal DirectwerkUserPrincipal principal,
            @Valid @RequestBody RedeemAccessCodeRequest request
    ) {
        DirectwerkUserPrincipal user = SecurityUtils.requireTenantPrincipal(principal);
        AccessCodeService.Redemption redemption = accessCodeService.redeem(
                user.tenantId(),
                user.userId(),
                request.code()
        );
        return ResponseEntity.ok(Response.ok(new RedeemAccessCodeView(
                redemption.productId(),
                redemption.productTitle(),
                redemption.accessUntil()
        )));
    }

    public record RedeemAccessCodeRequest(
            @NotBlank @Size(min = 4, max = 64) String code
    ) {
    }

    public record RedeemAccessCodeView(
            Long productId,
            String productTitle,
            Instant accessUntil
    ) {
    }
}
