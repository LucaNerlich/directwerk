package de.pnnit.directwerk.controller.tenant;

import de.pnnit.directwerk.api.response.Response;
import de.pnnit.directwerk.modules.core.RequiresModule;
import de.pnnit.directwerk.modules.subscription.SubscriptionModule;
import de.pnnit.directwerk.modules.subscription.entity.AccessCode;
import de.pnnit.directwerk.modules.subscription.service.AccessCodeService;
import de.pnnit.directwerk.multitenancy.TenantContext;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.time.Instant;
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

@RestController
@Validated
@RequiresModule(SubscriptionModule.MODULE_KEY)
@PreAuthorize("hasRole('TENANT_ADMIN')")
@RequestMapping("/api/v1/tenant/access-codes")
public class TenantAccessCodeController {

    private final AccessCodeService accessCodeService;

    public TenantAccessCodeController(AccessCodeService accessCodeService) {
        this.accessCodeService = accessCodeService;
    }

    @GetMapping
    ResponseEntity<Response<List<AccessCodeView>>> listCodes(
            @RequestParam(defaultValue = "0") @Min(0) @Max(9_999_999) int page,
            @RequestParam(defaultValue = "100") @Min(1) @Max(200) int size
    ) {
        Long tenantId = TenantContext.requireTenantId();
        List<AccessCodeView> codes = accessCodeService.listCodes(tenantId, page, size).stream()
                .map(TenantAccessCodeController::toView)
                .toList();
        return ResponseEntity.ok(Response.ok(
                codes,
                Map.of(
                        "page", page,
                        "size", size,
                        "totalElements", accessCodeService.countCodes(tenantId)
                )
        ));
    }

    @ApiResponse(responseCode = "201", description = "Created")
    @PostMapping
    ResponseEntity<Response<List<AccessCodeView>>> createCodes(
            @Valid @RequestBody CreateAccessCodesRequest request
    ) {
        Long tenantId = TenantContext.requireTenantId();
        int count = request.count() != null ? request.count() : 1;
        List<AccessCodeView> created = accessCodeService.createCodes(
                        tenantId,
                        request.productId(),
                        request.durationDays(),
                        count
                ).stream()
                .map(TenantAccessCodeController::toView)
                .toList();
        return ResponseEntity.status(HttpStatus.CREATED).body(Response.created(created));
    }

    @DeleteMapping("/{codeId}")
    ResponseEntity<Response<AccessCodeView>> deactivateCode(
            @PathVariable @Positive Long codeId
    ) {
        Long tenantId = TenantContext.requireTenantId();
        AccessCode deactivated = accessCodeService.deactivateCode(tenantId, codeId);
        return ResponseEntity.ok(Response.ok(toView(deactivated)));
    }

    private static AccessCodeView toView(AccessCode accessCode) {
        return new AccessCodeView(
                accessCode.getId(),
                accessCode.getCode(),
                accessCode.getProduct().getId(),
                accessCode.getProduct().getSlug(),
                accessCode.getProduct().getTitle(),
                accessCode.getDurationDays(),
                accessCode.isActive(),
                accessCode.getCreatedAt(),
                accessCode.getRedeemedAt(),
                accessCode.getRedeemedByUser() != null ? accessCode.getRedeemedByUser().getEmail() : null
        );
    }

    public record CreateAccessCodesRequest(
            @NotNull @Positive Long productId,
            @NotNull @Min(1) @Max(3650) Integer durationDays,
            @Min(1) @Max(100) Integer count
    ) {
    }

    public record AccessCodeView(
            Long id,
            String code,
            Long productId,
            String productSlug,
            String productTitle,
            int durationDays,
            boolean active,
            Instant createdAt,
            Instant redeemedAt,
            String redeemedByEmail
    ) {
    }
}
