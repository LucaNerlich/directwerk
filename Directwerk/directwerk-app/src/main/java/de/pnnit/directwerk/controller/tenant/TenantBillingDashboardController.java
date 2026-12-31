package de.pnnit.directwerk.controller.tenant;

import de.pnnit.directwerk.api.response.Response;
import de.pnnit.directwerk.modules.core.FeatureModuleKeys;
import de.pnnit.directwerk.modules.core.RequiresModule;
import de.pnnit.directwerk.modules.stripebilling.BillingDashboardService;
import de.pnnit.directwerk.multitenancy.TenantContext;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Validated
@RequiresModule(FeatureModuleKeys.SUBSCRIPTION)
@PreAuthorize("hasRole('TENANT_ADMIN')")
@RequestMapping("/api/v1/tenant/billing")
@RequiredArgsConstructor
public class TenantBillingDashboardController {

    private final BillingDashboardService billingDashboardService;

    @GetMapping("/dashboard")
    ResponseEntity<Response<BillingDashboardService.BillingDashboard>> dashboard(
            @RequestParam(required = false) @Size(max = 200) String q
    ) {
        Long tenantId = TenantContext.requireTenantId();
        return ResponseEntity.ok(Response.ok(billingDashboardService.snapshot(tenantId, q)));
    }
}
