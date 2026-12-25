import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import Image from 'next/image'

import {isAllowedFeedUrl} from '@directwerk/api/validation/primitives'

/**
 * Full-bleed-capable hero artwork that never stretches: the frame keeps a fixed
 * aspect ratio and the image uses `object-cover` with centered positioning.
 */
export default function HomeHeroImage({
    src,
    alt,
    priority = false,
}: {
    src: string
    alt: string
    priority?: boolean
}): React.JSX.Element | null {
    if (!isAllowedFeedUrl(src)) {
        return null
    }

    return (
        <div className={style({position: 'relative', aspectRatio: {default: '4 / 5', sm: '5 / 6'}, width: 'full', overflow: 'hidden', borderRadius: 'xl'}) + ' dw-glass'}>
            <Image
                alt={alt}
                className={'dw-hero-image ' + style({width: 'full', height: 'full', objectFit: 'cover'})}
                fill
                priority={priority}
                sizes="(max-width: 768px) 92vw, 40vw"
                src={src}
            />
        </div>
    )
}
