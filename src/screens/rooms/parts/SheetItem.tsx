// A row of a menu sheet in the controls' standard (M6·h, src/ui/Menu.tsx .srow): a 22 glyph, the
// title and a line under it, 52 high; red when it destroys something (put it last, after a
// MenuSeparator); a fill while pressed and the off ink when it can't be used, never a fade
import { MenuRow } from '../../../ui'
import { Glyph } from './Glyph'
import { useTheme } from '../../../theme/theme'

export function SheetItem({
  icon,
  title,
  subtitle,
  danger,
  disabled,
  onPress
}: {
  icon?: string
  title: string
  subtitle?: string
  danger?: boolean
  disabled?: boolean
  onPress: () => void
}) {
  const theme = useTheme()
  return (
    <MenuRow
      item={{ label: title, hint: subtitle, danger, disabled, run: onPress }}
      icon={
        icon ? (
          <Glyph
            name={icon}
            size={22}
            color={disabled ? theme.btn2InkOff : danger ? theme.danger : theme.text2}
          />
        ) : undefined
      }
    />
  )
}
