/**
 * Per-request CSP for apps that keep access tokens in sessionStorage. Callers
 * must set this on both the incoming request and outgoing response so Next.js
 * can apply the nonce to its generated scripts.
 */
export function createDirectwerkContentSecurityPolicy(
    nonce: string,
    isDevelopment: boolean,
): string {
    return [
        "default-src 'self'",
        `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDevelopment ? " 'unsafe-eval'" : ''}`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https:",
        "font-src 'self' data: https://use.typekit.net",
        `connect-src 'self' https:${isDevelopment ? ' http: ws: wss:' : ''}`,
        "media-src 'self' blob: https:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
        ...(isDevelopment ? [] : ['upgrade-insecure-requests']),
    ].join('; ')
}

/**
 * Baseline response headers applied to every page/API route. These are
 * deliberately CSP-free: apps that need CSP add it at their own response
 * boundary, using a per-request proxy nonce or app-specific headers.
 *
 * Exported so every app — including `homepage`, which keeps its own static
 * CSP — can spread the same set instead of re-declaring it (#533).
 */
export function directwerkSecurityHeaders(): {key: string; value: string}[] {
    return [
        {key: 'X-Content-Type-Options', value: 'nosniff'},
        {key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin'},
        {key: 'X-Frame-Options', value: 'DENY'},
        // Issue #331: the baseline claimed to be the shared security-header set but omitted
        // HSTS, so the two token-holding tenant apps shipped none. No-op over plain-HTTP dev.
        {key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains'},
        {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=()',
        },
    ]
}
