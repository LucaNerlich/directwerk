#!/usr/bin/env node
/**
 * Circular-dependency guard for the cleanup sweep scope.
 * Frontend: madge with each package tsconfig so `@/` path aliases resolve.
 * Backend: Gradle `project(':…')` edges must form a DAG (no module cycles).
 */
import {execSync} from 'node:child_process'
import {existsSync, readFileSync, readdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import path from 'node:path'

import {parseProjectDeps} from './gradle-project-deps.mjs'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const directwerkRoot = path.join(repoRoot, 'Directwerk')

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

process.stdout.write('\n=== Directwerk Gradle modules ===\n')

const moduleNames = readdirSync(directwerkRoot, {withFileTypes: true})
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('directwerk-'))
    .map((entry) => entry.name)
const knownModules = new Set(moduleNames)

/** @type {Map<string, Set<string>>} */
const moduleDeps = new Map()
let missingBuildFile = false

for (const moduleName of moduleNames) {
    const gradle = path.join(directwerkRoot, moduleName, 'build.gradle')
    const kotlin = path.join(directwerkRoot, moduleName, 'build.gradle.kts')
    const buildFile = existsSync(gradle) ? gradle : existsSync(kotlin) ? kotlin : null
    if (buildFile === null) {
        console.error(`✖ ${moduleName} has neither build.gradle nor build.gradle.kts`)
        missingBuildFile = true
        continue
    }
    moduleDeps.set(moduleName, parseProjectDeps(readFileSync(buildFile, 'utf8'), knownModules))
}

/** @param {string} node @param {string[]} stack @param {Set<string>} visiting @param {Set<string>} visited @returns {string[] | null} */
function findCycle(node, stack, visiting, visited) {
    if (visiting.has(node)) {
        const cycleStart = stack.indexOf(node)
        return [...stack.slice(cycleStart), node]
    }
    if (visited.has(node)) {
        return null
    }

    visiting.add(node)
    stack.push(node)

    for (const dep of moduleDeps.get(node) ?? []) {
        const cycle = findCycle(dep, stack, visiting, visited)
        if (cycle) {
            return cycle
        }
    }

    stack.pop()
    visiting.delete(node)
    visited.add(node)
    return null
}

/** @type {Set<string>} */
const visited = new Set()
let gradleCycle = null

for (const moduleName of moduleDeps.keys()) {
    gradleCycle = findCycle(moduleName, [], new Set(), visited)
    if (gradleCycle) {
        break
    }
}

if (gradleCycle) {
    failed = true
    console.error(`✖ Gradle module cycle: ${gradleCycle.join(' → ')}`)
} else if (!missingBuildFile) {
    const edgeCount = [...moduleDeps.values()].reduce((total, deps) => total + deps.size, 0)
    console.log(
        `✔ No circular Gradle module dependencies (${moduleDeps.size} modules, ${edgeCount} edges).`,
    )
}

// Report both findings: a mixed run must not hide the part that was never audited.
if (failed) {
    console.error('\nCircular dependencies detected.')
}

if (toolFailed) {
    console.error('\nCircular-dependency check could not run (tool failure, not a cycle).')
}

if (missingBuildFile) {
    console.error('\nCircular-dependency check could not audit every module (missing build file).')
}

if (toolFailed || missingBuildFile) {
    process.exit(2)
}

if (failed) {
    process.exit(1)
}

console.log('\nNo circular dependencies in cleanup scope.')
