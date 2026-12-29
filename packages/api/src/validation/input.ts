import {SLUG_PATTERN} from '../constants'
import {isRecord, isValidEmail as matchesEmailPattern} from './primitives'

export const PASSWORD_MIN_LENGTH = 12
/** Write-time policy: the API hashes at most 72 UTF-8 bytes (#1022). */
export const PASSWORD_MAX_LENGTH = 72
/**
 * Ceiling for signing in: an existing account may hold a password created before the
 * 72-byte write cap, so the login surface accepts up to the wider 128-character input limit.
 */
export const PASSWORD_LOGIN_MAX_LENGTH = 128
const MAX_EMAIL_LENGTH = 254

export interface LoginInput {
    email: string
    password: string
}

export interface RefreshTokenInput {
    refresh_token: string
}

function parseEmail(value: unknown, normalize: boolean): string | null {
    if (typeof value !== 'string') {
        return null
    }

    const email = normalize ? value.trim().toLowerCase() : value
    if (
        email.length === 0 ||
        email.length > MAX_EMAIL_LENGTH ||
        !matchesEmailPattern(email)
    ) {
        return null
    }

    return email
}

function parsePassword(value: unknown): string | null {
    if (
        typeof value !== 'string' ||
        value.length < PASSWORD_MIN_LENGTH ||
        new TextEncoder().encode(value).length > PASSWORD_MAX_LENGTH
    ) {
        return null
    }

    return value
}

/**
 * Login accepts any non-empty password the backend will accept (its own policy is 8
 * characters): the 12-character rule is a *registration* policy. Applying it here locked
 * out accounts with valid 8-11 character passwords (#301).
 */
function parseLoginPassword(value: unknown): string | null {
    if (
        typeof value !== 'string' ||
        value.length === 0 ||
        value.length > PASSWORD_LOGIN_MAX_LENGTH
    ) {
        return null
    }

    return value
}

export interface LoginInputOptions {
    /**
     * Trim + lowercase the email before validation
     * (directwerk-web behaviour; studio keeps the raw value).
     */
    normalizeEmail?: boolean
}

/** Validates a login body for the BFF `/api/auth/login` route. */
export function parseLoginInput(
    value: unknown,
    options: LoginInputOptions = {},
): LoginInput | null {
    if (!isRecord(value)) {
        return null
    }

    const email = parseEmail(value.email, options.normalizeEmail === true)
    const password = parseLoginPassword(value.password)
    if (email === null || password === null) {
        return null
    }

    return {email, password}
}

export interface RefreshTokenInputOptions {
    /** Maximum refresh-token length. Defaults to 8192. */
    maxLength?: number
}

/**
 * Validates the JSON-body refresh token accepted by the BFF refresh route as a
 * migration fallback. The httpOnly cookie is preferred; this body parser only
 * serves clients that still POST a token from before the cookie migration.
 */
export function parseRefreshTokenInput(
    value: unknown,
    options: RefreshTokenInputOptions = {},
): RefreshTokenInput | null {
    if (!isRecord(value) || typeof value.refresh_token !== 'string') {
        return null
    }

    const maxLength = options.maxLength ?? 8192
    const refreshToken = value.refresh_token.trim()
    if (refreshToken.length === 0 || refreshToken.length > maxLength) {
        return null
    }

    return {refresh_token: refreshToken}
}

// ---------------------------------------------------------------------------
// Subscriber self-service inputs (directwerk-web BFF routes)
// ---------------------------------------------------------------------------

const MAX_NAME_LENGTH = 255
const MAX_TOKEN_LENGTH_WEB = 512

export interface RegisterInput extends LoginInput {
    name?: string
}

export interface AcceptInviteInput {
    token: string
    password: string
    name?: string
}

export interface ForgotPasswordInput {
    email: string
}

export interface ResetPasswordInput {
    token: string
    newPassword: string
}

function parseToken(value: unknown): string | null {
    if (typeof value !== 'string') {
        return null
    }

    const token = value.trim()
    return token.length === 0 || token.length > MAX_TOKEN_LENGTH_WEB ? null : token
}

function parseOptionalName(value: unknown): string | undefined | null {
    if (value === undefined) {
        return undefined
    }

    if (typeof value !== 'string') {
        return null
    }

    const name = value.trim()
    if (name.length === 0 || name.length > MAX_NAME_LENGTH) {
        return null
    }

    return name
}

/** Validates a registration body. */
export function parseRegisterInput(value: unknown): RegisterInput | null {
    if (!isRecord(value)) {
        return null
    }

    const email = parseEmail(value.email, true)
    const password = parsePassword(value.password)
    const name = parseOptionalName(value.name)
    if (email === null || password === null || name === null) {
        return null
    }

    return name === undefined ? {email, password} : {email, password, name}
}

/** Validates an invite-acceptance body. */
export function parseAcceptInviteInput(value: unknown): AcceptInviteInput | null {
    if (!isRecord(value)) {
        return null
    }

    const token = parseToken(value.token)
    const password = parsePassword(value.password)
    const name = parseOptionalName(value.name)
    if (token === null || password === null || name === null) {
        return null
    }

    return name === undefined ? {token, password} : {token, password, name}
}

/** Validates a forgot-password body. */
export function parseForgotPasswordInput(value: unknown): ForgotPasswordInput | null {
    const email = isRecord(value) ? parseEmail(value.email, true) : null
    return email === null ? null : {email}
}

/** Validates a reset-password body. */
export function parseResetPasswordInput(value: unknown): ResetPasswordInput | null {
    if (!isRecord(value)) {
        return null
    }

    const token = parseToken(value.token)
    const newPassword = parsePassword(value.newPassword)
    if (token === null || newPassword === null) {
        return null
    }

    return {token, newPassword}
}

export interface NewsletterSubscribeInput {
    listSlug: string
    email: string
}

export interface NewsletterTokenInput {
    token: string
}

/** Validates a newsletter subscribe body for the web BFF. */
export function parseNewsletterSubscribeInput(
    value: unknown,
): NewsletterSubscribeInput | null {
    if (!isRecord(value) || typeof value.listSlug !== 'string') {
        return null
    }
    const listSlug = value.listSlug.trim()
    if (!SLUG_PATTERN.test(listSlug)) {
        return null
    }
    const email = parseEmail(value.email, true)
    if (email === null) {
        return null
    }
    return {listSlug, email}
}

/** Validates confirm / unsubscribe token body for the web BFF. */
export function parseNewsletterTokenInput(value: unknown): NewsletterTokenInput | null {
    const token = isRecord(value) ? parseToken(value.token) : null
    return token === null ? null : {token}
}

// ---------------------------------------------------------------------------
// Field-level predicates
//
// The parsers above collapse every problem into `null`, which is fine for a
// BFF boundary but useless for inline form validation. These predicates expose
// the same rules per field so both frontends render matching messages.
// ---------------------------------------------------------------------------

/** True when `value` is a syntactically valid e-mail address (trimmed). */
export function isValidEmail(value: unknown): boolean {
    return parseEmail(value, true) !== null
}

/** True when `value` satisfies the shared password length policy. */
export function isValidPassword(value: unknown): boolean {
    return parsePassword(value) !== null
}
