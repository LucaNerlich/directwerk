package de.pnnit.directwerk.controller.tenant;

import de.pnnit.directwerk.api.response.Response;
import de.pnnit.directwerk.modules.subscription.entity.Subscription;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionProduct;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionSource;
import de.pnnit.directwerk.modules.subscription.service.SubscriptionService;
import de.pnnit.directwerk.multitenancy.TenantContext;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;

@RestController
@Validated
@PreAuthorize("hasRole('TENANT_ADMIN')")
@RequestMapping("/api/v1/tenant/subscriptions")
public class TenantSubscriptionController {

    private final SubscriptionService subscriptionService;

    public TenantSubscriptionController(SubscriptionService subscriptionService) {
        this.subscriptionService = subscriptionService;
    }

    @ApiResponse(responseCode = "201", description = "Created")
    @PostMapping
    ResponseEntity<Response<SubscriptionView>> grantSubscription(@Valid @RequestBody GrantSubscriptionRequest request) {
        Long tenantId = TenantContext.requireTenantId();
        Subscription subscription = subscriptionService.grantManualSubscription(
                tenantId,
                request.email(),
                request.productId()
        );
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Response.created(toView(subscription)));
    }

    /**
     * Lists one page of the tenant's subscriptions of a billing source (#893).
     *
     * <p>The studio grants page filters to {@code MANUAL} instead of loading the whole
     * subscriber directory; the default page keeps that first paint bounded.
     */
    @Operation(summary = "List subscriptions by billing source",
            description = "Newest first. The default MANUAL source feeds the studio grants page.")
    @GetMapping
    ResponseEntity<Response<List<SubscriptionView>>> listSubscriptions(
            @RequestParam(defaultValue = "MANUAL") SubscriptionSource source,
            @RequestParam(defaultValue = "0") @Min(0) @Max(9_999_999) int page,
            @RequestParam(defaultValue = "100") @Min(1) @Max(200) int size
    ) {
        Long tenantId = TenantContext.requireTenantId();
        List<SubscriptionView> subscriptions = subscriptionService
                .listSubscriptionsBySource(tenantId, source, page, size)
                .stream()
                .map(TenantSubscriptionController::toView)
                .toList();
        return ResponseEntity.ok(Response.ok(
                subscriptions,
                Map.of(
                        "page", page,
                        "size", size,
                        "totalElements", subscriptionService.countSubscriptionsBySource(tenantId, source)
                )
        ));
    }

    @DeleteMapping("/{subscriptionId}")
    ResponseEntity<Response<SubscriptionView>> revokeSubscription(
            @PathVariable @Positive Long subscriptionId
    ) {
        Long tenantId = TenantContext.requireTenantId();
        Subscription subscription = subscriptionService.revokeSubscription(tenantId, subscriptionId);
        return ResponseEntity.ok(Response.ok(toView(subscription)));
    }

    private static SubscriptionView toView(Subscription subscription) {
        SubscriptionProduct product = subscription.getProduct();
        return new SubscriptionView(
                subscription.getId(),
                subscription.getUser().getId(),
                subscription.getUser().getEmail(),
                product.getId(),
                product.getSlug(),
                product.getTitle(),
                subscription.getStatus().name(),
                subscription.getSource().name(),
                subscription.getExternalSubscriptionId()
        );
    }

    public record GrantSubscriptionRequest(
            @NotBlank @Email String email,
            @NotNull @Positive Long productId
    ) {
    }

    public record SubscriptionView(
            Long id,
            Long userId,
            String email,
            Long productId,
            String productSlug,
            String productTitle,
            String status,
            String source,
            String externalSubscriptionId
    ) {
    }
}
