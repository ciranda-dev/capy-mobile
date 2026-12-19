// A list of actions as a sheet of rows (the controls' standard, M6·h: src/ui/Menu.tsx): the owner's
// menu on a tile, the call's More, the sound route. Each row 52 high at least (a 44/48 target), an
// icon, a check or a switch at its end; the danger rows last after a separator, Cancel at the foot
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
