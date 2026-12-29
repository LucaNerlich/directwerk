#!/usr/bin/env node
/**
 * Circular-dependency guard for the cleanup sweep scope.
 * Frontend: madge with each package tsconfig so `@/` path aliases resolve.
 * Backend: Gradle itself rejects circular project dependencies.
 */
import {execSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import path from 'node:path'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** Packages in scope for the frontend circular-deps audit. */
const PACKAGES = [
    {dir: 'directwerk-studio', tsconfig: 'directwerk-studio/tsconfig.json'},
    {dir: 'directwerk-web', tsconfig: 'directwerk-web/tsconfig.json'},
    {dir: 'directwerk-admin', tsconfig: 'directwerk-admin/tsconfig.json'},
    {dir: 'homepage', tsconfig: 'homepage/tsconfig.json'},
    {dir: 'packages/api', tsconfig: 'packages/api/tsconfig.json'},
    {dir: 'packages/ui', tsconfig: 'packages/ui/tsconfig.json'},
]

let failed = false
let toolFailed = false

for (const pkg of PACKAGES) {
    process.stdout.write(`\n=== ${pkg.dir} ===\n`)
    try {
        const output = execSync(
            `pnpm exec madge --circular --extensions ts,tsx --ts-config ${pkg.tsconfig} ${pkg.dir}`,
            {cwd: repoRoot, encoding: 'utf8'},
        )
        process.stdout.write(output)
    } catch (error) {
        const stdout = String(error?.stdout ?? '')
        const stderr = String(error?.stderr ?? '')
        process.stdout.write(stdout)
        if (/Found \d+ circular dependenc/i.test(stdout + stderr)) {
            failed = true
        } else {
            // A missing tool or registry failure is not a cycle; reporting it as one sends
            // developers hunting for a dependency loop that does not exist (#1084).
            toolFailed = true
            console.error(`✖ Could not run madge for ${pkg.dir}: ${stderr.trim() || error?.message || 'unknown error'}`)
        }
    }
}

// Report both findings: a mixed run must not hide the part that was never audited.
if (failed) {
    console.error('\nCircular dependencies detected.')
}

if (toolFailed) {
    console.error('\nCircular-dependency check could not run (tool failure, not a cycle).')
}

if (toolFailed) {
    process.exit(2)
}

if (failed) {
    process.exit(1)
}

console.log('\nNo circular dependencies in cleanup scope.')
