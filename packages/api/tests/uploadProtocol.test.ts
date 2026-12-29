import {describe, expect, it} from 'vitest'

import {
    buildUploadUrlBody,
    inferAssetType,
    parseBrowserUploadHeaders,
} from '../src/media/uploadProtocol'

function headers(entries: Record<string, string>): Headers {
    return new Headers(entries)
}

describe('inferAssetType', () => {
    it('maps mime families', () => {
        expect(inferAssetType('image/png')).toBe('IMAGE')
        expect(inferAssetType('audio/mpeg')).toBe('AUDIO')
        expect(inferAssetType('video/mp4')).toBe('VIDEO')
        expect(inferAssetType('application/pdf')).toBe('DOCUMENT')
    })
})

describe('parseBrowserUploadHeaders', () => {
    it('parses a valid private document upload', () => {
        const result = parseBrowserUploadHeaders(
            headers({
                'x-filename': encodeURIComponent('notes.pdf'),
                'content-length': '1024',
                'content-type': 'application/pdf; charset=binary',
                'x-visibility': 'PRIVATE',
            }),
        )

        expect(result.ok).toBe(true)
        if (!result.ok) {
            return
        }
        expect(result.value).toMatchObject({
            filename: 'notes.pdf',
            sizeBytes: 1024,
            mimeType: 'application/pdf',
            assetType: 'DOCUMENT',
            visibility: 'PRIVATE',
        })
    })

    it('infers the asset type and scope for public uploads', () => {
        const result = parseBrowserUploadHeaders(
            headers({
                'x-filename': encodeURIComponent('cover.png'),
                'content-length': '2048',
                'content-type': 'image/png',
                'x-visibility': 'PUBLIC',
            }),
        )

        expect(result.ok).toBe(true)
        if (!result.ok) {
            return
        }
        expect(result.value.assetType).toBe('IMAGE')
        expect(buildUploadUrlBody(result.value)).toMatchObject({
            intendedVisibility: 'PUBLIC',
            scope: 'TENANT_PUBLIC',
        })
    })

    const base = {'x-filename': encodeURIComponent('a.txt')}
    it.each<[string, Record<string, string>, {status: number; error?: string}]>([
        ['missing filename', {'content-length': '1'}, {status: 400}],
        ['missing Content-Length', {...base, 'content-type': 'text/plain'}, {status: 411}],
        ['unknown visibility', {...base, 'content-length': '1', 'x-visibility': 'SECRET'},
            {status: 400, error: 'Choose a valid visibility.'}],
        ['invalid episode id', {...base, 'content-length': '1', 'x-episode-id': '0'},
            {status: 400, error: 'Invalid episodeId.'}],
        ['zero Content-Length', {...base, 'content-length': '00'},
            {status: 400, error: 'File must not be empty.'}],
        ['long zero Content-Length', {...base, 'content-length': '0'.repeat(20)},
            {status: 400, error: 'File must not be empty.'}],
        ['malformed Content-Length', {...base, 'content-length': '1e3'},
            {status: 411, error: 'A valid Content-Length is required.'}],
        ['unsupported Content-Length', {...base, 'content-length': '9007199254740992'},
            {status: 400, error: 'File size exceeds the supported limit.'}],
    ])('rejects %s with a structured status', (_name, entries, expected) => {
        expect(parseBrowserUploadHeaders(headers(entries))).toMatchObject({ok: false, ...expected})
    })

    it('carries valid optional ids through to the upload-url body', () => {
        const result = parseBrowserUploadHeaders(
            headers({
                'x-filename': encodeURIComponent('ep.mp3'),
                'content-length': '4096',
                'content-type': 'audio/mpeg',
                'x-asset-type': 'AUDIO',
                'x-episode-id': '7',
                'x-folder-id': '3',
            }),
        )

        expect(result.ok).toBe(true)
        if (!result.ok) {
            return
        }
        expect(result.value).toMatchObject({episodeId: 7, folderId: 3})
        expect(buildUploadUrlBody(result.value)).toMatchObject({
            scope: 'CONTENT',
            episodeId: 7,
            folderId: 3,
        })
    })
})
