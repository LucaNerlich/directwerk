import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'

const compose = readFileSync(new URL('../docker-compose.full-stack.yaml', import.meta.url), 'utf8')

function serviceBlocks(source) {
    const blocks = []
    let current = null
    for (const line of source.split('\n')) {
        const service = /^    ([a-z][a-z0-9-]*):$/.exec(line)
        if (service) {
            current = {name: service[1], lines: []}
            blocks.push(current)
            continue
        }
        if (current !== null) {
            current.lines.push(line)
        }
    }
    return blocks
}

function readDockerfile(path) {
    return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
}

test('published container ports match each Dockerfile PORT and EXPOSE', () => {
    const services = serviceBlocks(compose).filter((service) =>
        service.lines.some((line) => line.trim().startsWith('dockerfile:')),
    )
    assert.ok(services.length > 0)

    for (const service of services) {
        const dockerfile = service.lines
            .find((line) => line.trim().startsWith('dockerfile:'))
            .split('dockerfile:')[1]
            .trim()
        const context = service.lines
            .find((line) => line.trim().startsWith('context:'))
            ?.split('context:')[1]
            .trim() ?? '.'
        const published = service.lines
            .filter((line) => /^\s+- '.+:\d+'$/.test(line))
            .map((line) => line.trim().replace(/^-\s+'|'$/g, ''))
        assert.equal(published.length, 1, `${service.name} should publish exactly one port`)

        const containerPort = Number(published[0].slice(published[0].lastIndexOf(':') + 1))
        const source = readDockerfile(context === '.' ? dockerfile : `${context}/${dockerfile}`)
        const envPort = Number(/^ENV PORT=(\d+)$/m.exec(source)?.[1] ?? containerPort)
        const exposed = Number(/^EXPOSE (\d+)$/m.exec(source)?.[1])

        assert.equal(containerPort, envPort, `${service.name} maps ${containerPort} but PORT=${envPort}`)
        assert.equal(containerPort, exposed, `${service.name} maps ${containerPort} but EXPOSE ${exposed}`)
    }
})

test('homepage public URLs are build args, not runtime-only env', () => {
    const homepage = serviceBlocks(compose).find((service) => service.name === 'homepage')
    const text = homepage.lines.join('\n')

    assert.match(text, /args:/)
    assert.match(text, /NEXT_PUBLIC_API_URL:/)
    assert.match(text, /NEXT_PUBLIC_DOCS_URL:/)
    assert.match(text, /NEXT_PUBLIC_SWAGGER_URL:/)

    const dockerfile = readDockerfile('homepage/Dockerfile')
    assert.match(dockerfile, /^ARG NEXT_PUBLIC_API_URL$/m)
    assert.match(dockerfile, /^ARG NEXT_PUBLIC_DOCS_URL=/m)
    assert.match(dockerfile, /^ARG NEXT_PUBLIC_SWAGGER_URL$/m)
})

test('homepage Umami vars reach the build as ARG/ENV pairs', () => {
    const homepage = serviceBlocks(compose).find((service) => service.name === 'homepage')
    const text = homepage.lines.join('\n')
    const dockerfile = readDockerfile('homepage/Dockerfile')

    const names = [
        'NEXT_PUBLIC_UMAMI_WEBSITE_ID',
        'NEXT_PUBLIC_UMAMI_URL',
        'NEXT_PUBLIC_UMAMI_SAMPLE_RATE',
        'NEXT_PUBLIC_UMAMI_MASK_LEVEL',
        'NEXT_PUBLIC_UMAMI_MAX_DURATION',
    ]
    for (const name of names) {
        assert.match(text, new RegExp(`${name}:`))
        assert.match(dockerfile, new RegExp(`^ARG ${name}(=|$)`, 'm'))
        assert.match(dockerfile, new RegExp(`^ENV ${name}=\\$\\{${name}\\}$`, 'm'))
    }
})
