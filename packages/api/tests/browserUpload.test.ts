import {afterEach, describe, expect, it, vi} from 'vitest'

import {uploadMediaFileBrowser, type BrowserMediaUploadConfig} from '../src/media/browserUpload'
import type {MediaAsset} from '../src/types'

class FakeXhr {
    status = 500
    responseText = ''
    onload: (() => void) | null = null
    upload = {onprogress: null as null | ((event: ProgressEvent) => void)}
    open = vi.fn()
    setRequestHeader = vi.fn()
    send = vi.fn(() => {
        queueMicrotask(() => this.onload?.())
    })
    getResponseHeader = (name: string) => (name.toLowerCase() === 'content-type' ? 'application/json' : null)
}

function config(overrides: Partial<BrowserMediaUploadConfig> = {}): BrowserMediaUploadConfig {
    return {
        tenantHost: 'acme.test',
        file: new File(['x'], 'cover.png', {type: 'image/png'}),
        getAccessToken: async () => 'token',
        onAuthRequired: vi.fn(),
        confirmUpload: vi.fn(),
        ...overrides,
    }
}

function stubXhr(responseText: string, status = 500): FakeXhr {
    const xhr = new FakeXhr()
    xhr.status = status
    xhr.responseText = responseText
    vi.stubGlobal('XMLHttpRequest', class {
        constructor() {
            return xhr
        }
    })
    return xhr
}

const asset = {id: 7} as MediaAsset

afterEach(() => {
    vi.unstubAllGlobals()
})

describe('uploadMediaFileBrowser', () => {
    it('retries the confirm from a non-401 retry body without a second XHR', async () => {
        const xhr = stubXhr(JSON.stringify({error: 'boom', assetId: 7, retryConfirm: true}))
        const confirmUpload = vi.fn().mockResolvedValue(asset)

        await expect(uploadMediaFileBrowser(config({confirmUpload}))).resolves.toBe(asset)

        expect(confirmUpload).toHaveBeenCalledWith(7)
        expect(xhr.send).toHaveBeenCalledTimes(1)
    })

    it.each([
        ['preserves the session when the token refresh fails transiently', 'AUTH_TRANSIENT', 'Der Server ist derzeit nicht erreichbar.', 0],
        ['preserves the session on unexpected token errors', 'storage unavailable', 'Der Server ist derzeit nicht erreichbar.', 0],
        ['clears the session on a definitive auth failure', 'AUTH_REQUIRED', 'AUTH_REQUIRED', 1],
    ])('%s', async (_name, tokenError, message, authRequiredCalls) => {
        const onAuthRequired = vi.fn()
        await expect(
            uploadMediaFileBrowser(
                config({
                    getAccessToken: async () => {
                        throw new Error(tokenError)
                    },
                    onAuthRequired,
                }),
            ),
        ).rejects.toThrow(message)

        expect(onAuthRequired).toHaveBeenCalledTimes(authRequiredCalls)
    })

    it('rejects instead of hanging when a 2xx body fails media validation', async () => {
        stubXhr('{}', 200)

        await expect(uploadMediaFileBrowser(config())).rejects.toThrow(
            'Der Server hat ein ungültiges Medium gesendet.',
        )
    })
})
