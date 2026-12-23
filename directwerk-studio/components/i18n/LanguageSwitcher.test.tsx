import {fireEvent, screen} from '@testing-library/react'
import {afterEach, describe, expect, it, vi} from 'vitest'

import LanguageSwitcher from '@/components/i18n/LanguageSwitcher'
import {renderWithLocale} from '@/lib/i18n/testUtils'

const {replace} = vi.hoisted(() => ({replace: vi.fn()}))
vi.mock('next/navigation', () => ({
    useRouter: () => ({replace}),
    usePathname: () => window.location.pathname,
}))

describe('LanguageSwitcher', () => {
    afterEach(() => {
        replace.mockClear()
        window.history.replaceState({}, '', '/')
    })

    it.each([
        ['/de/accept-invite?token=abc', '/en/accept-invite?token=abc'],
        ['/de/login?reason=role#top', '/en/login?reason=role#top'],
    ])('keeps query and hash when switching language from %s', (current, expected) => {
        window.history.replaceState({}, '', current)
        renderWithLocale(<LanguageSwitcher />)

        fireEvent.click(screen.getByRole('button', {name: 'English'}))

        expect(replace).toHaveBeenCalledWith(expected)
    })
})
