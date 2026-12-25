'use client'

import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

const horizontal = style({height: 1, width: 'full', backgroundColor: 'gray-200', flexShrink: 0})
const vertical = style({width: 1, height: 'full', backgroundColor: 'gray-200', flexShrink: 0})

function Separator({orientation = 'horizontal', ..._rest}: {orientation?: 'horizontal' | 'vertical'; className?: string; [key: string]: unknown}): React.JSX.Element {
  return <div aria-orientation={orientation} className={orientation === 'vertical' ? vertical : horizontal} role="separator" />
}

export {Separator}
