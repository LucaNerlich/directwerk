import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createServer as createNetServer} from 'node:net'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'

import {loopbackTransportOptions} from './http.js'

const packageDir = fileURLToPath(new URL('..', import.meta.url))
const httpEntry = fileURLToPath(new URL('./http.ts', import.meta.url))

function freeIpv6Port(): Promise<number | null> {
    return new Promise((resolve) => {
        const probe = createNetServer()
        probe.once('error', () => resolve(null))
        probe.listen(0, '::1', () => {
            const address = probe.address()
            const port = typeof address === 'object' && address !== null ? address.port : 0
            probe.close(() => resolve(port > 0 ? port : null))
        })
    })
}

test('loopback transport rejects a rebinding Host or Origin', () => {
    const options = loopbackTransportOptions(3100)

    // Without these the SDK answers any Host, so a DNS-rebound page could drive the tenant key.
    assert.equal(options.enableDnsRebindingProtection, true)
    assert.deepEqual(options.allowedHosts, [
        '127.0.0.1:3100',
        'localhost:3100',
        '[::1]:3100',
    ])
    assert.deepEqual(options.allowedOrigins, [
        'http://127.0.0.1:3100',
        'http://localhost:3100',
        'http://[::1]:3100',
    ])
})

test('HTTP entry answers on ::1 instead of crashing on URL parsing', async (t) => {
    const port = await freeIpv6Port()
    if (port === null) {
        t.skip('IPv6 loopback unavailable')
        return
    }

    const child = spawn(process.execPath, ['--import', 'tsx', httpEntry], {
        cwd: packageDir,
        env: {
            ...process.env,
            // http.ts prefers PORT over DIRECTWERK_MCP_PORT; pin it so an inherited PORT can't bind elsewhere.
            PORT: String(port),
            DIRECTWERK_API_BASE_URL: 'http://127.0.0.1:9',
            DIRECTWERK_API_KEY: 'dwk_test',
            DIRECTWERK_TENANT_HOST: 'example.test',
            DIRECTWERK_MCP_HOST: '::1',
            DIRECTWERK_MCP_PORT: String(port),
        },
        stdio: ['ignore', 'ignore', 'pipe'],
    })
    t.after(async () => {
        if (child.exitCode !== null || child.signalCode !== null) return
        await new Promise<void>((resolve) => {
            child.once('exit', () => resolve())
            child.kill('SIGTERM')
        })
    })

    let stderr = ''
    await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
            child.kill('SIGTERM')
            reject(new Error(`server not ready within 10s: ${stderr}`))
        }, 10_000)
        const settle = (error?: Error) => {
            clearTimeout(timer)
            if (error === undefined) resolve()
            else reject(error)
        }
        child.stderr.on('data', (chunk: Buffer) => {
            stderr += chunk.toString()
            // Resolve on any listening log so a bad URL format fails fast at fetch instead of hanging.
            if (stderr.includes('(Streamable HTTP) on ')) settle()
        })
        child.once('exit', (code) => {
            settle(new Error(`server exited before ready (${code}): ${stderr}`))
        })
        child.once('error', (error) => settle(error))
    })

    const response = await fetch(`http://[::1]:${port}/mcp`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', Accept: 'application/json, text/event-stream'},
        body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'initialize',
            params: {
                protocolVersion: '2025-03-26',
                capabilities: {},
                clientInfo: {name: 'test', version: '0'},
            },
        }),
    })
    assert.equal(response.status, 200)
    assert.equal(child.exitCode, null)
    assert.ok(
        stderr.includes(`(Streamable HTTP) on http://[::1]:${port}/mcp`),
        `expected bracketed IPv6 URL in startup log, got: ${stderr}`,
    )
})
