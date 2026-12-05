package de.pnnit.directwerk.modules.subscription.entity;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import org.junit.jupiter.api.Test;

class SubscriptionTest {

    private static final Instant NOW = Instant.parse("2026-12-05T12:00:00Z");

    @Test
    void activeWithoutAnEndIsActive() {
        Subscription subscription = new Subscription();
        subscription.setStatus(SubscriptionStatus.ACTIVE);
        subscription.setEndsAt(null);

        assertTrue(subscription.isActiveAt(NOW));
    }

    @Test
    void theEndBoundaryIsExclusive() {
        Subscription subscription = new Subscription();
        subscription.setStatus(SubscriptionStatus.ACTIVE);
        subscription.setEndsAt(NOW);

        assertFalse(subscription.isActiveAt(NOW));
        assertTrue(subscription.isActiveAt(NOW.minusSeconds(1)));
    }

    @Test
    void anyNonActiveStatusIsInactive() {
        Subscription subscription = new Subscription();
        subscription.setStatus(SubscriptionStatus.CANCELED);
        subscription.setEndsAt(NOW.plusSeconds(3600));

        assertFalse(subscription.isActiveAt(NOW));
    }
}
