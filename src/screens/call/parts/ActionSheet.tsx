import type { ReactNode } from 'react'
import { MenuSheet, type MenuItem } from '../../../ui'

export type Action = MenuItem

export function ActionSheet({
  visible,
  onClose,
  title,
  actions,
  children
}: {
  visible: boolean
  onClose: () => void
  title?: string
  actions: Action[]
  children?: ReactNode
}) {
  return (
    <MenuSheet visible={visible} onClose={onClose} title={title} items={actions}>
      {children}
    </MenuSheet>
  )
}
