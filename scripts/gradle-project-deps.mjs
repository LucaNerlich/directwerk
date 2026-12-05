/**
 * Extracts Gradle module edges. Handles `project(':x')`, `project(path: ':x')`, the Groovy
 * `path:` / `configuration:` spelling as well as the Kotlin `path =` / `configuration =`
 * spelling, and both quote styles. Names not in the known module set are ignored so an
 * interpolated or phantom name cannot fake a cycle.
 *
 * Comments are stripped before matching, and a `project(...)` that appears inside a string
 * literal (for example a `println("project(':x')")` line) is ignored.
 */
export function parseProjectDeps(contents, knownModules) {
    const source = stripComments(contents)
    const deps = new Set()
    const pattern =
        /project\(\s*(?:path\s*[:=]\s*)?(['"]):(directwerk-[^'"]+)\1(?:\s*,\s*configuration\s*[:=]\s*(['"])[^'"]*\3)?\s*\)/g
    for (const match of source.matchAll(pattern)) {
        if (insideStringLiteral(source, match.index)) {
            continue
        }
        if (knownModules === undefined || knownModules.has(match[2])) {
            deps.add(match[2])
        }
    }
    return deps
}

/** Removes line and block comments while leaving quoted strings intact. */
function stripComments(text) {
    let out = ''
    let i = 0
    while (i < text.length) {
        const char = text[i]
        const next = text[i + 1]
        if (char === '"' || char === "'") {
            const quote = char
            out += char
            i += 1
            while (i < text.length) {
                if (text[i] === '\\') {
                    out += text[i] + (text[i + 1] ?? '')
                    i += 2
                    continue
                }
                out += text[i]
                if (text[i] === quote) {
                    i += 1
                    break
                }
                i += 1
            }
            continue
        }
        if (char === '/' && next === '/') {
            while (i < text.length && text[i] !== '\n') {
                i += 1
            }
            continue
        }
        if (char === '/' && next === '*') {
            i += 2
            while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
                i += 1
            }
            i += 2
            continue
        }
        out += char
        i += 1
    }
    return out
}

/** True when `index` falls between an unclosed pair of quotes. */
function insideStringLiteral(text, index) {
    let quote = null
    for (let i = 0; i < index; i += 1) {
        const char = text[i]
        if (quote) {
            if (char === '\\') {
                i += 1
            } else if (char === quote) {
                quote = null
            }
        } else if (char === '"' || char === "'") {
            quote = char
        }
    }
    return quote !== null
}
