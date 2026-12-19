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
  hint?: string
  danger?: boolean
  checked?: boolean
  toggle?: boolean
  disabled?: boolean
  run: () => void
}

export function MenuRow({
  item,
  onDone,
  after,
  icon
}: {
  item: MenuItem
  onDone?: () => void
  after?: (run: () => void) => void
  icon?: ReactNode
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

export function MenuSeparator() {
  const theme = useTheme()
  return <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 4 }} />
}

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
  header?: ReactNode
  items: MenuItem[]
  children?: ReactNode
  footer?: ReactNode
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
