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

const asset = {id: 7} as MediaAsset

afterEach(() => {
    vi.unstubAllGlobals()
})

describe('uploadMediaFileBrowser', () => {
    it('retries the confirm from a non-401 retry body without a second XHR', async () => {
        const xhr = new FakeXhr()
        xhr.responseText = JSON.stringify({error: 'boom', assetId: 7, retryConfirm: true})
        vi.stubGlobal('XMLHttpRequest', class {
            constructor() {
                return xhr
            }
        })
        const confirmUpload = vi.fn().mockResolvedValue(asset)

        await expect(uploadMediaFileBrowser(config({confirmUpload}))).resolves.toBe(asset)

        expect(confirmUpload).toHaveBeenCalledWith(7)
        expect(xhr.send).toHaveBeenCalledTimes(1)
    })

    it('preserves the session when the token refresh fails transiently', async () => {
        const onAuthRequired = vi.fn()
        await expect(
            uploadMediaFileBrowser(
                config({
                    getAccessToken: async () => {
                        throw new Error('AUTH_TRANSIENT')
                    },
                    onAuthRequired,
                }),
            ),
        ).rejects.toThrow('Der Server ist derzeit nicht erreichbar.')

        expect(onAuthRequired).not.toHaveBeenCalled()
    })

    it('preserves the session on unexpected token errors', async () => {
        const onAuthRequired = vi.fn()
        await expect(
            uploadMediaFileBrowser(
                config({
                    getAccessToken: async () => {
                        throw new Error('storage unavailable')
                    },
                    onAuthRequired,
                }),
            ),
        ).rejects.toThrow('Der Server ist derzeit nicht erreichbar.')

        expect(onAuthRequired).not.toHaveBeenCalled()
    })

    it('clears the session on a definitive auth failure', async () => {
        const onAuthRequired = vi.fn()
        await expect(
            uploadMediaFileBrowser(
                config({
                    getAccessToken: async () => {
                        throw new Error('AUTH_REQUIRED')
                    },
                    onAuthRequired,
                }),
            ),
        ).rejects.toThrow('AUTH_REQUIRED')

        expect(onAuthRequired).toHaveBeenCalledOnce()
    })

    it('rejects instead of hanging when a 2xx body fails media validation', async () => {
        const xhr = new FakeXhr()
        xhr.status = 200
        xhr.responseText = '{}'
        vi.stubGlobal('XMLHttpRequest', class {
            constructor() {
                return xhr
            }
        })

        await expect(uploadMediaFileBrowser(config())).rejects.toThrow(
            'Der Server hat ein ungültiges Medium gesendet.',
        )
    })
})
