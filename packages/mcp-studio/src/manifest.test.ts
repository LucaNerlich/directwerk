import assert from 'node:assert/strict'
import {mkdir, mkdtemp, rm, symlink, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {test, type TestContext} from 'node:test'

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
    return Response.json({data})
}

type Route = (url: URL, init?: RequestInit) => Response | undefined

/** Stubs fetch with the default series/episodes/media listings; `routes` answers first. */
function fakeApi(t: TestContext, routes: Route = () => undefined, media: unknown = []): string[] {
    const calls: string[] = []
    const originalFetch = globalThis.fetch
    t.after(() => {
        globalThis.fetch = originalFetch
    })
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        const url = new URL(String(input))
        calls.push(url.pathname)
        const custom = routes(url, init)
        if (custom) {
            return custom
        }
        if (url.pathname === '/api/v1/series') {
            return json([{id: 1, slug: 'show'}])
        }
        if (url.pathname === '/api/v1/episodes') {
            return json([])
        }
        if (url.pathname === '/api/v1/media') {
            return json(media)
        }
        return json({})
    }) as typeof fetch
    return calls
}

async function tempDir(t: TestContext, prefix: string): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), prefix))
    t.after(() => rm(dir, {recursive: true, force: true}))
    return dir
}

async function secretLayout(t: TestContext, prefix: string) {
    const root = await tempDir(t, prefix)
    const manifestDir = join(root, 'manifest')
    const secretDir = join(root, 'secret')
    await mkdir(manifestDir)
    await mkdir(secretDir)
    const secretPath = join(secretDir, 'id_rsa')
    await writeFile(secretPath, Buffer.from('secret!'))
    return {manifestDir, secretDir, secretPath}
}

function manifestTools() {
    const server = createMcpServer(stubClient(), {filesystemTools: true})
    return (server as unknown as {_registeredTools: Record<string, any>})._registeredTools
}

function item(mp3: {path: string; sizeBytes?: number; filename?: string}, overrides: object = {}) {
    return {
        n: 1,
        slug: 'ep-1',
        title: 'Episode 1',
        ...overrides,
        mp3: {filename: 'ep.mp3', mimeType: 'audio/mpeg', sizeBytes: 5, ...mp3},
    }
}

async function writeManifest(dir: string, items: object[], extra: object = {}, name = 'manifest.json') {
    const manifestPath = join(dir, name)
    await writeFile(manifestPath, JSON.stringify({...extra, series: {slug: 'show'}, items}))
    return manifestPath
}

function runImport(manifestPath: string) {
    return manifestTools().import_podcast_manifest.handler({manifestPath}, {})
}

async function importItems(dir: string, items: object[], extra: object = {}) {
    const result = await runImport(await writeManifest(dir, items, extra))
    return JSON.parse(result.content[0].text)
}

function assertNoUpload(calls: string[]) {
    assert.equal(calls.some((p) => p.endsWith('/upload-url')), false)
}

test('import_podcast_manifest uploads audio as PRIVATE and the cover as PUBLIC', async (t) => {
    const dir = await tempDir(t, 'dw-files-')
    await writeFile(join(dir, 'ep.mp3'), Buffer.from('audio'))
    await writeFile(join(dir, 'cover.jpg'), Buffer.from('image'))
    const uploads: Array<Record<string, unknown>> = []
    fakeApi(t, (url, init) => {
        if (url.hostname === 's3.test') {
            return new Response('', {status: 200})
        }
        if (url.pathname.endsWith('/media/upload-url')) {
            uploads.push(JSON.parse(String(init?.body)))
            return json({assetId: uploads.length, uploadUrl: 'https://s3.test/put', headers: {}})
        }
        if (url.pathname.startsWith('/api/v1/episodes/9')) {
            return json({id: 9, slug: 'ep-1', status: 'DRAFT', formats: [{id: 1}]})
        }
        if (url.pathname !== '/api/v1/episodes' && url.pathname.startsWith('/api/v1/episodes')) {
            return json({id: 9, slug: 'ep-1'})
        }
        if (url.pathname.startsWith('/api/v1/media')) {
            return json([])
        }
    })

    const summary = await importItems(dir, [item({path: 'ep.mp3'}, {
        cover: {path: 'cover.jpg', filename: 'cover.jpg', mimeType: 'image/jpeg', sizeBytes: 5},
    })], {sourceDir: '.'})

    assert.equal(summary.summary.failed, 0)
    assert.deepEqual(
        uploads.map((upload) => [upload.assetType, upload.intendedVisibility]),
        [['AUDIO', 'PRIVATE'], ['IMAGE', 'PUBLIC']],
    )
})

test('import_podcast_manifest refuses files outside the manifest/source directory before uploading', async (t) => {
    const secretDir = await tempDir(t, 'dw-secret-')
    const secretPath = join(secretDir, 'id_rsa')
    await writeFile(secretPath, Buffer.from('secret!'))
    const calls = fakeApi(t)

    const summary = await importItems(await tempDir(t, 'dw-manifest-'), [item({path: secretPath, sizeBytes: 999})])

    assert.equal(summary.summary.failed, 1)
    assert.match(summary.results[0].error, /outside the manifest directory/)
    assert.doesNotMatch(summary.results[0].error, /size \d+/)
    assertNoUpload(calls)
})

test('import_podcast_manifest refuses a manifest sourceDir that escapes the manifest directory', async (t) => {
    const {manifestDir, secretDir} = await secretLayout(t, 'dw-source-')
    const calls = fakeApi(t)

    for (const [name, sourceDir] of [['abs.json', secretDir], ['rel.json', '../secret']] as const) {
        const manifestPath = await writeManifest(manifestDir, [item({path: 'id_rsa', sizeBytes: 7})], {sourceDir}, name)
        const result = await runImport(manifestPath)
        assert.equal(result.isError, true)
        assert.match(result.content[0].text, /sourceDir not found or outside the manifest directory/)
        assert.doesNotMatch(result.content[0].text, /size \d+/)
    }
    assertNoUpload(calls)
})

test('import_podcast_manifest refuses relative and symlink escapes before uploading', async (t) => {
    const {manifestDir, secretPath} = await secretLayout(t, 'dw-escape-')
    await symlink(secretPath, join(manifestDir, 'link.mp3'))
    const calls = fakeApi(t)

    const summary = await importItems(manifestDir, [
        item({path: '../secret/id_rsa', sizeBytes: 7}, {title: 'Relative escape'}),
        item({path: 'link.mp3', filename: 'ep2.mp3', sizeBytes: 7}, {n: 2, slug: 'ep-2', title: 'Symlink escape'}),
    ])

    assert.equal(summary.summary.failed, 2)
    for (const item of summary.results) {
        assert.match(item.error, /: file not found or outside the manifest directory$/)
    }
    assertNoUpload(calls)
})

test('import_podcast_manifest reports the same error for missing and existing outside files', async (t) => {
    const secretDir = await tempDir(t, 'dw-secret-')
    const secretPath = join(secretDir, 'id_rsa')
    await writeFile(secretPath, Buffer.from('secret!'))
    const calls = fakeApi(t)

    const summary = await importItems(await tempDir(t, 'dw-manifest-'), [
        item({path: secretPath, sizeBytes: 7}, {title: 'Existing secret'}),
        item(
            {path: join(secretDir, 'id_rsa-nope'), filename: 'ep2.mp3', sizeBytes: 7},
            {n: 2, slug: 'ep-2', title: 'Missing secret'},
        ),
    ])

    assert.equal(summary.summary.failed, 2)
    for (const item of summary.results) {
        assert.match(item.error, /: file not found or outside the manifest directory$/)
    }
    assert.equal(summary.results[0].error.split(': ')[1], summary.results[1].error.split(': ')[1])
    assertNoUpload(calls)
})

test('import_podcast_manifest refuses PAID audio reused from a PUBLIC asset', async (t) => {
    fakeApi(t, undefined, [{id: 4, originalFilename: 'ep.mp3', status: 'READY', visibility: 'PUBLIC'}])

    const summary = await importItems(await tempDir(t, 'dw-manifest-'), [
        item({path: '/does/not/matter.mp3'}, {accessPolicy: 'PAID'}),
    ])

    assert.equal(summary.summary.failed, 1)
    assert.match(summary.results[0].error, /asset 4 is PUBLIC/)
})

test('create_episode keeps the shared slug and title bounds', () => {
    const schema = manifestTools().create_episode.inputSchema
    const shape = typeof schema.safeParse === 'function' ? schema.shape : schema

    assert.equal(shape.slug.safeParse('a'.repeat(64)).success, true)
    assert.equal(shape.slug.safeParse('a'.repeat(65)).success, false)
    assert.equal(shape.title.safeParse('a'.repeat(255)).success, true)
    assert.equal(shape.title.safeParse('a'.repeat(256)).success, false)
})

test('import_podcast_manifest rejects an invalid accessPolicy instead of defaulting to FREE', async (t) => {
    fakeApi(t, undefined, {})

    const summary = await importItems(await tempDir(t, 'dw-manifest-'), [
        item({path: '/does/not/matter.mp3'}, {accessPolicy: 'paid'}),
    ])

    assert.equal(summary.summary.failed, 1)
    assert.match(summary.results[0].error, /invalid accessPolicy/)
})

test('import_podcast_manifest over-publishes a staged draft on a published episode', async (t) => {
    const published: Array<{method: string; path: string}> = []
    fakeApi(t, (url, init) => {
        const method = init?.method ?? 'GET'
        if (url.pathname === '/api/v1/episodes') {
            return json([{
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
            }])
        }
        if (url.pathname === '/api/v1/episodes/9' && method === 'GET') {
            return json({id: 9, status: 'PUBLISHED', formats: [{id: 1}], audioAssetId: 4, coverAssetId: 5})
        }
        if (url.pathname === '/api/v1/episodes/9/publish') {
            published.push({method, path: url.pathname})
        }
        if (url.pathname.startsWith('/api/v1/episodes/9')) {
            return json({id: 9, status: 'PUBLISHED'})
        }
    }, [{id: 4, originalFilename: 'ep.mp3', status: 'READY', visibility: 'PRIVATE'}])

    const summary = await importItems(await tempDir(t, 'dw-manifest-'), [
        item({path: '/does/not/matter.mp3'}, {description: 'A missing description'}),
    ])

    assert.equal(summary.summary.updated, 1)
    assert.deepEqual(published, [{method: 'POST', path: '/api/v1/episodes/9/publish'}])
})
