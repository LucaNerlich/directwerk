'use client'
import LocaleButtonLink from '@/components/i18n/LocaleButtonLink'
import {LinkButton} from '@react-spectrum/s2/LinkButton'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {useDictionary} from '@/components/i18n/LocaleProvider'
import type {SetupStep} from '@/lib/studio/setupStep'

import {Badge} from '@directwerk/ui/components/badge'
import {Button} from '@directwerk/ui/components/button'
import SectionHeader from '@directwerk/ui/components/section-header'

export default function SetupChecklist({
    id,
    title,
    description,
    steps,
    activatePrimary,
    collapsedSummary,
    onExpand,
    collapsed = false,
    actions,
}: {
    id: string
    title: string
    description: string
    steps: SetupStep[]
    activatePrimary: boolean
    collapsed?: boolean
    collapsedSummary?: string
    onExpand?: () => void
    actions?: React.ReactNode
}): React.JSX.Element {
    const dict = useDictionary()
    const doneCount = steps.filter((step) => step.done).length

    if (collapsed && collapsedSummary !== undefined) {
        return (
            <section
                aria-labelledby={id}
                className={style({display: 'flex', flexDirection: {default: 'column', sm: 'row'}, gap: 12, borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'layer-1', padding: 16, alignItems: {sm: 'center'}, justifyContent: {sm: 'space-between'}})}
                data-dw-surface="panel"
            >
                <div className={style({minWidth: 0})}>
                    <p className={style({fontWeight: 'medium'})} id={id}>
                        {collapsedSummary}
                    </p>
                    <p className={style({marginTop: 4, fontSize: 'body-sm', color: 'neutral-subdued'})}>
                        {dict.shell.home.setup.progressLabel
                            .replace('{done}', String(doneCount))
                            .replace('{total}', String(steps.length))}
                    </p>
                </div>
                <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8})}>
                    {actions}
                    {onExpand !== undefined ? (
                        <Button onClick={onExpand} size="sm" type="button" variant="outline">
                            {dict.shell.home.setup.showSteps}
                        </Button>
                    ) : null}
                </div>
            </section>
        )
    }

    return (
        <section aria-labelledby={id} className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
            <div className={style({display: 'flex', flexDirection: {default: 'column', sm: 'row'}, gap: 12, alignItems: {sm: 'start'}, justifyContent: {sm: 'space-between'}})}>
                <SectionHeader description={description} id={id} title={title} />
                {actions}
            </div>
            <ol className={style({display: 'grid', gap: 12})}>
                {steps.map((step) => {
                    const buttonVariant =
                        step.primary === true && activatePrimary
                            ? 'default'
                            : step.done
                              ? 'outline'
                              : 'secondary'
                    const action =
                        step.external === true ? (
                            <LinkButton
                                fillStyle={buttonVariant === 'outline' ? 'outline' : undefined}
                                href={step.href}
                                rel="noopener noreferrer"
                                                    size="S"
                                target="_blank"
                                variant={buttonVariant === 'outline' ? 'secondary' : buttonVariant === 'secondary' ? 'secondary' : 'primary'}
                            >
                                {step.actionLabel}
                            </LinkButton>
                        ) : (
                            <LocaleButtonLink size="sm" variant={buttonVariant} href={step.href}>
                                {step.actionLabel}
                            </LocaleButtonLink>
                        )

                    return (
                        <li
                            key={step.id}
                            className={style({display: 'flex', flexDirection: {default: 'column', sm: 'row'}, gap: 12, borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'layer-1', padding: 16, alignItems: {sm: 'center'}, justifyContent: {sm: 'space-between'}})}
                            data-dw-surface="panel"
                        >
                            <div className={style({minWidth: 0})}>
                                <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8})}>
                                    <p className={style({fontWeight: 'medium'})}>{step.title}</p>
                                    <Badge variant={step.done ? 'secondary' : 'outline'}>
                                        {step.done ? dict.common.done : dict.common.openStep}
                                    </Badge>
                                </div>
                                <p className={style({marginTop: 4, fontSize: 'body-sm', color: 'neutral-subdued'})}>
                                    {step.description}
                                </p>
                            </div>
                            {action}
                        </li>
                    )
                })}
            </ol>
        </section>
    )
}
