'use client'

import type {PublicationSort, PublishOptions, ScheduleOptions} from '@directwerk/api/types'
import {authenticatedRequest, INVALID_RESPONSE, jsonInit, proxyRequest} from './studioTransport'
import {invalidateStudioOverview} from './studioOverviewCache'


export async function studioGet<T>(
    path: string,
    parser: (value: unknown) => {data: T} | null,
    errorMessage: string,
): Promise<T> {
    return proxyRequest(path, '', undefined, parser, errorMessage)
}


export async function studioMutate<T>(
    path: string,
    init: RequestInit,
    parser: (value: unknown) => {data: T} | null,
    errorMessage: string,
): Promise<T> {
    const result = await proxyRequest(path, '', init, parser, errorMessage)
    invalidateStudioOverview()
    return result
}

/**
 * DELETE helper for endpoints that answer 204 No Content.
 *
 * The BFF proxy forwards 204/205 responses without a JSON body, while every
 * error path stays JSON — so the shared JSON transport reports a successful
 * delete as {@link INVALID_RESPONSE}. Only that exact failure is swallowed;
 * every other error (including the German catalog message for 4xx) propagates.
 */
export async function studioDelete(path: string): Promise<void> {
    try {
        await authenticatedRequest(path, '', {method: 'DELETE'})
    } catch (error) {
        if (
            error instanceof Error &&
            error.message === INVALID_RESPONSE &&
            'status' in error &&
            (error.status === 204 || error.status === 205)
        ) {
            invalidateStudioOverview()
            return
        }
        throw error
    }
    invalidateStudioOverview()
}

export interface PublicationWorkflowApi<T, TCreate, TUpdate> {
    list(page?: {limit?: number; offset?: number; sort?: PublicationSort; summary?: boolean}): Promise<T[]>
    get(id: number): Promise<T>
    create(input: TCreate): Promise<T>
    update(id: number, input: TUpdate): Promise<T>
    publish(id: number, options?: PublishOptions): Promise<T>
    schedule(id: number, options?: ScheduleOptions): Promise<T>
    cancelSchedule(id: number): Promise<T>
    unpublish(id: number): Promise<T>
    archive(id: number): Promise<T>
    unarchive(id: number): Promise<T>
    discardDraft(id: number): Promise<T>
}

export function createPublicationWorkflowApi<T, TCreate extends object, TUpdate extends object>(config: {
    basePath: string
    parseEnvelope: (value: unknown) => {data: T} | null
    parseListEnvelope: (value: unknown) => {data: T[]} | null
    messages: {
        list: string
        detail: string
    }
}): PublicationWorkflowApi<T, TCreate, TUpdate> {
    const {basePath, parseEnvelope, parseListEnvelope, messages} = config

    return {
        list: (page?: {limit?: number; offset?: number; sort?: PublicationSort; summary?: boolean}): Promise<T[]> => {
            const params = new URLSearchParams()
            if (page?.limit !== undefined) {
                params.set('limit', String(page.limit))
            }
            if (page?.offset !== undefined) {
                params.set('offset', String(page.offset))
            }
            if (page?.sort !== undefined) {
                params.set('sort', page.sort)
            }
            if (page?.summary === true) {
                params.set('summary', 'true')
            }
            const query = params.toString()
            return studioGet(
                query.length > 0 ? `${basePath}?${query}` : basePath,
                parseListEnvelope,
                messages.list,
            )
        },
        get: (id: number): Promise<T> =>
            studioGet(`${basePath}/${id}`,  parseEnvelope, messages.detail),
        create: (input: TCreate): Promise<T> =>
            studioMutate(
                basePath,
                jsonInit('POST', input),
                parseEnvelope,
                messages.detail,
            ),
        update: (id: number, input: TUpdate): Promise<T> =>
            studioMutate(
                `${basePath}/${id}`,
                jsonInit('PUT', input),
                parseEnvelope,
                messages.detail,
            ),
        publish: (id: number, options?: PublishOptions): Promise<T> =>
            studioMutate(
                `${basePath}/${id}/publish`,
                jsonInit('POST', {
                    notifySubscribers: options?.notifySubscribers === true,
                    publishedAt: options?.publishedAt,
                }),
                parseEnvelope,
                messages.detail,
            ),
        schedule: (id: number, options?: ScheduleOptions): Promise<T> =>
            studioMutate(
                `${basePath}/${id}/schedule`,
                jsonInit('POST', {
                    scheduledAt: options?.scheduledAt,
                    notifySubscribers: options?.notifySubscribers === true,
                }),
                parseEnvelope,
                messages.detail,
            ),
        cancelSchedule: (id: number): Promise<T> =>
            studioMutate(
                `${basePath}/${id}/cancel-schedule`,
                
                {method: 'POST'},
                parseEnvelope,
                messages.detail,
            ),
        unpublish: (id: number): Promise<T> =>
            studioMutate(
                `${basePath}/${id}/unpublish`,
                
                {method: 'POST'},
                parseEnvelope,
                messages.detail,
            ),
        archive: (id: number): Promise<T> =>
            studioMutate(
                `${basePath}/${id}/archive`,
                
                {method: 'POST'},
                parseEnvelope,
                messages.detail,
            ),
        unarchive: (id: number): Promise<T> =>
            studioMutate(
                `${basePath}/${id}/unarchive`,
                
                {method: 'POST'},
                parseEnvelope,
                messages.detail,
            ),
        discardDraft: (id: number): Promise<T> =>
            studioMutate(
                `${basePath}/${id}/discard-draft`,
                {method: 'POST'},
                parseEnvelope,
                messages.detail,
            ),
    }
}

export {authenticatedRequest, jsonInit, postJson, request} from './studioTransport'
