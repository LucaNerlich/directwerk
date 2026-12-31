/**
 * Node 26 defines global localStorage/sessionStorage getters that stay undefined
 * unless --localstorage-file is passed. Vitest's jsdom environment only copies
 * window keys that are not already on globalThis, so point the globals at jsdom's
 * real Storage implementations before tests run.
 */
const jsdom = (
    globalThis as {
        jsdom?: {
            window: {
                localStorage: unknown
                sessionStorage: unknown
            }
        }
    }
).jsdom

if (jsdom !== undefined) {
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        writable: true,
        value: jsdom.window.localStorage,
    })
    Object.defineProperty(globalThis, 'sessionStorage', {
        configurable: true,
        writable: true,
        value: jsdom.window.sessionStorage,
    })
}
