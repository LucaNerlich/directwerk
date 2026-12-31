'use client'

import {toQueryString} from '@directwerk/api/client/queryString'
import {parseAccessCodeEnvelope, parseAccessCodeListEnvelope, parseAccessCodePage, parseBillingDashboardEnvelope, parseLevelListEnvelope, parseProductEnvelope, parseProductListEnvelope, parseProductRuleListEnvelope, parseStripeOnboardEnvelope, parseStripeStatusEnvelope, parseSubscriptionGrantEnvelope, parseSubscriptionGrantPage, parseSubscriberFeedAdminEnvelope, parseSubscriberFeedAdminPage, parseArticleFeedAdminEnvelope, parseArticleFeedAdminPage} from '@directwerk/api/validation/catalog'

import type {
    AccessCode,
    ArticleFeedAdminView,
    BillingDashboard,
    CreateAccessCodesInput,
    DirectoryListPage,
    GrantSubscriptionInput,
    LevelSummary,
    ProductAccessRule,
    ProductAccessRuleInput,
    StripeStatus,
    SubscriberFeedAdminView,
    SubscriptionGrant,
    SubscriptionProduct,
    CreateProductInput,
    UpdateProductInput,
} from '@directwerk/api/types'
import {
    authenticatedRequest,
    jsonInit,
    request,
    studioGet,
    studioMutate,
} from './studioApiCore'

const invalidProductMessage = 'Der Server hat ein ungültiges Produkt gesendet.'
const invalidGrantMessage = 'Der Server hat eine ungültige Freischaltung gesendet.'
const invalidFeedMessage = 'Der Server hat ein ungültiges Feed gesendet.'

export async function getStripeStatus(): Promise<StripeStatus> {
    return studioGet(
        '/api/proxy/tenant/stripe/status',
        
        parseStripeStatusEnvelope,
        'Der Server hat ungültigen Stripe-Status gesendet.',
    )
}

export async function startStripeOnboard(
    returnUrl: string,
    refreshUrl: string,
): Promise<string> {
    const url = parseStripeOnboardEnvelope(
        await authenticatedRequest('/api/proxy/tenant/stripe/onboard', '', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({returnUrl, refreshUrl}),
        }),
    )
    if (url === null) {
        throw new Error('Der Server hat keine Stripe-Onboarding-URL gesendet.')
    }
    return url
}

export async function getBillingDashboard(q?: string): Promise<BillingDashboard> {
    const query = toQueryString({q})
    return studioGet(
        `/api/proxy/tenant/billing/dashboard${query}`,
        
        parseBillingDashboardEnvelope,
        'Der Server hat ungültige Zahlungsdaten gesendet.',
    )
}

export async function syncProductStripe(
        productId: number,
): Promise<SubscriptionProduct> {
    return studioMutate(
        `/api/proxy/tenant/products/${productId}/sync-stripe`,
        
        jsonInit('POST', {}),
        parseProductEnvelope,
        invalidProductMessage,
    )
}

export async function listProducts(
    ): Promise<SubscriptionProduct[]> {
    return studioGet(
        '/api/proxy/tenant/products',
        
        parseProductListEnvelope,
        'Der Server hat eine ungültige Produktliste gesendet.',
    )
}

/** Unauthenticated; results are sorted by sortOrder ascending. */
export async function listPublicLevels(): Promise<LevelSummary[]> {
    const parsed = parseLevelListEnvelope(
        await request('/api/proxy/public/levels', ''),
    )
    if (parsed === null) {
        throw new Error('Der Server hat eine ungültige Stufenliste gesendet.')
    }

    return parsed.data
}

export async function createProduct(
        input: CreateProductInput,
): Promise<SubscriptionProduct> {
    return studioMutate(
        '/api/proxy/tenant/products',
        
        jsonInit('POST', input),
        parseProductEnvelope,
        invalidProductMessage,
    )
}

export async function updateProduct(
        productId: number,
    input: UpdateProductInput,
): Promise<SubscriptionProduct> {
    return studioMutate(
        `/api/proxy/tenant/products/${productId}`,
        
        jsonInit('PUT', input),
        parseProductEnvelope,
        invalidProductMessage,
    )
}

export async function deactivateProduct(
        productId: number,
): Promise<SubscriptionProduct> {
    return studioMutate(
        `/api/proxy/tenant/products/${productId}`,
        
        {method: 'DELETE'},
        parseProductEnvelope,
        invalidProductMessage,
    )
}

export async function listProductRules(
        productId: number,
): Promise<ProductAccessRule[]> {
    return studioGet(
        `/api/proxy/tenant/products/${productId}/rules`,
        
        parseProductRuleListEnvelope,
        'Der Server hat ungültige Produktregeln gesendet.',
    )
}

export async function replaceProductRules(
        productId: number,
    rules: ProductAccessRuleInput[],
): Promise<ProductAccessRule[]> {
    return studioMutate(
        `/api/proxy/tenant/products/${productId}/rules`,
        
        jsonInit('PUT', {rules}),
        parseProductRuleListEnvelope,
        'Der Server hat ungültige Produktregeln gesendet.',
    )
}

export async function grantSubscription(
        input: GrantSubscriptionInput,
): Promise<SubscriptionGrant> {
    return studioMutate(
        '/api/proxy/tenant/subscriptions',
        
        jsonInit('POST', input),
        parseSubscriptionGrantEnvelope,
        invalidGrantMessage,
    )
}

export async function revokeSubscription(
        subscriptionId: number,
): Promise<SubscriptionGrant> {
    return studioMutate(
        `/api/proxy/tenant/subscriptions/${subscriptionId}`,
        
        {method: 'DELETE'},
        parseSubscriptionGrantEnvelope,
        invalidGrantMessage,
    )
}

/**
 * Manual grants only, one page plus the server-side total (#893): the grants page used
 * to walk the whole subscriber directory to find the MANUAL rows.
 */
export async function listManualGrants(
    page = 0,
    size = 100,
): Promise<DirectoryListPage<SubscriptionGrant>> {
    const parsed = parseSubscriptionGrantPage(
        await authenticatedRequest(
            `/api/proxy/tenant/subscriptions?source=MANUAL&page=${page}&size=${size}`,
            '',
        ),
    )
    if (parsed === null) {
        throw new Error(invalidGrantMessage)
    }
    return parsed
}

export async function listAccessCodes(
    page = 0,
    size = 50,
): Promise<DirectoryListPage<AccessCode>> {
    const parsed = parseAccessCodePage(
        await authenticatedRequest(
            `/api/proxy/tenant/access-codes?page=${page}&size=${size}`,
            '',
        ),
    )
    if (parsed === null) {
        throw new Error('Der Server hat eine ungültige Code-Liste gesendet.')
    }
    return parsed
}

export async function createAccessCodes(
    input: CreateAccessCodesInput,
): Promise<AccessCode[]> {
    return studioMutate(
        '/api/proxy/tenant/access-codes',
        jsonInit('POST', input),
        parseAccessCodeListEnvelope,
        'Der Server hat ungültige Zugangscodes gesendet.',
    )
}

export async function deactivateAccessCode(codeId: number): Promise<AccessCode> {
    return studioMutate(
        `/api/proxy/tenant/access-codes/${codeId}`,
        {method: 'DELETE'},
        parseAccessCodeEnvelope,
        'Der Server hat einen ungültigen Zugangscode gesendet.',
    )
}

/** One page of the admin subscriber feeds plus the tenant total (#1233). */
export async function listSubscriberFeeds(
    page = 0,
    size = 100,
): Promise<DirectoryListPage<SubscriberFeedAdminView>> {
    const parsed = parseSubscriberFeedAdminPage(
        await authenticatedRequest(
            `/api/proxy/tenant/subscriber-feeds?page=${page}&size=${size}`,
            '',
        ),
    )
    if (parsed === null) {
        throw new Error('Der Server hat eine ungültige Feed-Liste gesendet.')
    }
    return parsed
}

export async function setSubscriberFeedEnabled(
        feedId: number,
    enabled: boolean,
): Promise<SubscriberFeedAdminView> {
    return studioMutate(
        `/api/proxy/tenant/subscriber-feeds/${feedId}/enabled`,
        
        jsonInit('PUT', {enabled}),
        parseSubscriberFeedAdminEnvelope,
        invalidFeedMessage,
    )
}

/** One page of the admin article feeds plus the tenant total (#1233). */
export async function listArticleFeeds(
    page = 0,
    size = 100,
): Promise<DirectoryListPage<ArticleFeedAdminView>> {
    const parsed = parseArticleFeedAdminPage(
        await authenticatedRequest(
            `/api/proxy/tenant/article-feeds?page=${page}&size=${size}`,
            '',
        ),
    )
    if (parsed === null) {
        throw new Error('Der Server hat eine ungültige Feed-Liste gesendet.')
    }
    return parsed
}

export async function setArticleFeedEnabled(
        feedId: number,
    enabled: boolean,
): Promise<ArticleFeedAdminView> {
    return studioMutate(
        `/api/proxy/tenant/article-feeds/${feedId}/enabled`,
        
        jsonInit('PUT', {enabled}),
        parseArticleFeedAdminEnvelope,
        invalidFeedMessage,
    )
}
