import {describe, expect, it, vi} from 'vitest'

vi.mock('server-only', () => ({}))

import {
    signTenantHostBinding,
    verifyTenantHostBinding,
} from './tenantHostBinding'

describe('tenant host binding signature', () => {
    it('round-trips a dotted tenant host', () => {
        const signed = signTenantHostBinding('tenant.example')

        expect(signed).not.toBe('tenant.example')
        expect(verifyTenantHostBinding(signed)).toBe('tenant.example')
    })

    it('rejects plain, tampered, and missing values', () => {
        const signed = signTenantHostBinding('tenant.example')
        const tampered = signed.replace(/^tenant\.example/, 'other.example')

        expect(verifyTenantHostBinding(null)).toBeNull()
        expect(verifyTenantHostBinding('other.example')).toBeNull()
        expect(verifyTenantHostBinding(tampered)).toBeNull()
    })
})
