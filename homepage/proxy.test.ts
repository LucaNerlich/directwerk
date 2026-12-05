import {NextRequest} from 'next/server'
import {describe, expect, it} from 'vitest'

import {proxy} from './proxy'

function request(path: string, headers?: HeadersInit): NextRequest {
    return new NextRequest(`http://home.local${path}`, {headers})
}

describe('homepage locale proxy', () => {
    it('marks the locale redirect as uncacheable and language-dependent', () => {
        const response = proxy(request('/', {'accept-language': 'en-US,en;q=0.9'}))

        expect(response.headers.get('location')).toBe('http://home.local/en')
        expect(response.headers.get('vary')).toBe('Accept-Language, Cookie')
        expect(response.headers.get('cache-control')).toBe('private, no-store')
    })

    it('passes an already localized path through without redirect headers', () => {
        const response = proxy(request('/de/developers'))

        expect(response.headers.get('location')).toBeNull()
        expect(response.headers.get('cache-control')).toBeNull()
    })
})
