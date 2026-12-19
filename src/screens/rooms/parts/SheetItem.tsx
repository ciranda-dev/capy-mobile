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
