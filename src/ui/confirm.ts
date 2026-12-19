// Confirms (the controls' standard, 16.7; the phone's M6·d–g). A question with lines of what truly
// happens is a bottom sheet (ConfirmHost, mounted once in App.tsx): the title is the question, the
// lines under it, Cancel quiet first and the act last (danger: a tonal red block). A one-line yes/no
// keeps the platform's own alert (`alert: true`: an iOS alert, a Material dialog on Android), as
// "Leave the call? Stay · Leave" does. Resolves true on the act, false on Cancel, the dim or Back.
import { Alert } from 'react-native'
import { t } from '../i18n'

export type Ask = {
  title: string
  message?: string // paragraphs, split on an empty line
  action: string
  cancel?: string
  destructive?: boolean
  warning?: string // the warm box
  check?: string // a box to tick before the act turns on
  foot?: string // the small print under the answers
  alert?: boolean // a one-line yes/no: the system's alert
}

type Asking = Ask & { answer: (yes: boolean) => void }
type Host = (asking: Asking | null) => void

let host: Host | null = null

// ConfirmHost registers itself here while it is mounted
export function setConfirmHost(next: Host | null) {
  host = next
}

export function confirm(ask: Ask): Promise<boolean> {
  return new Promise((resolve) => {
    if (ask.alert || !host) {
      alertOf(ask, resolve)
      return
    }
    let done = false
    host({
      ...ask,
      answer: (yes) => {
        if (done) return
        done = true
        host?.(null)
        resolve(yes)
      }
    })
  })
}

function alertOf(
  { title, message, action, cancel = t('Cancel'), destructive = false }: Ask,
  resolve: (yes: boolean) => void
) {
  Alert.alert(
    title,
    message,
    [
      { text: cancel, style: 'cancel', onPress: () => resolve(false) },
      {
        text: action,
        style: destructive ? 'destructive' : 'default',
        onPress: () => resolve(true)
      }
    ],
    { cancelable: true, onDismiss: () => resolve(false) }
  )
}

export function paragraphs(message?: string) {
  return (message ?? '')
    .split(/\n\s*\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}
