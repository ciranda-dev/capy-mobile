// The one notice under every text an AI wrote (the desktop's ui/ai-notice.js), the same words on
// every screen: minutes, suggestions, chapters, answers, summaries and translations
import type { ComponentProps } from 'react'
import { t } from '../i18n'
import { T } from './Text'

export function aiNoticeText() {
  return t('An AI wrote this and can make mistakes.')
}

// A small faint line by default; a place passes its own text style
export function AiNotice(props: ComponentProps<typeof T>) {
  return (
    <T size={11.5} faint {...props}>
      {aiNoticeText()}
    </T>
  )
}
