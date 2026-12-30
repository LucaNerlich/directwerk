import {cleanup, render} from '@testing-library/react'
import {afterEach, describe, expect, it} from 'vitest'

import {FormSkeleton, StatCardsSkeleton, TableSkeleton} from '@/components/AdminLoading'

afterEach(cleanup)

describe('AdminLoading', () => {
    it('keeps loading placeholders decorative and based on Card surfaces', () => {
        const {container} = render(
            <>
                <StatCardsSkeleton />
                <TableSkeleton rows={2} />
                <FormSkeleton />
            </>,
        )

        const cards = [...container.querySelectorAll('[data-slot="card"]')]
        expect(cards).toHaveLength(6)
        expect(cards.every((card) => card.closest('[aria-hidden="true"]') !== null)).toBe(true)
    })
})
