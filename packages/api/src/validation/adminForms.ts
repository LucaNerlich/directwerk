import {SLUG_PATTERN} from '../constants'
import type {
    CreateTenantInput,
    JobListQuery,
    JobStatus,
    ModulePresetKey,
    TenantInvitableRole,
} from '../types'
import {
    JOB_STATUSES,
    MODULE_PRESETS,
    PLATFORM_TENANT_INVITABLE_ROLES,
} from '../types'
import {parseTenantHost} from '../proxy'
import {isRecord, isValidEmail} from './primitives'
import type {LoginInput} from './input'

export type ValidationResult<T> =
    | {success: true; data: T}
    | {success: false; error: string}

interface PlatformAdminInviteInput {
    email: string
    name: string | null
}

interface TenantUserInviteInput extends PlatformAdminInviteInput {
    role: TenantInvitableRole
}

const LOGIN_KEYS = new Set(['email', 'password'])
const TENANT_INVITE_KEYS = new Set(['email', 'name', 'role'])
const PLATFORM_ADMIN_INVITE_KEYS = new Set(['email', 'name'])
const CREATE_TENANT_KEYS = new Set([
    'name',
    'slug',
    'primaryDomain',
    'modulePreset',
    'adminEmail',
    'adminName',
])
const JOB_LIST_QUERY_KEYS = new Set([
    'queue',
    'status',
    'updatedAfter',
    'updatedBefore',
    'offset',
    'limit',
])
const TENANT_INVITABLE_ROLE_SET = new Set<string>(PLATFORM_TENANT_INVITABLE_ROLES)
const MODULE_PRESET_SET = new Set<string>(MODULE_PRESETS)
const JOB_STATUS_SET = new Set<string>(JOB_STATUSES)
const MAX_NAME_LENGTH = 200
const MAX_TENANT_NAME_LENGTH = 255
const MAX_QUEUE_NAME_LENGTH = 100
const SAFE_QUEUE_NAME = /^[A-Za-z0-9_-]+$/
const ISO_INSTANT =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/

function hasOnlyKeys(input: unknown, keys: Set<string>): input is Record<string, unknown> {
    return isRecord(input) && Object.keys(input).every((key) => keys.has(key))
}

function isEmail(value: string): boolean {
    return isValidEmail(value) && value.length <= 254
}

function withoutUndefined<T extends object>(data: T): T {
    return Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)) as T
}

/**
 * Validates and normalizes login credentials.
 *
 * @param input - The value containing the login credentials
 * @returns A successful validation result with trimmed email and password, or a validation error
 */
export function validateLoginInput(input: unknown): ValidationResult<LoginInput> {
    if (!hasOnlyKeys(input, LOGIN_KEYS)) {
        return {success: false, error: 'Invalid login request.'}
    }

    const {email, password} = input
    const normalizedEmail = typeof email === 'string' ? email.trim() : ''

    if (
        !isEmail(normalizedEmail) ||
        typeof password !== 'string' ||
        password.length < 1 ||
        password.length > 1024
    ) {
        return {
            success: false,
            error: 'Enter a valid email address and password.',
        }
    }

    return {
        success: true,
        data: {email: normalizedEmail, password},
    }
}


/**
 * Validates and normalizes a tenant user invitation request.
 *
 * @param input - The untrusted invitation data to validate
 * @returns A successful result with normalized invitation data, or a validation error
 */
export function validateTenantUserInviteInput(
    input: unknown
): ValidationResult<TenantUserInviteInput> {
    if (!hasOnlyKeys(input, TENANT_INVITE_KEYS)) {
        return {success: false, error: 'Invalid invitation request.'}
    }

    const invite = parseInvite(input)
    const {role} = input
    if (invite === null || typeof role !== 'string' || !TENANT_INVITABLE_ROLE_SET.has(role)) {
        return {
            success: false,
            error: 'Enter a valid email address and role.',
        }
    }

    return {
        success: true,
        data: {...invite, role: role as TenantInvitableRole},
    }
}

/**
 * Validates and normalizes a platform administrator invitation request.
 *
 * @param input - The invitation data to validate
 * @returns A successful validation result with a trimmed email and optional name, or an error result
 */
export function validatePlatformAdminInviteInput(
    input: unknown
): ValidationResult<PlatformAdminInviteInput> {
    if (!hasOnlyKeys(input, PLATFORM_ADMIN_INVITE_KEYS)) {
        return {success: false, error: 'Invalid invitation request.'}
    }

    const invite = parseInvite(input)
    if (invite === null) {
        return {
            success: false,
            error: 'Enter a valid email address.',
        }
    }

    return {success: true, data: invite}
}

function parseInvite({email, name}: Record<string, unknown>): PlatformAdminInviteInput | null {
    if (name !== null && typeof name !== 'string') {
        return null
    }

    const normalizedEmail = typeof email === 'string' ? email.trim() : ''
    const normalizedName = name?.trim() || null
    if (
        !isEmail(normalizedEmail) ||
        (normalizedName !== null && normalizedName.length > MAX_NAME_LENGTH)
    ) {
        return null
    }

    return {email: normalizedEmail, name: normalizedName}
}

function parseOptionalString(value: unknown): string | undefined {
    if (value === undefined || value === null) {
        return undefined
    }

    if (typeof value !== 'string') {
        return undefined
    }

    const trimmed = value.trim()
    return trimmed.length > 0 ? trimmed : undefined
}

/**
 * Parses an optional ISO instant value.
 *
 * @param value - The value to parse
 * @returns The trimmed ISO instant string, or `undefined` if the value is missing or invalid
 */
function parseOptionalInstant(value: unknown): string | undefined {
    const normalized = parseOptionalString(value)

    if (normalized === undefined) {
        return undefined
    }

    if (!ISO_INSTANT.test(normalized) || Number.isNaN(Date.parse(normalized))) {
        return undefined
    }

    return normalized
}

/**
 * Parses an optional integer and restricts it to an inclusive range.
 *
 * @param value - The value to parse
 * @param min - The minimum allowed value
 * @param max - The maximum allowed value
 * @returns The parsed integer if valid, otherwise `undefined`
 */
function parseOptionalIntInRange(
    value: unknown,
    min: number,
    max: number,
): number | undefined {
    if (value === undefined || value === null || value === '') {
        return undefined
    }

    const parsed =
        typeof value === 'number'
            ? value
            : typeof value === 'string' && /^\d+$/.test(value.trim())
              ? Number.parseInt(value.trim(), 10)
              : Number.NaN

    if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
        return undefined
    }

    return parsed
}

/**
 * Parses an optional pagination offset.
 *
 * @returns A nonnegative safe integer, or `undefined` for invalid or absent input.
 */
function parseOptionalOffset(value: unknown): number | undefined {
    return parseOptionalIntInRange(value, 0, Infinity)
}

/**
 * Parses an optional page size within the supported range.
 *
 * @param value - The value to parse
 * @returns An integer from 1 through 100, or `undefined` for invalid or absent values
 */
function parseOptionalLimit(value: unknown): number | undefined {
    return parseOptionalIntInRange(value, 1, 100)
}

/**
 * Validates and normalizes tenant creation data.
 *
 * @param input - The untrusted tenant creation input
 * @returns A normalized tenant input on success, or a validation error
 */
export function validateCreateTenantInput(
    input: unknown
): ValidationResult<CreateTenantInput> {
    if (!hasOnlyKeys(input, CREATE_TENANT_KEYS)) {
        return {success: false, error: 'Invalid create-tenant request.'}
    }

    const record = input
    const name = typeof record.name === 'string' ? record.name.trim() : ''
    const slug = typeof record.slug === 'string' ? record.slug.trim() : ''
    const primaryDomain = parseOptionalString(record.primaryDomain)
    const modulePreset = parseOptionalString(record.modulePreset)
    const adminEmail = parseOptionalString(record.adminEmail)
    const adminName = parseOptionalString(record.adminName)

    if (
        name.length < 1 ||
        name.length > MAX_TENANT_NAME_LENGTH ||
        !SLUG_PATTERN.test(slug)
    ) {
        return {
            success: false,
            error: 'Enter a valid tenant name and slug.',
        }
    }

    if (
        modulePreset !== undefined &&
        !MODULE_PRESET_SET.has(modulePreset)
    ) {
        return {success: false, error: 'Choose a valid module preset.'}
    }

    if (
        adminEmail !== undefined &&
        !isEmail(adminEmail)
    ) {
        return {success: false, error: 'Enter a valid admin email.'}
    }

    if (
        adminName !== undefined &&
        adminName.length > MAX_TENANT_NAME_LENGTH
    ) {
        return {success: false, error: 'Enter a valid admin name.'}
    }

    let normalizedPrimaryDomain: string | undefined
    if (primaryDomain !== undefined) {
        const host = parseTenantHost(primaryDomain)
        if (host === null) {
            return {success: false, error: 'Enter a valid primary domain.'}
        }
        normalizedPrimaryDomain = host
    }

    const data = withoutUndefined<CreateTenantInput>({
        name,
        slug,
        primaryDomain: normalizedPrimaryDomain,
        modulePreset: modulePreset as ModulePresetKey | undefined,
        adminEmail,
        adminName,
    })

    return {success: true, data}
}

function isInvalidStringFilter(value: unknown, isValid: (filter: string) => boolean): boolean {
    if (value === undefined || value === null) {
        return false
    }
    if (typeof value !== 'string') {
        return true
    }
    const filter = parseOptionalString(value)
    return filter !== undefined && !isValid(filter)
}

function isInvalidFilter(value: unknown, parsed: unknown): boolean {
    return value !== undefined && value !== null && value !== '' && parsed === undefined
}

export function validateJobListQuery(
    input: unknown
): ValidationResult<JobListQuery> {
    if (!hasOnlyKeys(input, JOB_LIST_QUERY_KEYS)) {
        return {success: false, error: 'Invalid job list request.'}
    }

    const record = input

    if (isInvalidStringFilter(record.queue, (queue) => queue.length <= MAX_QUEUE_NAME_LENGTH && SAFE_QUEUE_NAME.test(queue))) {
        return {success: false, error: 'Enter a valid queue filter.'}
    }

    if (isInvalidStringFilter(record.status, (status) => JOB_STATUS_SET.has(status))) {
        return {success: false, error: 'Enter a valid status filter.'}
    }

    const updatedAfter = parseOptionalInstant(record.updatedAfter)
    const updatedBefore = parseOptionalInstant(record.updatedBefore)

    if (isInvalidFilter(record.updatedAfter, updatedAfter) || isInvalidFilter(record.updatedBefore, updatedBefore)) {
        return {success: false, error: 'Enter valid updated date filters.'}
    }

    const offset = parseOptionalOffset(record.offset)

    if (isInvalidFilter(record.offset, offset)) {
        return {success: false, error: 'Enter a valid page offset.'}
    }

    const limit = parseOptionalLimit(record.limit)

    if (isInvalidFilter(record.limit, limit)) {
        return {success: false, error: 'Enter a valid page size.'}
    }

    return {
        success: true,
        data: withoutUndefined<JobListQuery>({
            queue: parseOptionalString(record.queue),
            status: parseOptionalString(record.status) as JobStatus | undefined,
            updatedAfter,
            updatedBefore,
            offset,
            limit,
        }),
    }
}
