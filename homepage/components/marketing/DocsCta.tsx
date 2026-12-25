import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import ButtonLink from '@/components/ButtonLink'
import {Card, CardContent} from '@directwerk/ui/components/card'

import type {Dictionary} from '@/lib/i18n/get-dictionary'
import {CONTACT_EMAIL, DOCS_URL} from '@/lib/marketing/constants'

/**
 * Renders a call-to-action card linking to the complete documentation.
 */
export default function DocsCta({
    copy,
}: {
    copy: Dictionary['developers']
}): React.JSX.Element {
    const swaggerUrl = process.env.NEXT_PUBLIC_SWAGGER_URL

    return (
        <Card className={style({overflow: 'hidden', borderColor: 'gray-200'})}>
            <CardContent className={style({display: 'flex', flexDirection: {default: 'column', sm: 'row'}, gap: 16, padding: 24, alignItems: {sm: 'center'}, justifyContent: {sm: 'space-between'}})}>
                <div>
                    <h2 className={style({fontSize: 'body-lg', fontWeight: 'bold'})}>{copy.docsTitle}</h2>
                    <p className={style({marginTop: 8, maxWidth: 576, fontSize: 'body-sm', color: 'neutral-subdued'})}>
                        {copy.docsBody}
                    </p>
                </div>
                <div className={style({display: 'flex', flexShrink: 0, flexWrap: 'wrap', gap: 8})}>
                    <ButtonLink href={DOCS_URL} rel="noopener noreferrer" target="_blank">
                        {copy.docsOpen}
                    </ButtonLink>
                    {swaggerUrl ? (
                        <ButtonLink
                            href={swaggerUrl}
                            rel="noopener noreferrer"
                            target="_blank"
                            variant="outline"
                        >
                            {copy.docsSwagger}
                        </ButtonLink>
                    ) : null}
                    <ButtonLink href={`mailto:${CONTACT_EMAIL}`} variant="outline">
                        {copy.docsIntegrator}
                    </ButtonLink>
                </div>
            </CardContent>
        </Card>
    )
}
