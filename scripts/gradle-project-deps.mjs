/**
 * Extracts Gradle module edges. Handles `project(':x')`, `project(path: ':x')`, the
 * `configuration:` variant, and both quote styles. Names not in the known module set are
 * ignored so an interpolated or phantom name cannot fake a cycle.
 */
export function parseProjectDeps(contents, knownModules) {
    const deps = new Set()
    const pattern =
        /project\(\s*(?:path\s*:\s*)?(['"]):(directwerk-[^'"]+)\1(?:\s*,\s*configuration\s*:\s*(['"])[^'"]*\3)?\s*\)/g
    for (const match of contents.matchAll(pattern)) {
        if (knownModules === undefined || knownModules.has(match[2])) {
            deps.add(match[2])
        }
    }
    return deps
}
