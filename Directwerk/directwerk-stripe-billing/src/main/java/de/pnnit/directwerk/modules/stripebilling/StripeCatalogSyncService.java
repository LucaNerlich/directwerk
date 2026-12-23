package de.pnnit.directwerk.modules.stripebilling;

import de.pnnit.directwerk.modules.core.RequiresModule;
import de.pnnit.directwerk.modules.subscription.entity.BillingInterval;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionProduct;
import de.pnnit.directwerk.modules.stripebilling.entity.TenantStripeAccount;
import de.pnnit.directwerk.modules.subscription.service.SubscriptionProductService;
import java.nio.charset.StandardCharsets;
import org.springframework.stereotype.Service;
import org.springframework.util.DigestUtils;

@Service
public class StripeCatalogSyncService {

    private final StripeOperations stripeOperations;
    private final StripeConnectService stripeConnectService;
    private final SubscriptionProductService subscriptionProductService;

    public StripeCatalogSyncService(
            StripeOperations stripeOperations,
            StripeConnectService stripeConnectService,
            SubscriptionProductService subscriptionProductService
    ) {
        this.stripeOperations = stripeOperations;
        this.stripeConnectService = stripeConnectService;
        this.subscriptionProductService = subscriptionProductService;
    }

    // Not @Transactional (issue #307): upsertProductAndPrice is a remote Stripe HTTP call.
    // requireProduct and assignStripeIds each open their own short transaction instead.
    @RequiresModule(StripeBillingModule.KEY)
    public SubscriptionProduct syncProduct(Long tenantId, Long productId) {
        SubscriptionProduct product = subscriptionProductService.requireProduct(tenantId, productId);
        if (product.getPriceCents() == null || product.getPriceCents() <= 0) {
            throw new IllegalArgumentException("Product price must be greater than 0 before Stripe sync");
        }
        if (product.getCurrency() == null || product.getCurrency().isBlank()) {
            throw new IllegalArgumentException("Product currency is required");
        }
        TenantStripeAccount account = stripeConnectService.requireChargeableAccount(tenantId);
        StripeOperations.CatalogIds ids = stripeOperations.upsertProductAndPrice(
                account.getStripeAccountId(),
                product.getStripeProductId(),
                product.getStripePriceId(),
                product.getTitle(),
                product.getDescription(),
                product.getPriceCents(),
                product.getCurrency(),
                product.getBillingInterval(),
                catalogIdempotencyKey(
                        tenantId,
                        productId,
                        product.getStripeProductId(),
                        product.getStripePriceId(),
                        product.getTitle(),
                        product.getDescription(),
                        product.getPriceCents(),
                        product.getCurrency(),
                        product.getBillingInterval()
                )
        );
        return subscriptionProductService.assignStripeIds(tenantId, productId, ids.productId(), ids.priceId());
    }

    // #1556: concurrent syncs see the same product ids and hit the same Stripe create calls;
    // a deterministic key makes Stripe collapse them to one Product/Price instead of orphaning one.
    static String catalogIdempotencyKey(
            Long tenantId,
            Long productId,
            String existingProductId,
            String existingPriceId,
            String title,
            String description,
            long priceCents,
            String currency,
            BillingInterval interval
    ) {
        Object[] fields = {
                tenantId, productId, existingProductId, existingPriceId,
                title, description, priceCents, currency, interval
        };
        StringBuilder desired = new StringBuilder();
        for (Object field : fields) {
            if (field == null) {
                desired.append("-1:");
            } else {
                String value = String.valueOf(field);
                desired.append(value.length()).append(':').append(value);
            }
        }
        String hash = DigestUtils.md5DigestAsHex(desired.toString().getBytes(StandardCharsets.UTF_8));
        return "catalog-" + tenantId + "-" + productId + "-" + hash;
    }
}
