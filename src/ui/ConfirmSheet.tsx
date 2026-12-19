// The dialog as a bottom sheet, in the controls' standard (16.7, the phone's M6·d/e; the desktop's
// settings/dialog.js): the title is the question, its lines say what truly happens, the warm
// warning box, an optional box to tick before the act turns on, then Cancel (quiet, the way out,
// first) and the act (danger: a tonal red block; else the primary), equal widths, and a footnote
// under them. Three or four answers stack (M8·b): the primary first, then the others, the way out
// last. While its tick is on, a tap on the dim doesn't close it (a slip doesn't lose the reading).
// A one-line yes/no keeps the platform's alert (src/ui/confirm.ts, M6·f/g).
import { useEffect, useState, type ReactNode } from 'react'
import { View } from 'react-native'
import { useTheme } from '../theme/theme'
import { t } from '../i18n'
import { T } from './Text'
import { Button, type ButtonKind } from './Button'
import { Sheet } from './Chrome'
import { CheckRow } from './Check'

// gated: this answer waits for the tick (the act a stacked sheet guards with its box, 0.0.4)
export type SheetAnswer = { label: string; kind?: ButtonKind; gated?: boolean; onPress: () => void }

export function ConfirmSheet({
  visible,
  title,
  body = [],
  warning,
  check,
  confirmLabel,
  danger,
  busy,
  disabled,
  foot,
  children,
  cancelLabel,
  stack,
  onConfirm,
  onClose
}: {
  visible: boolean
  title: string
  body?: string[]
  warning?: string | null
  check?: string | null
  confirmLabel?: string
  danger?: boolean
  busy?: boolean
  disabled?: boolean
  foot?: string | null // the small print under the actions
  children?: ReactNode // between the lines and the actions
  cancelLabel?: string
  stack?: SheetAnswer[] // three or four answers, stacked, Cancel after them
  onConfirm?: () => void
  onClose: () => void
}) {
  const theme = useTheme()
  const [ticked, setTicked] = useState(false)
  useEffect(() => {
    if (!visible) setTicked(false)
  }, [visible])
  return (
    <Sheet
      visible={visible}
      onClose={busy ? () => {} : onClose}
      scroll
      scrimCloses={!ticked && !busy}
    >
      <View style={{ gap: 10, paddingHorizontal: 4, paddingBottom: 6 }}>
        <T size={20} weight={700} lineHeight={26} accessibilityRole='header'>
          {title}
        </T>
        {body.map((line, i) => (
          <T key={i} size={14.5} color={theme.text2} lineHeight={20}>
            {line}
          </T>
        ))}
        {warning ? <Warning text={warning} /> : null}
        {children}
        {check ? <CheckRow label={check} value={ticked} onChange={setTicked} /> : null}
        {stack ? (
          <View style={{ gap: 8, marginTop: 8 }}>
            {stack.map((answer) => (
              <Button
                key={answer.label}
                label={answer.label}
                kind={answer.kind ?? 'default'}
                wide
                disabled={busy || (answer.gated && check ? !ticked : false)}
                onPress={answer.onPress}
              />
            ))}
            <Button label={cancelLabel ?? t('Cancel')} kind='quiet' wide onPress={onClose} />
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
            <Button
              label={cancelLabel ?? t('Cancel')}
              kind='quiet'
              // busy: the act is under way, and nothing in the sheet answers until it is over
              disabled={busy}
              onPress={onClose}
              shrink
              style={{ flex: 1 }}
            />
            <Button
              label={confirmLabel ?? t('OK')}
              kind={danger ? 'danger' : 'primary'}
              disabled={disabled || (check ? !ticked : false)}
              busy={busy}
              onPress={() => onConfirm?.()}
              shrink
              style={{ flex: 1 }}
            />
          </View>
        )}
        {foot ? (
          <T size={12} color={theme.text4} lineHeight={17} style={{ marginTop: 2 }}>
            {foot}
          </T>
        ) : null}
      </View>
    </Sheet>
  )
}

// .warn: the warm box with its round "!" mark
export function Warning({ text }: { text: string }) {
  const theme = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 10,
        padding: 12,
        borderRadius: 12,
        backgroundColor: theme.warningSoft,
        marginTop: 4
      }}
    >
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 10,
          backgroundColor: theme.warning,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <T size={13} weight={800} color={theme.warningSoft} lineHeight={16}>
          !
        </T>
      </View>
      <T size={14} weight={500} color={theme.warning} style={{ flex: 1 }} lineHeight={19}>
        {text}
      </T>
    </View>
  )
}
