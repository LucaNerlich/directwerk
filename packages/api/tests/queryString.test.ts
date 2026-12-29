import {describe, expect, it} from 'vitest'

import {toQueryString} from '../src/client/queryString'

describe('toQueryString', () => {
    it('skips undefined, null, and false and keeps zero and empty strings', () => {
        expect(toQueryString({a: undefined, b: null, c: false, d: 0, e: '', f: true})).toBe('?d=0&e=&f=true')
    })

    it('returns an empty string when nothing remains', () => {
        expect(toQueryString({a: undefined, b: false})).toBe('')
    })
})
