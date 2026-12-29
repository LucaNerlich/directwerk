import {walkDirectoryPages} from '@directwerk/api/client/paging'
import {listTenantUsers} from '@/lib/api/tenantSettingsApi'
import type {TenantUser} from '@directwerk/api/types'

const EDITOR_PAGE_SIZE = 100

/**
 * Walks the paged tenant-user directory and returns every non-disabled EDITOR.
 * The editor-rights picker must not stop at the first page (#561 review).
 */
export async function listAllTenantEditors(): Promise<TenantUser[]> {
    const users = await walkDirectoryPages(
        (page) => listTenantUsers({page, size: EDITOR_PAGE_SIZE}),
        true,
    )
    return users.filter((user) => user.roles.includes('EDITOR') && user.status !== 'DISABLED')
}
