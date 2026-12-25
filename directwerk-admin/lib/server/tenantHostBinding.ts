import 'server-only'

import {createHmac, timingSafeEqual} from 'node:crypto'

const SIGNATURE_SEPARATOR = '.'

function signingSecret(): string | null {
    return process.env.TENANT_OAUTH_CLIENT_SECRET || null
}

function signatureFor(tenantHost: string, secret: string): string {
    return createHmac('sha256', secret).update(tenantHost).digest('base64url')
}

/** Binds a tenant host to a server-verifiable cookie value. */
export function signTenantHostBinding(tenantHost: string): string {
    const secret = signingSecret()
    if (secret === null) {
        throw new Error('Tenant OAuth client secret is not configured.')
    }
    return `${tenantHost}${SIGNATURE_SEPARATOR}${signatureFor(tenantHost, secret)}`
}

/** Returns the bound host only when the signature is valid; null otherwise. */
export function verifyTenantHostBinding(value: string | null): string | null {
    if (value === null) {
        return null
    }
    const secret = signingSecret()
    if (secret === null) {
        return null
    }
    const separator = value.lastIndexOf(SIGNATURE_SEPARATOR)
    if (separator <= 0) {
        return null
    }
    const tenantHost = value.slice(0, separator)
    const provided = Buffer.from(value.slice(separator + 1), 'utf8')
    const expected = Buffer.from(signatureFor(tenantHost, secret), 'utf8')
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
        return null
    }
    return tenantHost
}
