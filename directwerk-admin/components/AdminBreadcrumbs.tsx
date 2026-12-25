'use client'

import {Breadcrumb, Breadcrumbs} from '@react-spectrum/s2/Breadcrumbs'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

export interface AdminCrumb {
    label: string
    href?: string
}

/**
 * English breadcrumb trail for admin detail pages. Keeps the tenant/job
 * hierarchy visible and gives keyboard and small-screen users a way back
 * without relying on raw "←" links.
 */
export default function AdminBreadcrumbs({
    items,
}: {
    items: readonly AdminCrumb[]
}): React.JSX.Element {
    const crumbs = items.map((item, index) => ({
        id: `${item.label}-${index}`,
        label: item.label,
        href: item.href,
    }))
    return (
        <nav aria-label="Breadcrumb">
            <Breadcrumbs>
                {crumbs.map((item, index) => (
                    <Breadcrumb
                        href={index === crumbs.length - 1 ? undefined : item.href}
                        key={item.id}
                    >
                        {item.label}
                    </Breadcrumb>
                ))}
            </Breadcrumbs>
        </nav>
    )
}
