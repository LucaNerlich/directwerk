import {cleanup, fireEvent, render, screen} from '@testing-library/react'
import {afterEach, describe, expect, it, vi} from 'vitest'

import {LocaleProvider} from '@/components/i18n/LocaleProvider'
import en from '@/dictionaries/en.json'

const {resetAltcha} = vi.hoisted(() => ({resetAltcha: vi.fn()}))

vi.mock('@/components/marketing/AltchaWidget', async () => {
    const {useEffect} = await import('react')
    return {
        default: ({
            onVerifiedChange,
            widgetRef,
        }: {
            onVerifiedChange?: (verified: boolean) => void
            widgetRef?: (element: unknown) => void
        }) => {
            useEffect(() => {
                widgetRef?.({reset: resetAltcha})
            }, [widgetRef])
            return (
                <div>
                    <input name="altcha" readOnly value="test-payload" />
                    <button onClick={() => onVerifiedChange?.(true)} type="button">
                        Verify captcha
                    </button>
                </div>
            )
        },
    }
})

import ContactFormSection from './ContactFormSection'

afterEach(() => {
    cleanup()
    resetAltcha.mockClear()
    vi.unstubAllGlobals()
})

function renderForm(): void {
    render(
        <LocaleProvider dictionary={en} lang="en">
            <ContactFormSection />
        </LocaleProvider>,
    )
}

describe('ContactFormSection', () => {
    it('resets the widget and disables submit when the server rejects a consumed challenge', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue({
                ok: false,
                json: async () => ({errors: [{code: 'CAPTCHA_INVALID'}]}),
            }),
        )
        renderForm()

        fireEvent.click(screen.getByRole('button', {name: 'Verify captcha'}))
        const submit = screen.getByRole('button', {name: 'Send message'})
        expect(submit).toBeEnabled()

        fireEvent.submit(submit.closest('form')!)

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'The security check expired. Please try again.',
        )
        expect(resetAltcha).toHaveBeenCalledTimes(1)
        expect(submit).toBeDisabled()

        fireEvent.click(screen.getByRole('button', {name: 'Verify captcha'}))
        expect(submit).toBeEnabled()
    })
})
