import type {Metadata, ResolvingMetadata} from 'next'

type AlternateURLs = NonNullable<Metadata['alternates']>

/**
 * Next.js replaces `alternates` wholesale when a page returns its own, dropping
 * the layout's feed discovery links; carry the parent's `types` forward (#1593).
 */
export async function resolvePageAlternates(
    parent: ResolvingMetadata,
    canonical: string,
    languages: AlternateURLs['languages'],
): Promise<AlternateURLs> {
    const {alternates} = await parent
    return {canonical, languages, types: alternates?.types ?? undefined}
}
