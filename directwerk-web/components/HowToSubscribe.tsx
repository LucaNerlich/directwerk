'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {useDictionary} from '@/lib/i18n/LocaleProvider'

/**
 * Steps-only subscribe instructions for podcast and/or article feeds.
 * Feed URLs live in the management sections on `/feeds` — this card does not
 * re-embed them.
 */
interface HowToSubscribeProps {
    /** Show podcast-app setup steps. */
    podcast?: boolean
    /** Show feed-reader setup steps. */
    articles?: boolean
    /** False hides the private-feed promise on RSS-only tenants (#1408). */
    showPrivate?: boolean
    /**
     * When false, render steps without the bordered card wrapper (for nesting
     * inside PrivateFeedOnboarding).
     */
    framed?: boolean
}

function PodcastBlock({showPrivate}: {showPrivate: boolean}): React.JSX.Element {
    const {feeds} = useDictionary()
    return (
        <div className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
            <div className={style({display: 'flex', flexDirection: 'column', gap: 4})}>
                <h2 className={style({fontSize: 'body-lg', fontWeight: 'bold'})}>{feeds.howToPodcastTitle}</h2>
                <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>{feeds.howToPodcastIntro}</p>
            </div>
            <ol className={style({listStyleType: 'decimal', display: 'flex', flexDirection: 'column', gap: 8, paddingStart: 20, fontSize: 'body-sm', color: 'neutral-subdued'})}>
                <li>{feeds.howToPodcastStep1}</li>
                <li>{feeds.howToPodcastStep2}</li>
                <li>
                    {feeds.howToPodcastStep3Before}
                    <strong>{feeds.howToPodcastStep3Strong}</strong>
                    {showPrivate
                        ? feeds.howToPodcastStep3After
                        : feeds.howToPodcastStep3AfterPublic}
                </li>
            </ol>
        </div>
    )
}

function ArticlesBlock(): React.JSX.Element {
    const {feeds} = useDictionary()
    return (
        <div className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
            <div className={style({display: 'flex', flexDirection: 'column', gap: 4})}>
                <h2 className={style({fontSize: 'body-lg', fontWeight: 'bold'})}>{feeds.howToArticlesTitle}</h2>
                <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>{feeds.howToArticlesIntro}</p>
            </div>
            <ol className={style({listStyleType: 'decimal', display: 'flex', flexDirection: 'column', gap: 8, paddingStart: 20, fontSize: 'body-sm', color: 'neutral-subdued'})}>
                <li>{feeds.howToArticlesStep1}</li>
                <li>{feeds.howToArticlesStep2}</li>
                <li>
                    {feeds.howToArticlesStep3Before}
                    <strong>{feeds.howToArticlesStep3Strong}</strong>
                    {feeds.howToArticlesStep3After}
                </li>
            </ol>
        </div>
    )
}

/**
 * Unified subscribe instructions for podcast and article feeds. Renders the
 * podcast block, the articles block, or both in one card — without URLs. Returns
 * `null` when neither feed kind is enabled.
 */
export default function HowToSubscribe({
    podcast = false,
    articles = false,
    framed = true,
    showPrivate = true,
}: HowToSubscribeProps): React.JSX.Element | null {
    if (!podcast && !articles) {
        return null
    }
    const body = (
        <>
            {podcast ? <PodcastBlock showPrivate={showPrivate} /> : null}
            {podcast && articles ? <div aria-hidden="true" className={style({borderTopWidth: 1, borderStyle: 'solid', borderColor: 'gray-300'})} /> : null}
            {articles ? <ArticlesBlock /> : null}
        </>
    )
    if (!framed) {
        return <div className={style({display: 'flex', flexDirection: 'column', gap: 24})}>{body}</div>
    }
    return (
        <section className={style({display: 'flex', flexDirection: 'column', gap: 24, borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'layer-1', padding: 20, boxShadow: 'elevated'})}>
            {body}
        </section>
    )
}
