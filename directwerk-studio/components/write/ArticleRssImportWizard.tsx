'use client'

import RssImportWizardShared from '@/components/publication/rss-import/RssImportWizardShared'
import {useArticleRssImportAdapter} from '@/components/publication/rss-import/useArticleRssImportAdapter'

export default function ArticleRssImportWizard(): React.JSX.Element {
    return <RssImportWizardShared useAdapter={useArticleRssImportAdapter} />
}
