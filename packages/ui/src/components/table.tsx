'use client'

import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type * as React from 'react'

const tableContainer = style({position: 'relative', width: 'full', overflowX: 'auto'})
const table = style({width: 'full', borderCollapse: 'collapse', font: 'body-sm'})
const header = style({borderBottomWidth: 1, borderStyle: 'solid', borderColor: 'gray-200'})
const body = style({})
const footer = style({borderTopWidth: 1, borderStyle: 'solid', borderColor: 'gray-200'})
const row = style({borderBottomWidth: 1, borderStyle: 'solid', borderColor: 'gray-200'})
const head = style({paddingInline: 8, paddingY: 8, textAlign: 'start', fontWeight: 'bold', color: 'neutral', whiteSpace: 'nowrap'})
const cell = style({padding: 8, verticalAlign: 'middle', whiteSpace: 'nowrap'})
const caption = style({font: 'body-sm', color: 'neutral-subdued', marginTop: 16})

function Table({className, ...props}: React.ComponentProps<'table'>) {
  return (
    <div className={tableContainer}>
      <table className={table + (className ? ` ${className}` : '')} {...props} />
    </div>
  )
}
function TableHeader({className, ...props}: React.ComponentProps<'thead'>) {
  return <thead className={header + (className ? ` ${className}` : '')} {...props} />
}
function TableBody({className, ...props}: React.ComponentProps<'tbody'>) {
  return <tbody className={body + (className ? ` ${className}` : '')} {...props} />
}
function TableFooter({className, ...props}: React.ComponentProps<'tfoot'>) {
  return <tfoot className={footer + (className ? ` ${className}` : '')} {...props} />
}
function TableRow({className, ...props}: React.ComponentProps<'tr'>) {
  return <tr className={row + (className ? ` ${className}` : '')} {...props} />
}
function TableHead({className, ...props}: React.ComponentProps<'th'>) {
  return <th className={head + (className ? ` ${className}` : '')} {...props} />
}
function TableCell({className, ...props}: React.ComponentProps<'td'>) {
  return <td className={cell + (className ? ` ${className}` : '')} {...props} />
}
function TableCaption({className, ...props}: React.ComponentProps<'caption'>) {
  return <caption className={caption + (className ? ` ${className}` : '')} {...props} />
}

export {Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption}
