'use client'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import EmptyState from '@directwerk/ui/components/empty-state'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'

import {useDictionary} from '@/components/i18n/LocaleProvider'
import EmailTemplatesClient from '@/components/settings/EmailTemplatesClient'
import {hasModule} from '@/lib/api/client'
import {useSiteConfig} from '@/lib/site/SiteConfigProvider'

export default function EmailTemplatesPage(): React.JSX.Element {
    const dict = useDictionary()
    const config = useSiteConfig()
    const moduleEnabled = hasModule(config, 'EMAIL_NOTIFY')

    if (!moduleEnabled) {
        return (
            <PageStack>
                <PageHeader
                    description={dict.settings.vorlagenBenachrichtigungenNeuenFolgenBeitrae}
                    eyebrow={dict.nav.verwaltung.settings}
                    title={dict.nav.verwaltung.emailTemplates}
                />
                <EmptyState
                    description={dict.settings.eMailVorlagenModulInaktiv}
                    title={dict.settings.eMailVorlagenNichtVerfuegbar}
                />
            </PageStack>
        )
    }

    return (
        <EmailTemplatesClient
            notice={
                config.emailNotifyAvailable ? undefined : (
                    <Alert>
                        <AlertDescription>
                            {dict.settings.eMailVersandPlattformDeaktiviert}
                        </AlertDescription>
                    </Alert>
                )
            }
        />
    )
}
