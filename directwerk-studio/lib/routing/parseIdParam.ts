/**
 * Parses a canonical positive decimal route id. Rejects exponent, hex, sign, leading-zero,
 * and out-of-safe-range spellings so `/episodes/0x10` cannot open episode 16 (#1443).
 */
export function parseCanonicalIdParam(value: string): number | null {
    if (!/^[1-9]\d*$/.test(value)) {
        return null
    }
    const id = Number(value)
    return Number.isSafeInteger(id) ? id : null
}
