import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import {ButtonLink} from '@directwerk/ui/components/button'

import {PlayIcon} from '@/components/marketing/MarketingIcons'

import type {Dictionary} from '@/lib/i18n/get-dictionary'
import {LIVE_EXAMPLE_URL} from '@/lib/marketing/constants'

const WAVEFORM = [38, 62, 45, 78, 55, 90, 64, 42, 70, 52, 84, 60, 74, 48, 66, 80, 58, 72, 44, 68, 56, 76, 50, 62]

function PlayerMock({copy}: {copy: Dictionary['hero']}): React.JSX.Element {
    return (
        <div className={style({position: 'relative', overflow: 'hidden', borderRadius: 'xl'}) + ' dw-glass'}>
            <div className={style({borderBottomWidth: 1, borderStyle: 'solid', borderColor: 'gray-200', backgroundColor: 'accent', padding: 32, color: 'white'})}>
                <p className={style({font: 'ui-xs', fontWeight: 'bold', textTransform: 'uppercase', opacity: 0.7})}>
                    {copy.playerShow}
                </p>
                <p className={style({marginTop: 32, font: 'heading-2xl', fontWeight: 'bold'})}>
                    {copy.playerEpisode}
                </p>
                <p className={style({marginTop: 8, font: 'body-sm', color: 'white'})}>
                    {copy.playerMeta}
                </p>
            </div>
            <div className={style({display: 'flex', flexDirection: 'column', gap: 24, padding: {default: 24, sm: 32}})}>
                <div className={style({display: 'flex', alignItems: 'center', gap: 16})}>
                    <span
                        aria-hidden="true"
                        className={style({display: 'grid', size: 48, flexShrink: 0, placeItems: 'center', borderRadius: 'full', backgroundColor: 'accent', color: 'white'})}
                    >
                        <PlayIcon />
                    </span>
                    <div
                        aria-hidden="true"
                        className={style({display: 'flex', height: 48, flexGrow: 1, flexBasis: 0, alignItems: 'center', gap: 2})}
                    >
                        {WAVEFORM.map((height, index) => (
                            <span
                                className={style({width: 'full', borderRadius: 'full', backgroundColor: 'accent-subtle'})}
                                key={index}
                                style={{height: `${height}%`, opacity: index < 9 ? 1 : 0.35}}
                            />
                        ))}
                    </div>
                    <span className={style({flexShrink: 0, font: 'ui-xs', fontFamily: 'code', color: 'neutral-subdued'})}>
                        04:12
                    </span>
                </div>
            </div>
        </div>
    )
}

export default function HeroSection({
    copy,
}: {
    copy: Dictionary['hero']
}): React.JSX.Element {
    return (
        <section className="dw-home-hero">
            <div className={style({display: 'grid', alignItems: 'center', gap: 48, gridTemplateColumns: {default: 'auto', lg: '1.1fr 0.9fr'}}) + ' marketing-container'}>
                <div>
                    <p className="dw-hero-brand">Directwerk</p>
                    <p className={style({marginTop: 16, font: 'ui-xs', fontWeight: 'bold', textTransform: 'uppercase', color: 'neutral-subdued'})}>
                        {copy.eyebrow}
                    </p>
                    <h1 className={style({marginTop: 24, maxWidth: 768, textWrap: 'balance', font: {default: 'heading-2xl', sm: 'heading-3xl', lg: 'heading-3xl'}, fontWeight: 'bold'})}>
                        {copy.titleLine1}
                        <br />
                        {copy.titleLine2}
                        <br />
                        {copy.titleLine3}
                    </h1>
                    <p className={style({marginTop: 24, maxWidth: 576, textWrap: 'pretty', font: 'body-lg', color: 'neutral-subdued'})}>
                        {copy.body}
                    </p>
                    <div className={style({marginTop: 32, display: 'flex', flexWrap: 'wrap', gap: 12})}>
                        <ButtonLink href="#features" size="lg">
                            {copy.ctaPrimary}
                        </ButtonLink>
                        <ButtonLink
                            href={LIVE_EXAMPLE_URL}
                            rel="noopener noreferrer"
                            size="lg"
                            target="_blank"
                            variant="outline"
                        >
                            {copy.ctaSecondary}
                        </ButtonLink>
                    </div>
                </div>
                <PlayerMock copy={copy} />
            </div>
        </section>
    )
}
