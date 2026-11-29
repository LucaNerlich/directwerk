import assert from 'node:assert/strict'
import {test} from 'node:test'

import {allocateSlug, audioVisibility, day, draftTitlesOf, parseFeedDate, publicAudioEpisodes, storedDay} from './feed-utils.mjs'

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
