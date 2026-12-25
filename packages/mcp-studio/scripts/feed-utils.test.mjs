import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {test} from 'node:test'

import {allocateSlug, audioVisibility, createApiClient, createEpisode, curlDownloadArgs, day, downloadToFile, draftTitlesOf, fetchFeed, MAX_TITLE_LENGTH, mediaFile, parseFeedDate, publishThenVerify, publicAudioEpisodes, requirePublicHttpUrl, requireResolvedPublicHttpUrl, scheduleThenVerify, storedDay, storedTitle, titleKey, urlExtension} from './feed-utils.mjs'

test('media URLs allow only public http(s) and curl gets protocol guards and --', () => {
    const url = 'https://cdn.example/ep.mp3'
    assert.equal(requirePublicHttpUrl(url), url)

    assert.throws(() => requirePublicHttpUrl('file:///etc/passwd'), /scheme file:/)
    assert.throws(() => requirePublicHttpUrl('--url=file:///etc/passwd'), /refusing media URL/)
    assert.throws(() => requirePublicHttpUrl('http://169.254.169.254/latest/meta-data/'), /host/)
    assert.throws(() => requirePublicHttpUrl('http://127.0.0.1/secret'), /host/)
    assert.throws(() => requirePublicHttpUrl('http://localhost/secret'), /host/)

    const args = curlDownloadArgs(url, '/tmp/ep.mp3')
    assert.deepEqual(args.slice(args.indexOf('--proto'), args.indexOf('--proto') + 4),
        ['--proto', '=http,https', '--proto-redir', '=http,https'])
    assert.deepEqual(args.slice(-2), ['--', url])
    assert.equal(args.includes('-L') || args.includes('--location'), false)
})

test('media URLs are normalized before curl sees them', () => {
    const raw = 'http://evil.invalid\\@127.0.0.1:1/x'
    assert.equal(requirePublicHttpUrl(raw), 'http://evil.invalid/@127.0.0.1:1/x')
    assert.deepEqual(curlDownloadArgs(raw, '/tmp/ep.mp3').slice(-2),
        ['--', 'http://evil.invalid/@127.0.0.1:1/x'])
})

test('blocked hosts include trailing-dot FQDNs and the full IPv6 link-local range', () => {
    assert.throws(() => requirePublicHttpUrl('http://localhost./x'), /host/)
    assert.throws(() => requirePublicHttpUrl('http://metadata.google.internal./x'), /host/)
    assert.throws(() => requirePublicHttpUrl('http://foo.local./x'), /host/)
    assert.throws(() => requirePublicHttpUrl('http://[fe80::1]/x'), /host/)
    assert.throws(() => requirePublicHttpUrl('http://[feb0::1]/x'), /host/)
    assert.throws(() => requirePublicHttpUrl('http://[fec0::1]/x'), /host/)
})

function stubSpawn(outputs) {
    const calls = []
    const spawnImpl = (command, args) => {
        calls.push({command, args})
        const child = new EventEmitter()
        child.stdout = new EventEmitter()
        child.stderr = new EventEmitter()
        const output = outputs[calls.length - 1] ?? ''
        queueMicrotask(() => {
            child.stdout.emit('data', output)
            child.emit('close', 0)
        })
        return child
    }
    return {calls, spawnImpl}
}

test('downloadToFile rejects blocked URLs before spawning curl', async () => {
    let spawned = 0
    const spawnImpl = () => {
        spawned += 1
        throw new Error('curl must not be spawned')
    }

    await assert.rejects(
        () => downloadToFile('http://127.0.0.1/secret', '/tmp/ep.mp3', {spawnImpl}),
        /refusing media URL host/,
    )
    await assert.rejects(
        () => downloadToFile('https://cdn.example/ep.mp3', '/tmp/ep.mp3', {
            spawnImpl,
            lookupImpl: async () => [{address: '169.254.169.254', family: 4}],
        }),
        /private address/,
    )
    assert.equal(spawned, 0)
})

test('downloadToFile revalidates redirect targets before spawning curl', async () => {
    const {calls, spawnImpl} = stubSpawn(['302 http://127.0.0.1:9/secret'])
    const publicDns = async () => [{address: '93.184.216.34', family: 4}]

    await assert.rejects(
        () => downloadToFile('https://cdn.example/ep.mp3', '/tmp/ep.mp3', {spawnImpl, lookupImpl: publicDns}),
        /refusing media URL host 127\.0\.0\.1/,
    )
    assert.equal(calls.length, 1)
    assert.equal(calls[0].args.includes('-L') || calls[0].args.includes('--location'), false)
})

test('downloadToFile follows a validated public redirect', async () => {
    const {calls, spawnImpl} = stubSpawn(['302 https://media.example/ep.mp3', '200 '])
    const publicDns = async () => [{address: '93.184.216.34', family: 4}]

    await downloadToFile('https://cdn.example/ep.mp3', '/tmp/ep.mp3', {spawnImpl, lookupImpl: publicDns})
    assert.equal(calls.length, 2)
    assert.deepEqual(calls[1].args.slice(-2), ['--', 'https://media.example/ep.mp3'])
})

test('resolved media hosts must not point at private addresses', async () => {
    const publicDns = async () => [{address: '93.184.216.34', family: 4}]
    assert.equal(await requireResolvedPublicHttpUrl('https://cdn.example/ep.mp3', {lookupImpl: publicDns}),
        'https://cdn.example/ep.mp3')
    await assert.rejects(
        () => requireResolvedPublicHttpUrl('https://cdn.example/ep.mp3', {
            lookupImpl: async () => [{address: '169.254.169.254', family: 4}],
        }),
        /private address/,
    )
    await assert.rejects(
        () => requireResolvedPublicHttpUrl('https://cdn.example/ep.mp3', {
            lookupImpl: async () => [{address: '::1', family: 6}],
        }),
        /private address/,
    )
})

test('audio for a PAID show is uploaded private', () => {
    assert.equal(audioVisibility({accessPolicy: 'PAID'}), 'PRIVATE')
    assert.equal(audioVisibility({}), 'PRIVATE')
    assert.equal(audioVisibility({accessPolicy: 'FREE'}), 'PUBLIC')
})

test('day tolerates a missing publish date', () => {
    assert.equal(day('2026-11-28T10:00:00.000Z'), '2026-11-28')
    assert.equal(day(null), '')
    assert.equal(day(undefined), '')
})

test('parseFeedDate rejects missing and malformed dates', () => {
    assert.equal(parseFeedDate('Sat, 28 Nov 2026 10:00:00 GMT'), '2026-11-28T10:00:00.000Z')
    assert.equal(parseFeedDate(''), null)
    assert.equal(parseFeedDate(undefined), null)
    assert.equal(parseFeedDate('not a date'), null)
})

test('storedDay falls back to scheduledAt for scheduled and draft rows', () => {
    assert.equal(storedDay({publishedAt: '2026-11-28T10:00:00.000Z', scheduledAt: null}), '2026-11-28')
    assert.equal(storedDay({publishedAt: null, scheduledAt: '2026-12-01T09:00:00.000Z'}), '2026-12-01')
    assert.equal(storedDay({publishedAt: null, scheduledAt: null}), '')
})

test('allocateSlug makes repeated titles unique within one shared tenant set', () => {
    const used = new Set(['existing'])
    assert.equal(allocateSlug(used, 'Episode 1'), 'episode-1')
    assert.equal(allocateSlug(used, 'Episode 1'), 'episode-1-2')
    assert.equal(allocateSlug(used, 'Episode 1'), 'episode-1-3')
})

test('publicAudioEpisodes finds PAID-show episodes whose audio is still public', () => {
    const assets = new Map([
        [1, {id: 1, status: 'READY', visibility: 'PUBLIC'}],
        [2, {id: 2, status: 'READY', visibility: 'PRIVATE'}],
        [3, {id: 3, status: 'READY', visibility: 'PUBLIC'}],
    ])
    const episodes = [
        {id: 10, accessPolicy: 'PAID', audioAssetId: 1},
        {id: 11, accessPolicy: 'PAID', audioAssetId: 2},
        {id: 12, accessPolicy: 'FREE', audioAssetId: 3},
        {id: 13, accessPolicy: 'PAID', audioAssetId: null},
    ]

    const found = publicAudioEpisodes(episodes, assets, 'PRIVATE')

    assert.deepEqual(found.map(entry => entry.episode.id), [10])
    assert.deepEqual(publicAudioEpisodes(episodes, assets, 'PUBLIC'), [])
})

test('publicAudioEpisodes ignores episodes whose asset is not in the audio folder', () => {
    const found = publicAudioEpisodes(
        [{id: 20, accessPolicy: 'PAID', audioAssetId: 9}], new Map(), 'PRIVATE')

    assert.deepEqual(found, [])
})

test('long feed titles truncate consistently for the create body and dedupe keys', () => {
    const long = `  ${'Episode '.repeat(40)}end  `
    const stored = storedTitle(long)

    assert.equal(stored.length, MAX_TITLE_LENGTH)
    assert.equal(stored, 'Episode '.repeat(31) + 'Episode')
    assert.equal(titleKey(long), titleKey(stored))
    assert.ok(draftTitlesOf([{status: 'DRAFT', title: stored}]).has(titleKey(long)))
    assert.equal(storedTitle('  Short   Title '), 'Short Title')

    const boundary = `${'a'.repeat(254)} b`
    const boundaryStored = storedTitle(boundary)
    assert.equal(boundaryStored, 'a'.repeat(254))
    assert.equal(storedTitle(boundaryStored), boundaryStored)
    assert.equal(titleKey(boundary), titleKey(boundaryStored))
})

test('draftTitlesOf normalizes the titles of draft episodes only', () => {
    const titles = draftTitlesOf([
        {status: 'DRAFT', title: '  Episode   One '},
        {status: 'PUBLISHED', title: 'Episode Two'},
        {status: 'DRAFT', title: null},
    ])

    assert.deepEqual([...titles], ['episode one', ''])
})

test('publicAudioEpisodes skips draft-overlaid rows', () => {
    const assets = new Map([[1, {id: 1, status: 'READY', visibility: 'PUBLIC'}]])
    const found = publicAudioEpisodes([
        {id: 10, accessPolicy: 'PAID', audioAssetId: 1, hasWorkingDraft: true},
        {id: 11, accessPolicy: 'PAID', audioAssetId: 1, hasWorkingDraft: false},
    ], assets, 'PRIVATE')

    assert.deepEqual(found.map(entry => entry.episode.id), [11])
})

test('urlExtension ignores query strings and fragments', () => {
    assert.equal(urlExtension('https://cdn.example/a/episode.m4a'), 'm4a')
    assert.equal(urlExtension('https://cdn.example/a/episode.MP3?token=1'), 'mp3')
    assert.equal(urlExtension('https://cdn.example/a/episode.jpg#t=10'), 'jpg')
    assert.equal(urlExtension('https://cdn.example/download'), null)
    assert.equal(urlExtension(null), null)
})

test('mediaFile keeps non-MP3 audio and its extension', () => {
    assert.deepEqual(mediaFile('https://cdn.example/ep.m4a', 'audio/x-m4a', 'AUDIO'),
        {mimeType: 'audio/x-m4a', extension: 'm4a'})
    assert.deepEqual(mediaFile('https://cdn.example/ep.m4a', undefined, 'AUDIO'),
        {mimeType: 'audio/x-m4a', extension: 'm4a'})
    assert.deepEqual(mediaFile('https://cdn.example/ep.mp3', 'audio/mpeg', 'AUDIO'),
        {mimeType: 'audio/mpeg', extension: 'mp3'})
})

test('mediaFile falls back to the URL, then to the asset type default', () => {
    assert.deepEqual(mediaFile('https://cdn.example/ep.mp3', 'application/octet-stream', 'AUDIO'),
        {mimeType: 'audio/mpeg', extension: 'mp3'})
    assert.deepEqual(mediaFile('https://cdn.example/episode', null, 'AUDIO'),
        {mimeType: 'audio/mpeg', extension: 'mp3'})
    assert.deepEqual(mediaFile('https://cdn.example/art.png?token=1', null, 'IMAGE'),
        {mimeType: 'image/png', extension: 'png'})
    assert.deepEqual(mediaFile('https://cdn.example/art', 'image/jpg', 'IMAGE'),
        {mimeType: 'image/jpeg', extension: 'jpg'})
})

test('mediaFile keeps a declared but unsupported type so the API rejects it', () => {
    assert.deepEqual(mediaFile('https://cdn.example/ep.flac', 'audio/flac', 'AUDIO'),
        {mimeType: 'audio/flac', extension: 'flac'})
    assert.deepEqual(mediaFile('https://cdn.example/ep.aac', 'audio/aac', 'AUDIO'),
        {mimeType: 'audio/aac', extension: 'aac'})
    assert.deepEqual(mediaFile('https://cdn.example/download', 'audio/flac', 'AUDIO'),
        {mimeType: 'audio/flac', extension: 'bin'})
})

test('publishThenVerify treats a committed publish error as success', async () => {
    const calls = []
    const api = async (...args) => {
        calls.push(args)
        if (args[0] === 'POST') {
            throw new Error('POST /publish -> 500')
        }
        return {data: {status: 'PUBLISHED'}}
    }

    assert.equal(await publishThenVerify(api, 7, {notifySubscribers: false}), 'recovered')
    assert.deepEqual(calls.map(call => call[0]), ['POST', 'GET'])
    // No explicit retry count: the publish call keeps api()'s default budget.
    assert.equal(calls[0].length, 3)
})

test('publishThenVerify removes the draft and rethrows a real failure', async () => {
    const calls = []
    const api = async method => {
        calls.push(method)
        if (method === 'POST') {
            throw new Error('publish failed')
        }
        if (method === 'GET') {
            return {data: {status: 'DRAFT'}}
        }
        return {}
    }

    await assert.rejects(() => publishThenVerify(api, 8, {}), /publish failed/)
    assert.deepEqual(calls, ['POST', 'GET', 'DELETE'])
})

test('publishThenVerify rethrows the publish error when cleanup also fails', async () => {
    const warnings = []
    const api = async method => {
        if (method === 'POST') {
            throw new Error('publish failed')
        }
        if (method === 'GET') {
            return {data: {status: 'DRAFT'}}
        }
        throw new Error('delete failed')
    }

    await assert.rejects(() => publishThenVerify(api, 9, {}, message => warnings.push(message)),
        /publish failed/)
    assert.equal(warnings.length, 1)
    assert.match(warnings[0], /could not remove draft 9: delete failed/)
})

test('api client retries idempotent GET but never POST on transient errors', async () => {
    const requests = []
    let getAttempts = 0
    const api = createApiClient({
        baseUrl: 'https://api.test',
        apiKey: 'k',
        tenantHost: 'tenant.example',
        sleepImpl: async () => {},
        fetchImpl: async (url, options) => {
            requests.push(`${options.method} ${url}`)
            if (options.method === 'GET') {
                getAttempts += 1
                return getAttempts === 1
                    ? {ok: false, status: 503, text: async () => 'busy'}
                    : {ok: true, status: 200, text: async () => '{"data":[]}'}
            }
            return {ok: false, status: 504, text: async () => 'timeout'}
        },
    })

    assert.deepEqual(await api('GET', '/api/v1/episodes'), {data: []})
    assert.equal(getAttempts, 2)
    await assert.rejects(() => api('POST', '/api/v1/episodes', {slug: 'ep'}),
        /POST \/api\/v1\/episodes -> 504/)
    await assert.rejects(() => api('POST', '/api/v1/media/upload-url', {}),
        /POST \/api\/v1\/media\/upload-url -> 504/)
    assert.deepEqual(requests.filter(request => request.startsWith('POST')), [
        'POST https://api.test/api/v1/episodes',
        'POST https://api.test/api/v1/media/upload-url',
    ])
})

test('api client exposes the HTTP status on errors', async () => {
    const api = createApiClient({
        baseUrl: 'https://api.test',
        apiKey: 'k',
        tenantHost: 'tenant.example',
        sleepImpl: async () => {},
        fetchImpl: async () => ({ok: false, status: 409, text: async () => 'conflict'}),
    })

    await assert.rejects(() => api('POST', '/api/v1/episodes', {}), error => {
        assert.equal(error.status, 409)
        return true
    })
})

test('createEpisode recovers a committed create without resubmitting the POST', async () => {
    const calls = []
    const warnings = []
    const api = async (method, path) => {
        calls.push(`${method} ${path}`)
        if (method === 'POST' && path === '/api/v1/episodes') {
            throw Object.assign(
                new Error('POST /api/v1/episodes -> 504: gateway timeout'),
                {status: 504},
            )
        }
        return {data: [{id: 42, slug: 'my-episode', status: 'DRAFT', audioAssetId: 5}]}
    }
    const listEpisodes = async seriesId => {
        calls.push(`LIST ${seriesId}`)
        return (await api('GET', `/api/v1/episodes?seriesId=${seriesId}&limit=100&offset=0`)).data
    }

    const created = await createEpisode(api, 7, {slug: 'my-episode', title: 'X', audioAssetId: 5},
        listEpisodes, message => warnings.push(message))

    assert.equal(created.id, 42)
    assert.deepEqual(calls, [
        'POST /api/v1/episodes',
        'LIST 7',
        'GET /api/v1/episodes?seriesId=7&limit=100&offset=0',
    ])
    assert.match(warnings[0], /episode my-episode exists/)
})

test('createEpisode rethrows a deterministic 4xx without adopting an existing slug', async () => {
    const api = async () => {
        throw Object.assign(new Error('POST /api/v1/episodes -> 409: slug exists'), {status: 409})
    }
    let listCalls = 0

    await assert.rejects(
        () => createEpisode(api, 7, {slug: 'my-episode', audioAssetId: 5}, async () => {
            listCalls++
            return [{id: 42, slug: 'my-episode', audioAssetId: 5}]
        }),
        /409: slug exists/,
    )
    assert.equal(listCalls, 0)
})

test('createEpisode does not adopt an existing slug with a different audio asset', async () => {
    const api = async () => {
        throw new Error('POST /api/v1/episodes -> 504: gateway timeout')
    }
    let listCalls = 0

    await assert.rejects(
        () => createEpisode(api, 7, {slug: 'my-episode', audioAssetId: 5}, async () => {
            listCalls++
            return [{id: 42, slug: 'my-episode', audioAssetId: 99}]
        }, () => {}, {attempts: 1}),
        /504: gateway timeout/,
    )
    assert.equal(listCalls, 1)
})

test('createEpisode rethrows the create error when no committed episode exists', async () => {
    const api = async () => {
        throw new Error('POST /api/v1/episodes -> 504: gateway timeout')
    }
    let listCalls = 0

    await assert.rejects(
        () => createEpisode(api, 7, {slug: 'my-episode'}, async () => {
            listCalls++
            return [{id: 1, slug: 'other'}]
        }, () => {}, {sleepImpl: async () => {}}),
        /504: gateway timeout/,
    )
    assert.equal(listCalls, 3)
})

test('createEpisode polls for a draft committed after the first lookup', async () => {
    const api = async () => {
        throw new Error('POST /api/v1/episodes -> 504: gateway timeout')
    }
    let listCalls = 0

    const created = await createEpisode(api, 7, {slug: 'my-episode'}, async () => {
        listCalls++
        return listCalls < 3 ? [{id: 1, slug: 'other'}] : [{id: 42, slug: 'my-episode'}]
    }, () => {}, {sleepImpl: async () => {}})

    assert.equal(created.id, 42)
    assert.equal(listCalls, 3)
})

test('scheduleThenVerify treats a committed schedule error as success', async () => {
    const calls = []
    const warnings = []
    const api = async (...args) => {
        calls.push(args)
        if (args[0] === 'POST') {
            throw new Error('POST /schedule -> 500')
        }
        return {data: {status: 'SCHEDULED'}}
    }

    assert.equal(await scheduleThenVerify(api, 7, {scheduledAt: '2030-01-01T00:00:00.000Z'},
        message => warnings.push(message)), 'recovered')
    assert.deepEqual(calls.map(call => call[0]), ['POST', 'GET'])
    assert.match(warnings[0], /episode is SCHEDULED/)
})

test('scheduleThenVerify removes the draft and rethrows a real failure', async () => {
    const calls = []
    const api = async method => {
        calls.push(method)
        if (method === 'POST') {
            throw new Error('schedule failed')
        }
        if (method === 'GET') {
            return {data: {status: 'DRAFT'}}
        }
        return {}
    }

    await assert.rejects(() => scheduleThenVerify(api, 8, {}), /schedule failed/)
    assert.deepEqual(calls, ['POST', 'GET', 'DELETE'])
})

test('fetchFeed rejects a non-ok status with a body snippet', async () => {
    await assert.rejects(
        () => fetchFeed('https://feed.test/rss', {
            fetchImpl: async () => ({ok: false, status: 404, text: async () => '<html>gone</html>'}),
            attempts: 1,
        }),
        /feed https:\/\/feed\.test\/rss -> 404 <html>gone<\/html>/,
    )
})

test('fetchFeed retries a transient 503 and returns the feed', async () => {
    let calls = 0
    const body = await fetchFeed('https://feed.test/rss', {
        fetchImpl: async () => {
            calls += 1
            return calls === 1
                ? {ok: false, status: 503, text: async () => 'busy'}
                : {ok: true, status: 200, text: async () => '<rss version="2.0"></rss>'}
        },
        sleepImpl: async () => {},
    })

    assert.equal(calls, 2)
    assert.match(body, /<rss/)
})

test('fetchFeed rejects a 200 response that is not a feed', async () => {
    await assert.rejects(
        () => fetchFeed('https://feed.test/rss', {
            fetchImpl: async () => ({ok: true, status: 200, text: async () => '<html>parked</html>'}),
            attempts: 1,
        }),
        /not an RSS feed/,
    )
})

test('fetchFeed rejects an Atom feed the importer cannot read', async () => {
    await assert.rejects(
        () => fetchFeed('https://feed.test/atom', {
            fetchImpl: async () => ({ok: true, status: 200, text: async () => '<feed xmlns="http://www.w3.org/2005/Atom"></feed>'}),
            attempts: 1,
        }),
        /not an RSS feed/,
    )
})
