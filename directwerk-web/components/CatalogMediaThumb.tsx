import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import Image from 'next/image'

import {isAllowedFeedUrl} from '@directwerk/api/validation/primitives'

/**
 * Square catalog / detail artwork. Only renders https (or loopback http) URLs.
 */
export default function CatalogMediaThumb({
    src,
    alt,
    size = 'sm',
    priority = false,
}: {
    src: string | null | undefined
    alt: string
    /** `side` = compact fixed cover for catalog featured heroes (copy | image). */
    size?: 'sm' | 'md' | 'lg' | 'side'
    priority?: boolean
}): React.JSX.Element | null {
    if (src == null || !isAllowedFeedUrl(src)) {
        return null
    }

    const pixels =
        size === 'lg' ? 320 : size === 'md' ? 240 : size === 'side' ? 160 : 64
    return (
        <Image
            alt={alt}
            className={
                size === 'lg'
                    ? style({aspectRatio: 'square', width: 'full', maxWidth: 320, borderRadius: 'xl', objectFit: 'cover'})
                    : size === 'md'
                      ? style({aspectRatio: 'square', width: 'full', borderRadius: 'lg', objectFit: 'cover'})
                      : size === 'side'
                        ? style({size: {default: 144, sm: 160}, flexShrink: 0, borderRadius: 'xl', objectFit: 'cover'})
                        : style({size: 56, flexShrink: 0, borderRadius: 'lg', objectFit: 'cover'})
            }
            height={pixels}
            preload={priority}
            sizes={
                size === 'lg'
                    ? '(max-width: 640px) 80vw, 320px'
                    : size === 'md'
                      ? '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw'
                      : size === 'side'
                        ? '(max-width: 640px) 144px, 160px'
                        : '56px'
            }
            src={src}
            width={pixels}
        />
    )
}
