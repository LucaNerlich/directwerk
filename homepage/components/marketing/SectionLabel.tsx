import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
export default function SectionLabel({
    children,
}: {
    children: React.ReactNode
}): React.JSX.Element {
    return (
        <p className={style({fontSize: 'ui-xs', fontWeight: 'bold', textTransform: 'uppercase', color: 'neutral-subdued'})}>
            {children}
        </p>
    )
}
