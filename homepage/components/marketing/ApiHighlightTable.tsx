import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type {ApiHighlight} from '@/lib/api-docs/highlights'

const METHOD_STYLES: Record<ApiHighlight['method'], string> = {
    GET: style({display: 'inline-flex', borderRadius: 'default', paddingX: 8, paddingY: 2, fontFamily: 'code', fontSize: 'ui-xs', fontWeight: 'bold', color: 'positive-900', backgroundColor: 'positive-subtle'}),
    POST: style({display: 'inline-flex', borderRadius: 'default', paddingX: 8, paddingY: 2, fontFamily: 'code', fontSize: 'ui-xs', fontWeight: 'bold', color: 'informative-900', backgroundColor: 'informative-subtle'}),
    PUT: style({display: 'inline-flex', borderRadius: 'default', paddingX: 8, paddingY: 2, fontFamily: 'code', fontSize: 'ui-xs', fontWeight: 'bold', color: 'notice-900', backgroundColor: 'notice-subtle'}),
    DELETE: style({display: 'inline-flex', borderRadius: 'default', paddingX: 8, paddingY: 2, fontFamily: 'code', fontSize: 'ui-xs', fontWeight: 'bold', color: 'negative-900', backgroundColor: 'negative-subtle'}),
}

export default function ApiHighlightTable({
    highlights,
    labels,
}: {
    highlights: readonly ApiHighlight[]
    labels: {method: string; path: string; description: string}
}): React.JSX.Element {
    return (
        <div className={style({overflowX: 'auto', borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300'})}>
            <table className={style({width: 'full', minWidth: 576, textAlign: 'start', fontSize: 'body-sm'}) + ' dw-api-table'}>
                <thead className={style({borderBottomWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'neutral-subtle', fontSize: 'ui-xs', textTransform: 'uppercase', color: 'neutral-subdued'})}>
                    <tr>
                        <th className={style({paddingX: 16, paddingY: 12, fontWeight: 'bold'})} scope="col">
                            {labels.method}
                        </th>
                        <th className={style({paddingX: 16, paddingY: 12, fontWeight: 'bold'})} scope="col">
                            {labels.path}
                        </th>
                        <th className="dw-desktop-cell" scope="col">
                            {labels.description}
                        </th>
                    </tr>
                </thead>
                <tbody >
                    {highlights.map((row) => (
                        <tr className={style({verticalAlign: 'top'})} key={`${row.method}-${row.path}`}>
                            <td className={style({paddingX: 16, paddingY: 12})}>
                                <span
                                    className={METHOD_STYLES[row.method]}
                                >
                                    {row.method}
                                </span>
                            </td>
                            <td className={style({paddingX: 16, paddingY: 12, fontFamily: 'code', fontSize: 'ui-xs'})}>
                                {row.path}
                                <p className={style({marginTop: 4, fontSize: 'body-sm', color: 'neutral-subdued', display: {sm: 'none'}})}>
                                    {row.description}
                                </p>
                            </td>
                            <td className="dw-desktop-cell">
                                {row.description}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}
