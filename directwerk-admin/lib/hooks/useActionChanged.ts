'use client'

import {useEffect, useRef} from 'react'

/**
 * Runs `onChange` once per completed server-action state update (never on
 * mount). Server actions return a fresh state object, so reference equality
 * detects completion.
 */
export function useActionChanged<T>(
    state: T,
    onChange: (state: T) => void,
): void {
    const handledState = useRef(state)

    useEffect(() => {
        if (state === handledState.current) {
            return
        }
        handledState.current = state
        onChange(state)
    }, [state, onChange])
}
