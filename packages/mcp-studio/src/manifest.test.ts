import assert from 'node:assert/strict'
import {mkdir, mkdtemp, rm, symlink, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {test} from 'node:test'

import {DirectwerkClient} from './client.js'
import {createMcpServer} from './server.js'

function stubClient(): DirectwerkClient {
    return new DirectwerkClient({
        baseUrl: 'http://127.0.0.1:9',
        apiKey: 'dwk_test',
        tenantHost: 'example.test',
    })
}

function json(data: unknown): Response {
    return new Response(JSON.stringify(data), {
        status: 200,
        headers: {'content-type': 'application/json'},
    })
}

function manifestTools(media: unknown[] = []) {
    const server = createMcpServer(stubClient(), {filesystemTools: true})
    const tools = (server as unknown as {_registeredTools: Record<string, any>})._registeredTools
    return {tools, media}
}

async function withManifest<T>(
    manifest: unknown,
    run: (path: string) => Promise<T>,
    dir?: string,
): Promise<T> {
    const targetDir = dir ?? await mkdtemp(join(tmpdir(), 'dw-manifest-'))
    const manifestPath = join(targetDir, 'manifest.json')
    await writeFile(manifestPath, JSON.stringify(manifest))
    try {
        return await run(manifestPath)
    } finally {
        if (!dir) {
            await rm(targetDir, {recursive: true, force: true})
        }
    }
}

test('import_podcast_manifest uploads audio as PRIVATE and the cover as PUBLIC', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dw-files-'))
    const audioPath = join(dir, 'ep.mp3')
    const coverPath = join(dir, 'cover.jpg')
    await writeFile(audioPath, Buffer.from('audio'))
    await writeFile(coverPath, Buffer.from('image'))
    const uploads: Array<Record<string, unknown>> = []
    const originalFetch = globalThis.fetch
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        const url = new URL(String(input))
        if (url.hostname === 's3.test') {
            return new Response('', {status: 200})
        }
        if (url.pathname.endsWith('/media/upload-url')) {
            uploads.push(JSON.parse(String(init?.body)))
            return json({data: {assetId: uploads.length, uploadUrl: 'https://s3.test/put', headers: {}}})
        }
        if (url.pathname === '/api/v1/series') {
            return json({data: [{id: 1, slug: 'show'}]})
        }
        if (url.pathname === '/api/v1/episodes') {
            return json({data: []})
        }
        if (url.pathname.startsWith('/api/v1/episodes/9')) {
            return json({data: {id: 9, slug: 'ep-1', status: 'DRAFT', formats: [{id: 1}]}})
        }
        if (url.pathname.startsWith('/api/v1/episodes')) {
            return json({data: {id: 9, slug: 'ep-1'}})
        }
        if (url.pathname.startsWith('/api/v1/media')) {
            return json({data: []})
        }
        return json({data: {}})
    }) as typeof fetch

    try {
        await withManifest({
            sourceDir: '.',
            series: {slug: 'show'},
            items: [{
                n: 1,
                slug: 'ep-1',
                title: 'Episode 1',
                mp3: {path: 'ep.mp3', filename: 'ep.mp3', mimeType: 'audio/mpeg', sizeBytes: 5},
                cover: {path: 'cover.jpg', filename: 'cover.jpg', mimeType: 'image/jpeg', sizeBytes: 5},
            }],
        }, async (manifestPath) => {
            const {tools} = manifestTools()
            const result = await tools.import_podcast_manifest.handler({manifestPath}, {})
            const summary = JSON.parse(result.content[0].text)

            assert.equal(summary.summary.failed, 0)
            assert.deepEqual(
                uploads.map((upload) => [upload.assetType, upload.intendedVisibility]),
                [['AUDIO', 'PRIVATE'], ['IMAGE', 'PUBLIC']],
            )
        }, dir)
    } finally {
        globalThis.fetch = originalFetch
        await rm(dir, {recursive: true, force: true})
    }
})

test('import_podcast_manifest refuses files outside the manifest/source directory before uploading', async () => {
    const secretDir = await mkdtemp(join(tmpdir(), 'dw-secret-'))
    const secretPath = join(secretDir, 'id_rsa')
    await writeFile(secretPath, Buffer.from('secret!'))
    const calls: string[] = []
    const originalFetch = globalThis.fetch
    globalThis.fetch = (async (input: string | URL | Request) => {
        const url = new URL(String(input))
        calls.push(url.pathname)
        if (url.pathname === '/api/v1/series') {
            return json({data: [{id: 1, slug: 'show'}]})
        }
        if (url.pathname === '/api/v1/episodes') {
            return json({data: []})
        }
        if (url.pathname === '/api/v1/media') {
            return json({data: []})
        }
        return json({data: {}})
    }) as typeof fetch

    try {
        await withManifest({
            series: {slug: 'show'},
            items: [{
                n: 1,
                slug: 'ep-1',
                title: 'Episode 1',
                mp3: {path: secretPath, filename: 'ep.mp3', mimeType: 'audio/mpeg', sizeBytes: 999},
            }],
        }, async (manifestPath) => {
            const {tools} = manifestTools()
            const result = await tools.import_podcast_manifest.handler({manifestPath}, {})
            const summary = JSON.parse(result.content[0].text)

            assert.equal(summary.summary.failed, 1)
            assert.match(summary.results[0].error, /outside the manifest directory/)
            assert.doesNotMatch(summary.results[0].error, /size \d+/)
            assert.equal(calls.some((p) => p.endsWith('/upload-url')), false)
        })
    } finally {
        globalThis.fetch = originalFetch
        await rm(secretDir, {recursive: true, force: true})
    }
})

test('import_podcast_manifest refuses a manifest sourceDir that escapes the manifest directory', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dw-source-'))
    const manifestDir = join(root, 'manifest')
    const secretDir = join(root, 'secret')
    await mkdir(manifestDir)
    await mkdir(secretDir)
    await writeFile(join(secretDir, 'id_rsa'), Buffer.from('secret!'))
    const calls: string[] = []
    const originalFetch = globalThis.fetch
    globalThis.fetch = (async (input: string | URL | Request) => {
        const url = new URL(String(input))
        calls.push(url.pathname)
        if (url.pathname === '/api/v1/series') {
            return json({data: [{id: 1, slug: 'show'}]})
        }
        if (url.pathname === '/api/v1/episodes') {
            return json({data: []})
        }
        if (url.pathname === '/api/v1/media') {
            return json({data: []})
        }
        return json({data: {}})
    }) as typeof fetch

    try {
        for (const [name, sourceDir] of [['abs.json', secretDir], ['rel.json', '../secret']] as const) {
            const manifestPath = join(manifestDir, name)
            await writeFile(manifestPath, JSON.stringify({
                sourceDir,
                series: {slug: 'show'},
                items: [{
                    n: 1,
                    slug: 'ep-1',
                    title: 'Episode 1',
                    mp3: {path: 'id_rsa', filename: 'ep.mp3', mimeType: 'audio/mpeg', sizeBytes: 7},
                }],
            }))
            const {tools} = manifestTools()
            const result = await tools.import_podcast_manifest.handler({manifestPath}, {})
            assert.equal(result.isError, true)
            assert.match(result.content[0].text, /sourceDir not found or outside the manifest directory/)
            assert.doesNotMatch(result.content[0].text, /size \d+/)
        }
        assert.equal(calls.some((p) => p.endsWith('/upload-url')), false)
    } finally {
        globalThis.fetch = originalFetch
        await rm(root, {recursive: true, force: true})
    }
})

test('import_podcast_manifest refuses relative and symlink escapes before uploading', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dw-escape-'))
    const manifestDir = join(root, 'manifest')
    const secretDir = join(root, 'secret')
    await mkdir(manifestDir)
    await mkdir(secretDir)
    const secretPath = join(secretDir, 'id_rsa')
    await writeFile(secretPath, Buffer.from('secret!'))
    await symlink(secretPath, join(manifestDir, 'link.mp3'))
    const calls: string[] = []
    const originalFetch = globalThis.fetch
    globalThis.fetch = (async (input: string | URL | Request) => {
        const url = new URL(String(input))
        calls.push(url.pathname)
        if (url.pathname === '/api/v1/series') {
            return json({data: [{id: 1, slug: 'show'}]})
        }
        if (url.pathname === '/api/v1/episodes') {
            return json({data: []})
        }
        if (url.pathname === '/api/v1/media') {
            return json({data: []})
        }
        return json({data: {}})
    }) as typeof fetch

    try {
        const manifestPath = join(manifestDir, 'manifest.json')
        await writeFile(manifestPath, JSON.stringify({
            series: {slug: 'show'},
            items: [
                {
                    n: 1,
                    slug: 'ep-1',
                    title: 'Relative escape',
                    mp3: {path: '../secret/id_rsa', filename: 'ep.mp3', mimeType: 'audio/mpeg', sizeBytes: 7},
                },
                {
                    n: 2,
                    slug: 'ep-2',
                    title: 'Symlink escape',
                    mp3: {path: 'link.mp3', filename: 'ep2.mp3', mimeType: 'audio/mpeg', sizeBytes: 7},
                },
            ],
        }))
        const {tools} = manifestTools()
        const result = await tools.import_podcast_manifest.handler({manifestPath}, {})
        const summary = JSON.parse(result.content[0].text)

        assert.equal(summary.summary.failed, 2)
        for (const item of summary.results) {
            assert.match(item.error, /: file not found or outside the manifest directory$/)
        }
        assert.equal(calls.some((p) => p.endsWith('/upload-url')), false)
    } finally {
        globalThis.fetch = originalFetch
        await rm(root, {recursive: true, force: true})
    }
})

test('import_podcast_manifest reports the same error for missing and existing outside files', async () => {
    const secretDir = await mkdtemp(join(tmpdir(), 'dw-secret-'))
    const secretPath = join(secretDir, 'id_rsa')
    await writeFile(secretPath, Buffer.from('secret!'))
    const calls: string[] = []
    const originalFetch = globalThis.fetch
    globalThis.fetch = (async (input: string | URL | Request) => {
        const url = new URL(String(input))
        calls.push(url.pathname)
        if (url.pathname === '/api/v1/series') {
            return json({data: [{id: 1, slug: 'show'}]})
        }
        if (url.pathname === '/api/v1/episodes') {
            return json({data: []})
        }
        if (url.pathname === '/api/v1/media') {
            return json({data: []})
        }
        return json({data: {}})
    }) as typeof fetch

    try {
        await withManifest({
            series: {slug: 'show'},
            items: [
                {
                    n: 1,
                    slug: 'ep-1',
                    title: 'Existing secret',
                    mp3: {path: secretPath, filename: 'ep.mp3', mimeType: 'audio/mpeg', sizeBytes: 7},
                },
                {
                    n: 2,
                    slug: 'ep-2',
                    title: 'Missing secret',
                    mp3: {path: join(secretDir, 'id_rsa-nope'), filename: 'ep2.mp3', mimeType: 'audio/mpeg', sizeBytes: 7},
                },
            ],
        }, async (manifestPath) => {
            const {tools} = manifestTools()
            const result = await tools.import_podcast_manifest.handler({manifestPath}, {})
            const summary = JSON.parse(result.content[0].text)

            assert.equal(summary.summary.failed, 2)
            for (const item of summary.results) {
                assert.match(item.error, /: file not found or outside the manifest directory$/)
            }
            assert.equal(summary.results[0].error.split(': ')[1], summary.results[1].error.split(': ')[1])
            assert.equal(calls.some((p) => p.endsWith('/upload-url')), false)
        })
    } finally {
        globalThis.fetch = originalFetch
        await rm(secretDir, {recursive: true, force: true})
    }
})

test('import_podcast_manifest refuses PAID audio reused from a PUBLIC asset', async () => {
    const originalFetch = globalThis.fetch
    globalThis.fetch = (async (input: string | URL | Request) => {
        const url = new URL(String(input))
        if (url.pathname === '/api/v1/series') {
            return json({data: [{id: 1, slug: 'show'}]})
        }
        if (url.pathname === '/api/v1/episodes') {
            return json({data: []})
        }
        if (url.pathname === '/api/v1/media') {
            return json({data: [{id: 4, originalFilename: 'ep.mp3', status: 'READY', visibility: 'PUBLIC'}]})
        }
        return json({data: {}})
    }) as typeof fetch

    try {
        await withManifest({
            series: {slug: 'show'},
            items: [{
                n: 1,
                slug: 'ep-1',
                title: 'Episode 1',
                accessPolicy: 'PAID',
                mp3: {path: '/does/not/matter.mp3', filename: 'ep.mp3', mimeType: 'audio/mpeg', sizeBytes: 5},
            }],
        }, async (manifestPath) => {
            const {tools} = manifestTools()
            const result = await tools.import_podcast_manifest.handler({manifestPath}, {})
            const summary = JSON.parse(result.content[0].text)

            assert.equal(summary.summary.failed, 1)
            assert.match(summary.results[0].error, /asset 4 is PUBLIC/)
        })
    } finally {
        globalThis.fetch = originalFetch
    }
})

test('create_episode keeps the shared slug and title bounds', () => {
    const {tools} = manifestTools()
    const schema = tools.create_episode.inputSchema
    const shape = typeof schema.safeParse === 'function' ? schema.shape : schema

    assert.equal(shape.slug.safeParse('a'.repeat(64)).success, true)
    assert.equal(shape.slug.safeParse('a'.repeat(65)).success, false)
    assert.equal(shape.title.safeParse('a'.repeat(255)).success, true)
    assert.equal(shape.title.safeParse('a'.repeat(256)).success, false)
})

test('import_podcast_manifest rejects an invalid accessPolicy instead of defaulting to FREE', async () => {
    const originalFetch = globalThis.fetch
    globalThis.fetch = (async (input: string | URL | Request) => {
        const url = new URL(String(input))
        if (url.pathname === '/api/v1/series') {
            return json({data: [{id: 1, slug: 'show'}]})
        }
        if (url.pathname === '/api/v1/episodes') {
            return json({data: []})
        }
        return json({data: {}})
    }) as typeof fetch

    try {
        await withManifest({
            series: {slug: 'show'},
            items: [{
                n: 1,
                slug: 'ep-1',
                title: 'Episode 1',
                accessPolicy: 'paid',
                mp3: {path: '/does/not/matter.mp3', filename: 'ep.mp3', mimeType: 'audio/mpeg', sizeBytes: 5},
            }],
        }, async (manifestPath) => {
            const {tools} = manifestTools()
            const result = await tools.import_podcast_manifest.handler({manifestPath}, {})
            const summary = JSON.parse(result.content[0].text)

            assert.equal(summary.summary.failed, 1)
            assert.match(summary.results[0].error, /invalid accessPolicy/)
        })
    } finally {
        globalThis.fetch = originalFetch
    }
})

test('import_podcast_manifest over-publishes a staged draft on a published episode', async () => {
    const originalFetch = globalThis.fetch
    const published: Array<{method: string; path: string}> = []
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        const url = new URL(String(input))
        const method = init?.method ?? 'GET'
        if (url.pathname === '/api/v1/series') {
            return json({data: [{id: 1, slug: 'show'}]})
        }
        if (url.pathname === '/api/v1/episodes') {
            return json({data: [{
                id: 9,
                slug: 'ep-1',
                seriesId: 1,
                title: 'Episode 1',
                status: 'PUBLISHED',
                description: '',
                audioAssetId: 4,
                coverAssetId: 5,
                episodeNumber: 1,
                publishedAt: '2026-01-01T00:00:00Z',
            }]})
        }
        if (url.pathname === '/api/v1/episodes/9' && method === 'GET') {
            return json({data: {id: 9, status: 'PUBLISHED', formats: [{id: 1}], audioAssetId: 4, coverAssetId: 5}})
        }
        if (url.pathname === '/api/v1/episodes/9/publish') {
            published.push({method, path: url.pathname})
            return json({data: {id: 9, status: 'PUBLISHED'}})
        }
        if (url.pathname.startsWith('/api/v1/episodes/9')) {
            return json({data: {id: 9, status: 'PUBLISHED'}})
        }
        if (url.pathname === '/api/v1/media') {
            return json({data: [{id: 4, originalFilename: 'ep.mp3', status: 'READY', visibility: 'PRIVATE'}]})
        }
        return json({data: {}})
    }) as typeof fetch

    try {
        await withManifest({
            series: {slug: 'show'},
            items: [{
                n: 1,
                slug: 'ep-1',
                title: 'Episode 1',
                description: 'A missing description',
                mp3: {path: '/does/not/matter.mp3', filename: 'ep.mp3', mimeType: 'audio/mpeg', sizeBytes: 5},
            }],
        }, async (manifestPath) => {
            const {tools} = manifestTools()
            const result = await tools.import_podcast_manifest.handler({manifestPath}, {})
            const summary = JSON.parse(result.content[0].text)

            assert.equal(summary.summary.updated, 1)
            assert.deepEqual(published, [{method: 'POST', path: '/api/v1/episodes/9/publish'}])
        })
    } finally {
        globalThis.fetch = originalFetch
    }
})
