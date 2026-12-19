import type { ComponentProps } from 'react'
import { t } from '../i18n'
import { T } from './Text'

export function aiNoticeText() {
  return t('An AI wrote this and can make mistakes.')
}

export function AiNotice(props: ComponentProps<typeof T>) {
  return (
    <T size={11.5} faint {...props}>
      {aiNoticeText()}
    </T>
  )
}
