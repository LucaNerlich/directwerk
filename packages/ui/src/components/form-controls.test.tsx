import {render, screen} from '@testing-library/react'
import {describe, expect, it} from 'vitest'

import {Alert, AlertDescription, AlertTitle} from './alert'
import {Input} from './input'
import {Progress} from './progress'
import {Textarea} from './textarea'

describe('shared form controls', () => {
    it('keeps numeric min/max/step constraints on number inputs', () => {
        render(<Input aria-label="Limit" max={10} min={1} step={2} type="number" />)
        const input = screen.getByRole('spinbutton', {name: 'Limit'})
        expect(input).toHaveAttribute('type', 'number')
        expect(input).toHaveAttribute('min', '1')
        expect(input).toHaveAttribute('max', '10')
        expect(input).toHaveAttribute('step', '2')
    })

    it('renders the requested textarea rows', () => {
        render(<Textarea aria-label="Body" rows={4} />)
        expect(screen.getByRole('textbox', {name: 'Body'})).toHaveAttribute('rows', '4')
    })

    it('forwards aria-valuetext on progress bars', () => {
        render(<Progress aria-valuetext="Unknown" value={0} />)
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Unknown')
    })

    it('forwards alert description classes and roles', () => {
        render(
            <Alert role="status">
                <AlertTitle>Titel</AlertTitle>
                <AlertDescription className="alert-body" role="alert">
                    Fehler
                </AlertDescription>
            </Alert>,
        )
        expect(screen.getByRole('status')).toBeInTheDocument()
        expect(screen.getByRole('alert')).toHaveClass('alert-body')
        expect(screen.getByText('Titel')).toBeInTheDocument()
    })
})
