// A menu as a sheet of rows, the controls' standard on touch (1.0.12, 16.7; the phone's M6·h):
// 52 high rows (a 22 icon, the label 16/500, an optional 13 line), the one in use
// lit with a check, a switch at the end where the row toggles, the danger rows last after a
// separator, Cancel quiet at the bottom. Pressed is a fill (rowPressed), never a fade; a row that
// can't be used now is recoloured to the off ink and says why in its line. In a MenuSheet a row's
// action runs once the sheet is gone from the screen (as iOS's own action sheets do), so the
// picker, sheet or screen it opens never meets the menu still sliding away (present.ts).
import { useRef, type ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import { useTheme } from '../theme/theme'
import { t } from '../i18n'
import { T } from './Text'
import { Icon } from './Icon'
import { Button } from './Button'
import { Sheet } from './Chrome'
import { Switch } from './List'
import { useDevPress } from '../dev/press'

export type MenuItem = {
  label: string
  icon?: string
  hint?: string // the line under the label
  danger?: boolean // what destroys or removes: red, after the separator
  checked?: boolean // the one in use, in a choice sheet
  toggle?: boolean // a switch at the end; the sheet stays open
  disabled?: boolean
  run: () => void
}

// .srow
export function MenuRow({
  item,
  onDone,
  after,
  icon
}: {
  item: MenuItem
  onDone?: () => void // closes the sheet first (not for a toggle)
  after?: (run: () => void) => void // closes the sheet, then runs the row once it's gone
  icon?: ReactNode // in place of the glyph (an avatar, a room's picture)
}) {
  const theme = useTheme()
  const off = !!item.disabled
  const ink = off ? theme.btn2InkOff : item.danger ? theme.danger : theme.text
  const press = () => {
    if (item.toggle === undefined && after) return after(item.run)
    if (item.toggle === undefined) onDone?.()
    item.run()
  }
  useDevPress(item.label, off ? null : press)
  return (
    <Pressable
      accessibilityRole={item.toggle !== undefined ? 'switch' : 'button'}
      accessibilityLabel={item.hint ? `${item.label}, ${item.hint}` : item.label}
      accessibilityState={{
        disabled: off,
        ...(item.toggle !== undefined ? { checked: item.toggle } : {}),
        ...(item.checked !== undefined ? { selected: item.checked } : {})
      }}
      disabled={off}
      onPress={press}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 52,
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: theme.android ? 16 : 12,
        backgroundColor: pressed
          ? theme.rowPressed
          : item.checked
            ? theme.surfaceSelected
            : 'transparent'
      })}
    >
      {icon ??
        (item.icon ? (
          <Icon
            name={item.icon}
            size={22}
            color={off ? theme.btn2InkOff : item.danger ? theme.danger : theme.text2}
          />
        ) : null)}
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <T size={16} weight={500} color={ink}>
          {item.label}
        </T>
        {item.hint ? (
          <T size={13} color={off ? theme.btn2InkOff : theme.text3}>
            {item.hint}
          </T>
        ) : null}
      </View>
      {item.checked ? <Icon name='check' size={20} color={theme.accent} /> : null}
      {item.toggle !== undefined ? (
        <Switch
          value={item.toggle}
          onValueChange={() => item.run()}
          label={item.label}
          disabled={off}
        />
      ) : null}
    </Pressable>
  )
}

// .sheet__sep
export function MenuSeparator() {
  const theme = useTheme()
  return <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 4 }} />
}

// Cancel at a menu's foot: quiet, the whole width (the dim, a swipe down and Back do the same)
export function MenuCancel({ onPress, label }: { onPress: () => void; label?: string }) {
  return (
    <Button
      label={label ?? t('Cancel')}
      kind='quiet'
      wide
      onPress={onPress}
      style={{ marginTop: 6 }}
    />
  )
}

// The rows of a menu in the standard's order: everything else, then the danger rows apart
export function MenuRows({
  items,
  onDone,
  after
}: {
  items: MenuItem[]
  onDone?: () => void
  after?: (run: () => void) => void
}) {
  const plain = items.filter((item) => !item.danger)
  const danger = items.filter((item) => item.danger)
  return (
    <View>
      {plain.map((item, i) => (
        <MenuRow key={item.label + i} item={item} onDone={onDone} after={after} />
      ))}
      {plain.length > 0 && danger.length > 0 ? <MenuSeparator /> : null}
      {danger.map((item, i) => (
        <MenuRow key={item.label + i} item={item} onDone={onDone} after={after} />
      ))}
    </View>
  )
}

// A menu's picked row, kept until its sheet is gone (the Sheet's onClosed), then run
export function useAfterClose(onClose: () => void) {
  const queued = useRef<(() => void) | null>(null)
  return {
    after: (run: () => void) => {
      queued.current = run
      onClose()
    },
    onClosed: () => {
      const run = queued.current
      queued.current = null
      run?.()
    }
  }
}

export function MenuSheet({
  visible,
  onClose,
  title,
  header,
  items,
  children,
  footer,
  cancel = true
}: {
  visible: boolean
  onClose: () => void
  title?: string
  header?: ReactNode // in the title's place (a room's picture and name)
  items: MenuItem[]
  children?: ReactNode // between the title and the rows
  footer?: ReactNode // between the rows and Cancel
  cancel?: boolean
}) {
  const picked = useAfterClose(onClose)
  return (
    <Sheet visible={visible} onClose={onClose} onClosed={picked.onClosed} scroll>
      {title ? (
        <T
          size={20}
          weight={700}
          lineHeight={26}
          style={{ paddingHorizontal: 4, paddingBottom: 8 }}
          accessibilityRole='header'
        >
          {title}
        </T>
      ) : null}
      {header}
      {children}
      <MenuRows items={items} after={picked.after} />
      {footer}
      {cancel ? <MenuCancel onPress={onClose} /> : null}
    </Sheet>
  )
}
