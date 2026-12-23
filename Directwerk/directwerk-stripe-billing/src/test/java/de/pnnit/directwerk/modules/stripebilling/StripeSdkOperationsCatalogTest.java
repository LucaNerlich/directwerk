package de.pnnit.directwerk.modules.stripebilling;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;

import com.stripe.model.Price;
import com.stripe.model.Product;
import com.stripe.net.RequestOptions;
import com.stripe.param.PriceCreateParams;
import com.stripe.param.ProductCreateParams;
import de.pnnit.directwerk.modules.subscription.entity.BillingInterval;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;
import org.mockito.Mockito;

/** Issue #1556: concurrent catalog syncs must share Stripe create idempotency keys. */
class StripeSdkOperationsCatalogTest {

    @Test
    void upsertProductAndPriceUsesIdempotencyKeysForCreateCalls() {
        StripeSdkOperations operations =
                new StripeSdkOperations(new StripeProperties("sk_test_1", "whsec_test"));
        Product createdProduct = new Product();
        createdProduct.setId("prod_1");
        Price createdPrice = new Price();
        createdPrice.setId("price_1");

        try (MockedStatic<Product> productStatic = Mockito.mockStatic(Product.class);
                MockedStatic<Price> priceStatic = Mockito.mockStatic(Price.class)) {
            productStatic.when(() -> Product.create(
                    any(ProductCreateParams.class), any(RequestOptions.class)))
                    .thenReturn(createdProduct);
            priceStatic.when(() -> Price.create(
                    any(PriceCreateParams.class), any(RequestOptions.class)))
                    .thenReturn(createdPrice);

            StripeOperations.CatalogIds ids = operations.upsertProductAndPrice(
                    "acct_1",
                    null,
                    null,
                    "Premium",
                    null,
                    500L,
                    "EUR",
                    BillingInterval.MONTH,
                    "catalog-10-20-abc");

            assertEquals(new StripeOperations.CatalogIds("prod_1", "price_1"), ids);

            ArgumentCaptor<RequestOptions> productOptions = ArgumentCaptor.forClass(RequestOptions.class);
            productStatic.verify(() -> Product.create(
                    any(ProductCreateParams.class), productOptions.capture()));
            assertEquals("catalog-10-20-abc-product", productOptions.getValue().getIdempotencyKey());

            ArgumentCaptor<RequestOptions> priceOptions = ArgumentCaptor.forClass(RequestOptions.class);
            priceStatic.verify(() -> Price.create(
                    any(PriceCreateParams.class), priceOptions.capture()));
            assertEquals("catalog-10-20-abc-price", priceOptions.getValue().getIdempotencyKey());
        }
    }
}
