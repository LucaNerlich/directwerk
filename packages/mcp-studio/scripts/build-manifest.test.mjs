import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname, join} from 'node:path'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'

const script = join(dirname(fileURLToPath(import.meta.url)), 'build-manifest.py')
const slugPattern = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,62}[a-zA-Z0-9])?$/

test('build-manifest disambiguates long duplicate stems within 64 chars', () => {
    const base = mkdtempSync(join(tmpdir(), 'build-manifest-'))
    try {
        for (const dir of ['mp3', 'meta', 'thumbs']) mkdirSync(join(base, dir))
        const base64 = 'a'.repeat(64)
        const generated = `${'a'.repeat(62)}-2`
        const files = [
            {file: `${base64}1.mp3`, vid: 'vid00000001', title: 'One'},
            {file: `${base64}2.mp3`, vid: 'vid00000002', title: 'Two'},
            {file: `${generated}.mp3`, vid: 'vid00000003', title: 'Three'},
        ]
        const entries = files.map(({file, vid, title}, i) => {
            writeFileSync(join(base, 'mp3', file), 'audio')
            writeFileSync(join(base, 'thumbs', `${vid}.jpg`), 'cover')
            writeFileSync(join(base, 'meta', `${vid}.info.json`), JSON.stringify({
                title,
                description: 'desc',
                upload_date: '20261201',
                duration: 60,
            }))
            const n = i + 1
            return `## ${n}. ${title}\n\n- Uploaded: 2026-12-01\n- Duration: 1:00\n- File: mp3/${file}\n- URL: <https://www.youtube.com/watch?v=${vid}>\n`
        })
        writeFileSync(join(base, 'LOG.md'), entries.join('\n'))

        const out = join(base, 'manifest.json')
        const stdout = execFileSync('python3', [script, '--base', base, '--series-slug', 'test', '--out', out], {encoding: 'utf8'})
        assert.match(stdout, /validation OK/)
        const slugs = JSON.parse(readFileSync(out, 'utf8')).items.map(it => it.slug)
        assert.equal(slugs.length, 3)
        assert.equal(new Set(slugs).size, 3)
        for (const slug of slugs) {
            assert.ok(slug.length <= 64, `slug too long: ${slug.length}`)
            assert.match(slug, slugPattern)
        }
        assert.equal(slugs[1], generated)
    } finally {
        rmSync(base, {recursive: true, force: true})
    }
})
