import {createBrowserTransport} from '@directwerk/api/client/createBrowserTransport'
import {studioCreatorPolicy} from '@directwerk/api/client/policies'
import {getValidAccessToken, refreshAccessToken, clearSessionTokens} from '@/lib/auth/session'
import {getClientTenantHost} from '@directwerk/api/tenant'

const transport = createBrowserTransport({
    policy: studioCreatorPolicy,
    session: {getValidAccessToken, refreshAccessToken},
    clearTokens: clearSessionTokens,
    resolveTenantHost: getClientTenantHost,
    includeProxyRequest: true,
    jsonInitMethods: ['POST', 'PUT'],
})

export const INVALID_RESPONSE: string =
    studioCreatorPolicy.invalidResponseMessage ??
    'Der Server hat eine ungültige Antwort gesendet.'

export const request = transport.request
export const authenticatedRequest = transport.authenticatedRequest
export const postJson = transport.postJson
export const jsonInit = transport.jsonInit
export const proxyRequest = transport.proxyRequest!
