'use client'

import type {ModuleDescriptor, ModulePresetKey, TenantModuleActivation, TenantModules} from '@directwerk/api/types'
import {
    isModuleCatalog,
    isTenantModules,
} from '@directwerk/api/validation/adminModules'

import {
    deletePlatformData,
    getPlatformData,
    postPlatformData,
} from '@/lib/api/client'

function requireTenantModules(result: TenantModules): TenantModules {
    if (!isTenantModules(result)) {
        throw new Error('Module update failed. Try again later.')
    }
    return result
}

async function listPlatformModules(): Promise<ModuleDescriptor[]> {
    const modules = await getPlatformData<ModuleDescriptor[]>('modules')
    if (!isModuleCatalog(modules)) {
        throw new Error('Could not load modules.')
    }
    return modules
}

async function getTenantModules(tenantId: string): Promise<TenantModules> {
    const modules = await getPlatformData<TenantModules>(`tenants/${tenantId}/modules`)
    if (!isTenantModules(modules)) {
        throw new Error('Could not load modules.')
    }
    return modules
}

export async function loadTenantModulesPanelData(tenantId: string): Promise<{
    catalog: ModuleDescriptor[]
    enabledModules: Set<string>
    activations: TenantModuleActivation[]
}> {
    const [catalog, tenantModules] = await Promise.all([
        listPlatformModules(),
        getTenantModules(tenantId),
    ])
    return {
        catalog,
        enabledModules: new Set(tenantModules.enabledModules),
        activations: tenantModules.activations ?? [],
    }
}

export async function activateTenantModule(
    tenantId: string,
    moduleKey: string,
): Promise<TenantModules> {
    return requireTenantModules(
        await postPlatformData<TenantModules>(
            `tenants/${tenantId}/modules/${moduleKey}/activate`,
            {},
        ),
    )
}

export async function deactivateTenantModule(
    tenantId: string,
    moduleKey: string,
): Promise<TenantModules> {
    return requireTenantModules(
        await deletePlatformData<TenantModules>(
            `tenants/${tenantId}/modules/${moduleKey}`,
        ),
    )
}

export async function applyTenantModulePreset(
    tenantId: string,
    preset: ModulePresetKey,
): Promise<TenantModules> {
    return requireTenantModules(
        await postPlatformData<TenantModules>(
            `tenants/${tenantId}/modules/preset/${preset}`,
            {},
        ),
    )
}
