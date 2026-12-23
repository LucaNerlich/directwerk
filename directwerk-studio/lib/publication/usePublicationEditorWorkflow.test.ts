import {act, renderHook, waitFor} from '@testing-library/react'
import {describe, expect, it, vi} from 'vitest'

import {usePublicationEditorWorkflow} from '@/lib/publication/usePublicationEditorWorkflow'

const mockReplace = vi.fn((href: string) => window.history.replaceState(null, '', href))

type Draft = {id: number; status: 'DRAFT'}

const draft: Draft = {id: 1, status: 'DRAFT'}

function deferred<T>() {
    let resolve!: (value: T) => void
    const promise = new Promise<T>((r) => {
        resolve = r
    })
    return {promise, resolve}
}

describe('usePublicationEditorWorkflow unload guard (#1056)', () => {
    it('registers the beforeunload guard while the draft is dirty', async () => {
        const addSpy = vi.spyOn(window, 'addEventListener')
        const removeSpy = vi.spyOn(window, 'removeEventListener')
        const {result, unmount} = renderHook(() =>
            usePublicationEditorWorkflow<Draft>({
                publicationId: 1,
                publication: draft,
                saveImpl: vi.fn().mockResolvedValue(draft),
                authRedirect: () => false,
            }),
        )

        act(() => {
            result.current.markDirty()
        })

        await waitFor(() =>
            expect(addSpy).toHaveBeenCalledWith('beforeunload', expect.any(Function)),
        )
        unmount()
        expect(removeSpy).toHaveBeenCalledWith('beforeunload', expect.any(Function))
        addSpy.mockRestore()
        removeSpy.mockRestore()
    })
})

describe('usePublicationEditorWorkflow autosave (#557)', () => {
    it('keeps the dirty flag when an edit lands during an in-flight save', async () => {
        // The editor used to clear isDirty unconditionally on success, so a keystroke typed while
        // the PUT was in flight was never sent AND the autosave effect could not re-arm — the
        // editor reported "Automatisch gespeichert" while the last edit was lost.
        const gate = deferred<Draft>()
        const saveImpl = vi.fn().mockReturnValue(gate.promise)

        const {result} = renderHook(() =>
            usePublicationEditorWorkflow<Draft>({
                publicationId: 1,
                publication: draft,
                saveImpl,
                authRedirect: () => false,
            }),
        )

        act(() => {
            result.current.markDirty()
        })
        expect(result.current.isDirty).toBe(true)

        let pending: Promise<Draft | null> | undefined
        act(() => {
            pending = result.current.save({autosave: true})
        })

        // the user keeps typing while the request is on the wire
        act(() => {
            result.current.markDirty()
        })

        await act(async () => {
            gate.resolve(draft)
            await pending
        })

        await waitFor(() => expect(result.current.isSaving).toBe(false))
        expect(result.current.isDirty).toBe(true)
        expect(result.current.saveHint).not.toBe('Automatisch gespeichert')
    })

    it('serializes a manual save behind an in-flight autosave', async () => {
        const autosaveGate = deferred<Draft>()
        const manualGate = deferred<Draft>()
        const saveImpl = vi
            .fn()
            .mockReturnValueOnce(autosaveGate.promise)
            .mockReturnValueOnce(manualGate.promise)

        const {result} = renderHook(() =>
            usePublicationEditorWorkflow<Draft>({
                publicationId: 1,
                publication: draft,
                saveImpl,
                authRedirect: () => false,
            }),
        )

        act(() => {
            result.current.markDirty()
        })

        let autosave: Promise<Draft | null> | undefined
        let manual: Promise<Draft | null> | undefined
        act(() => {
            autosave = result.current.save({autosave: true})
        })
        act(() => {
            manual = result.current.save()
        })

        expect(saveImpl).toHaveBeenCalledTimes(1)
        expect(result.current.isSaving).toBe(true)

        await act(async () => {
            autosaveGate.resolve(draft)
            await autosave
        })
        expect(saveImpl).toHaveBeenCalledTimes(2)

        await act(async () => {
            manualGate.resolve(draft)
            await manual
        })
        await waitFor(() => expect(result.current.isSaving).toBe(false))
    })

    it('keeps an edit typed while a manual save waits for the autosave', async () => {
        const autosaveGate = deferred<Draft>()
        const manualGate = deferred<Draft>()
        const saveImpl = vi
            .fn()
            .mockReturnValueOnce(autosaveGate.promise)
            .mockReturnValueOnce(manualGate.promise)

        const {result} = renderHook(() =>
            usePublicationEditorWorkflow<Draft>({
                publicationId: 1,
                publication: draft,
                saveImpl,
                authRedirect: () => false,
            }),
        )
        act(() => {
            result.current.markDirty()
        })

        let autosave: Promise<Draft | null> | undefined
        let manual: Promise<Draft | null> | undefined
        act(() => {
            autosave = result.current.save({autosave: true})
        })
        act(() => {
            manual = result.current.save()
        })
        act(() => {
            result.current.markDirty()
        })

        await act(async () => {
            autosaveGate.resolve(draft)
            await autosave
        })
        await act(async () => {
            manualGate.resolve(draft)
            await manual
        })

        expect(result.current.isDirty).toBe(true)
        expect(result.current.saveHint).not.toBe('Gespeichert')
    })

    it('drains every queued writer before starting the next one', async () => {
        const gates = [deferred<Draft>(), deferred<Draft>(), deferred<Draft>()]
        let active = 0
        let maxActive = 0
        let call = 0
        const saveImpl = vi.fn().mockImplementation(() => {
            active += 1
            maxActive = Math.max(maxActive, active)
            const gate = gates[call]
            call += 1
            return gate.promise.finally(() => {
                active -= 1
            })
        })

        const {result} = renderHook(() =>
            usePublicationEditorWorkflow<Draft>({
                publicationId: 1,
                publication: draft,
                saveImpl,
                authRedirect: () => false,
            }),
        )
        act(() => {
            result.current.markDirty()
        })

        let first: Promise<Draft | null> | undefined
        let second: Promise<Draft | null> | undefined
        let third: Promise<Draft | null> | undefined
        act(() => {
            first = result.current.save()
            second = result.current.save()
            third = result.current.save()
        })

        expect(saveImpl).toHaveBeenCalledTimes(1)
        await act(async () => {
            gates[0].resolve(draft)
            await first
        })
        expect(saveImpl).toHaveBeenCalledTimes(2)
        await act(async () => {
            gates[1].resolve(draft)
            await second
        })
        expect(saveImpl).toHaveBeenCalledTimes(3)
        await act(async () => {
            gates[2].resolve(draft)
            await third
        })

        expect(maxActive).toBe(1)
    })

    it('clears the dirty flag when nothing changed during the save', async () => {
        const saveImpl = vi.fn().mockResolvedValue(draft)

        const {result} = renderHook(() =>
            usePublicationEditorWorkflow<Draft>({
                publicationId: 1,
                publication: draft,
                saveImpl,
                authRedirect: () => false,
            }),
        )

        act(() => {
            result.current.markDirty()
        })
        await act(async () => {
            await result.current.save({autosave: true})
        })

        expect(result.current.isDirty).toBe(false)
        expect(result.current.saveHint).toBe('Automatisch gespeichert')
    })
})

describe('usePublicationEditorWorkflow history navigation guard (#1547)', () => {
    it('confirms before leaving a dirty new editor via history.back()', async () => {
        window.history.replaceState(null, '', '/previous')
        window.history.pushState({page: 'editor'}, '', '/write/articles/new')
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false)
        const {result, unmount} = renderHook(() =>
            usePublicationEditorWorkflow<Draft>({
                publicationId: undefined,
                publication: null,
                saveImpl: vi.fn().mockResolvedValue(null),
                authRedirect: () => false,
            }),
        )

        act(() => {
            result.current.markDirty()
        })
        await waitFor(() =>
            expect(window.history.state).toMatchObject({__directwerkDirtyGuard: true}),
        )

        window.history.back()
        await waitFor(() =>
            expect(confirmSpy).toHaveBeenCalledWith('Ungespeicherte Änderungen verwerfen?'),
        )
        expect(window.location.pathname).toBe('/write/articles/new')

        unmount()
        confirmSpy.mockRestore()
    })

    it('reuses an existing sentinel entry after a dirty reload', async () => {
        window.history.replaceState(null, '', '/previous')
        window.history.pushState({page: 'editor'}, '', '/write/articles/new')
        window.history.pushState(
            {__directwerkDirtyGuard: true},
            '',
            '/write/articles/new',
        )
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false)
        const {result, unmount} = renderHook(() =>
            usePublicationEditorWorkflow<Draft>({
                publicationId: undefined,
                publication: null,
                saveImpl: vi.fn().mockResolvedValue(null),
                authRedirect: () => false,
            }),
        )

        act(() => {
            result.current.markDirty()
        })
        await waitFor(() =>
            expect(window.history.state).toMatchObject({__directwerkDirtyGuard: true}),
        )

        window.history.back()
        await waitFor(() =>
            expect(confirmSpy).toHaveBeenCalledWith('Ungespeicherte Änderungen verwerfen?'),
        )
        expect(window.location.pathname).toBe('/write/articles/new')

        unmount()
        confirmSpy.mockRestore()
    })

    it('replaces the editor entry with the destination when confirming an in-app link', async () => {
        mockReplace.mockClear()
        window.history.replaceState(null, '', '/previous')
        window.history.pushState({page: 'editor'}, '', '/write/articles/new')
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
        const link = document.createElement('a')
        link.href = '/list'
        link.textContent = 'Liste'
        document.body.appendChild(link)
        const {result, unmount} = renderHook(() =>
            usePublicationEditorWorkflow<Draft>({
                publicationId: undefined,
                publication: null,
                saveImpl: vi.fn().mockResolvedValue(null),
                authRedirect: () => false,
                replaceLocation: mockReplace,
            }),
        )

        act(() => {
            result.current.markDirty()
        })
        await waitFor(() =>
            expect(window.history.state).toMatchObject({__directwerkDirtyGuard: true}),
        )

        const click = new MouseEvent('click', {bubbles: true, cancelable: true, button: 0})
        act(() => {
            link.dispatchEvent(click)
        })
        expect(click.defaultPrevented).toBe(true)
        await waitFor(() => expect(window.location.pathname).toBe('/list'))
        expect(mockReplace).toHaveBeenCalledWith('/list')

        unmount()
        window.history.back()
        await waitFor(() => expect(window.location.pathname).toBe('/previous'))

        link.remove()
        confirmSpy.mockRestore()
    })

    it('replaces the new-item entry after a create redirect clears the guard', async () => {
        mockReplace.mockClear()
        window.history.replaceState(null, '', '/previous')
        window.history.pushState({page: 'editor'}, '', '/write/articles/new')
        const created: Draft = {id: 2, status: 'DRAFT'}
        const saveImpl = vi.fn().mockImplementation(async (options?: {
            navigate?: (href: string) => void
        }) => {
            options?.navigate?.('/write/articles/2')
            return created
        })
        const {result, unmount} = renderHook(() =>
            usePublicationEditorWorkflow<Draft>({
                publicationId: undefined,
                publication: null,
                saveImpl,
                authRedirect: () => false,
                replaceLocation: mockReplace,
            }),
        )

        act(() => {
            result.current.markDirty()
        })
        await waitFor(() =>
            expect(window.history.state).toMatchObject({__directwerkDirtyGuard: true}),
        )

        await act(async () => {
            await result.current.save()
        })
        await waitFor(() => expect(window.location.pathname).toBe('/write/articles/2'))
        expect(mockReplace).toHaveBeenCalledWith('/write/articles/2')

        unmount()
        window.history.back()
        await waitFor(() => expect(window.location.pathname).toBe('/previous'))
    })

    it('does not prompt beforeunload after the user confirmed leaving', async () => {
        mockReplace.mockClear()
        window.history.replaceState(null, '', '/previous')
        window.history.pushState({page: 'editor'}, '', '/write/articles/new')
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
        const link = document.createElement('a')
        link.href = '/list'
        link.textContent = 'Liste'
        document.body.appendChild(link)
        const {result, unmount} = renderHook(() =>
            usePublicationEditorWorkflow<Draft>({
                publicationId: undefined,
                publication: null,
                saveImpl: vi.fn().mockResolvedValue(null),
                authRedirect: () => false,
                replaceLocation: mockReplace,
            }),
        )

        act(() => {
            result.current.markDirty()
        })
        await waitFor(() =>
            expect(window.history.state).toMatchObject({__directwerkDirtyGuard: true}),
        )
        act(() => {
            link.dispatchEvent(
                new MouseEvent('click', {bubbles: true, cancelable: true, button: 0}),
            )
        })
        await waitFor(() => expect(window.location.pathname).toBe('/list'))

        const beforeUnload = new Event('beforeunload', {cancelable: true})
        window.dispatchEvent(beforeUnload)
        expect(beforeUnload.defaultPrevented).toBe(false)

        link.remove()
        unmount()
        confirmSpy.mockRestore()
    })

    it('leaves once the user confirms the history prompt', async () => {
        window.history.replaceState(null, '', '/previous')
        window.history.pushState({page: 'editor'}, '', '/podcast/episodes/new')
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
        const {result, unmount} = renderHook(() =>
            usePublicationEditorWorkflow<Draft>({
                publicationId: undefined,
                publication: null,
                saveImpl: vi.fn().mockResolvedValue(null),
                authRedirect: () => false,
            }),
        )

        act(() => {
            result.current.markDirty()
        })
        await waitFor(() =>
            expect(window.history.state).toMatchObject({__directwerkDirtyGuard: true}),
        )

        window.history.back()
        await waitFor(() => expect(window.location.pathname).toBe('/previous'))
        expect(confirmSpy).toHaveBeenCalledWith('Ungespeicherte Änderungen verwerfen?')

        unmount()
        confirmSpy.mockRestore()
    })
})
