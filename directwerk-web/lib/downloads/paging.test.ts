import {describe, expect, it} from 'vitest'

import {nextDownloadOffset} from './paging'

describe('nextDownloadOffset', () => {
    it('advances by the requested page size, not the resolved row count', () => {
        // A gate-shrunk page returns 49 rows for a 50-row window; the cursor must still
        // move by 50, otherwise the next request re-serves a candidate (#1368 review).
        expect(nextDownloadOffset(0, 50)).toBe(50)
        expect(nextDownloadOffset(50, 50)).toBe(100)
    })
})
