package de.pnnit.directwerk.modules.subscription.service;

import de.pnnit.directwerk.modules.content.TenantEntitlementsChangedEvent;
import de.pnnit.directwerk.modules.core.RequiresModule;
import de.pnnit.directwerk.modules.core.entity.MembershipStatus;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantMembership;
import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.core.repository.TenantMembershipRepository;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.core.repository.UserRepository;
import de.pnnit.directwerk.modules.core.util.OffsetLimitPageRequest;
import de.pnnit.directwerk.modules.subscription.SubscriptionModule;
import de.pnnit.directwerk.modules.subscription.entity.AccessCode;
import de.pnnit.directwerk.modules.subscription.entity.OfferingType;
import de.pnnit.directwerk.modules.subscription.entity.Subscription;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionProduct;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionSource;
import de.pnnit.directwerk.modules.subscription.entity.SubscriptionStatus;
import de.pnnit.directwerk.modules.subscription.event.SubscriptionMembershipActivatedEvent;
import de.pnnit.directwerk.modules.subscription.exception.AccessCodeException;
import de.pnnit.directwerk.modules.subscription.repository.AccessCodeRepository;
import de.pnnit.directwerk.modules.subscription.repository.SubscriptionRepository;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@RequiresModule(SubscriptionModule.MODULE_KEY)
public class AccessCodeService {

    static final int MAX_CODES_PER_REQUEST = 100;
    static final int MAX_DURATION_DAYS = 3650;

    private final AccessCodeRepository accessCodeRepository;
    private final SubscriptionRepository subscriptionRepository;
    private final SubscriptionProductService subscriptionProductService;
    private final TenantRepository tenantRepository;
    private final UserRepository userRepository;
    private final TenantMembershipRepository tenantMembershipRepository;
    private final ApplicationEventPublisher eventPublisher;

    @Transactional
    public List<AccessCode> createCodes(Long tenantId, Long productId, int durationDays, int count) {
        if (count < 1 || count > MAX_CODES_PER_REQUEST) {
            throw AccessCodeException.badRequest(
                    "ACCESS_CODE_COUNT_INVALID",
                    "Create between 1 and " + MAX_CODES_PER_REQUEST + " codes at once"
            );
        }
        if (durationDays < 1 || durationDays > MAX_DURATION_DAYS) {
            throw AccessCodeException.badRequest(
                    "ACCESS_CODE_DURATION_INVALID",
                    "Access duration must be between 1 and " + MAX_DURATION_DAYS + " days"
            );
        }
        SubscriptionProduct product = subscriptionProductService.requireProduct(tenantId, productId);
        if (!product.isActive() || product.getOfferingType() != OfferingType.LEVEL) {
            throw AccessCodeException.badRequest(
                    "ACCESS_CODE_PRODUCT_INVALID",
                    "Access codes require an active level product"
            );
        }

        Tenant tenant = tenantRepository.getReferenceById(tenantId);
        List<AccessCode> created = new ArrayList<>(count);
        for (int i = 0; i < count; i++) {
            AccessCode accessCode = new AccessCode();
            accessCode.setTenant(tenant);
            accessCode.setProduct(product);
            accessCode.setDurationDays(durationDays);
            accessCode.setActive(true);
            accessCode.setCode(generateUniqueCode(tenantId));
            created.add(accessCode);
        }
        return accessCodeRepository.saveAll(created);
    }

    @Transactional(readOnly = true)
    public List<AccessCode> listCodes(Long tenantId, int page, int size) {
        long offset = (long) page * size;
        if (offset > Integer.MAX_VALUE) {
            return List.of();
        }
        Pageable pageable = OffsetLimitPageRequest.of(size, (int) offset);
        return accessCodeRepository.findDetailedByTenantId(tenantId, pageable);
    }

    @Transactional(readOnly = true)
    public long countCodes(Long tenantId) {
        return accessCodeRepository.countByTenantId(tenantId);
    }

    @Transactional
    public AccessCode deactivateCode(Long tenantId, Long codeId) {
        AccessCode accessCode = accessCodeRepository.findDetailedByIdAndTenantIdForUpdate(codeId, tenantId)
                .orElseThrow(() -> AccessCodeException.notFound(
                        "ACCESS_CODE_NOT_FOUND",
                        "Access code not found: " + codeId
                ));
        if (accessCode.getRedeemedAt() != null) {
            throw AccessCodeException.conflict(
                    "ACCESS_CODE_ALREADY_REDEEMED",
                    "Redeemed access codes cannot be deactivated"
            );
        }
        accessCode.setActive(false);
        return accessCodeRepository.save(accessCode);
    }

    @Transactional
    public Redemption redeem(Long tenantId, Long userId, String rawCode) {
        String code = AccessCodeCodes.normalize(rawCode);
        if (code == null) {
            throw invalidCode();
        }

        TenantMembership membership = tenantMembershipRepository
                .findByUserIdAndTenantId(userId, tenantId)
                .orElseThrow(() -> AccessCodeException.forbidden(
                        "ACCESS_CODE_MEMBERSHIP_REQUIRED",
                        "Active tenant membership is required to redeem a code"
                ));
        if (membership.getStatus() != MembershipStatus.ACTIVE) {
            throw AccessCodeException.forbidden(
                    "ACCESS_CODE_MEMBERSHIP_REQUIRED",
                    "Active tenant membership is required to redeem a code"
            );
        }
        User user = userRepository.findById(userId)
                .orElseThrow(() -> AccessCodeException.forbidden(
                        "ACCESS_CODE_MEMBERSHIP_REQUIRED",
                        "Active tenant membership is required to redeem a code"
                ));

        AccessCode accessCode = accessCodeRepository.findByTenantIdAndCodeForUpdate(tenantId, code)
                .orElseThrow(AccessCodeService::invalidCode);
        if (!accessCode.isActive()) {
            throw invalidCode();
        }
        if (accessCode.getRedeemedAt() != null) {
            throw AccessCodeException.conflict(
                    "ACCESS_CODE_ALREADY_REDEEMED",
                    "This access code has already been redeemed"
            );
        }

        SubscriptionProduct product = accessCode.getProduct();
        if (!product.isActive() || product.getOfferingType() != OfferingType.LEVEL) {
            throw AccessCodeException.conflict(
                    "ACCESS_CODE_PRODUCT_INACTIVE",
                    "The level for this access code is no longer available"
            );
        }

        Instant now = Instant.now();
        Duration duration = Duration.ofDays(accessCode.getDurationDays());
        Subscription existing = subscriptionRepository
                .findByTenantIdAndUserIdAndProductIdForUpdate(tenantId, userId, product.getId())
                .orElse(null);
        Subscription subscription;
        if (existing == null) {
            subscription = new Subscription();
            subscription.setTenant(tenantRepository.getReferenceById(tenantId));
            subscription.setUser(user);
            subscription.setProduct(product);
            subscription.setSource(SubscriptionSource.ACCESS_CODE);
            subscription.setStatus(SubscriptionStatus.ACTIVE);
            subscription.setStartedAt(now);
            subscription.setEndsAt(now.plus(duration));
        } else if (existing.getSource() == SubscriptionSource.ACCESS_CODE) {
            subscription = existing;
            boolean currentlyActive = existing.isActiveAt(now);
            Instant base = currentlyActive && existing.getEndsAt() != null && existing.getEndsAt().isAfter(now)
                    ? existing.getEndsAt()
                    : now;
            subscription.setStatus(SubscriptionStatus.ACTIVE);
            if (!currentlyActive) {
                subscription.setStartedAt(now);
            }
            subscription.setEndsAt(base.plus(duration));
        } else if (existing.isActiveAt(now)) {
            throw AccessCodeException.conflict(
                    "ACCESS_CODE_ALREADY_ACTIVE",
                    "You already have active access to this level"
            );
        } else {
            if (hasStripeIdentifiers(existing) && existing.getStatus() != SubscriptionStatus.CANCELED) {
                throw AccessCodeException.conflict(
                        "ACCESS_CODE_BILLING_CONFLICT",
                        "This level has an active billing relationship that must be canceled first"
                );
            }
            if (existing.getStatus() == SubscriptionStatus.CANCELED) {
                existing.setExternalSubscriptionId(null);
                existing.setExternalPaymentId(null);
            }
            subscription = existing;
            subscription.setStatus(SubscriptionStatus.ACTIVE);
            subscription.setSource(SubscriptionSource.ACCESS_CODE);
            subscription.setStartedAt(now);
            subscription.setEndsAt(now.plus(duration));
        }
        subscription = subscriptionRepository.save(subscription);

        accessCode.setRedeemedAt(now);
        accessCode.setRedeemedByUser(user);
        accessCodeRepository.save(accessCode);

        eventPublisher.publishEvent(new TenantEntitlementsChangedEvent(tenantId));
        eventPublisher.publishEvent(new SubscriptionMembershipActivatedEvent(tenantId, userId));
        return new Redemption(product.getId(), product.getTitle(), subscription.getEndsAt());
    }

    private String generateUniqueCode(Long tenantId) {
        for (int attempt = 0; attempt < 10; attempt++) {
            String code = AccessCodeCodes.generate();
            if (!accessCodeRepository.existsByTenantIdAndCode(tenantId, code)) {
                return code;
            }
        }
        throw new IllegalStateException("Could not generate a unique access code");
    }

    private static boolean hasStripeIdentifiers(Subscription subscription) {
        return hasText(subscription.getExternalSubscriptionId())
                || hasText(subscription.getExternalPaymentId());
    }

    private static boolean hasText(String value) {
        return value != null && !value.isBlank();
    }

    private static AccessCodeException invalidCode() {
        return AccessCodeException.badRequest(
                "ACCESS_CODE_INVALID",
                "This access code is invalid or no longer available"
        );
    }

    public record Redemption(Long productId, String productTitle, Instant accessUntil) {
    }
}
