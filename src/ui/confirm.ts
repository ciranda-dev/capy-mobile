import { Alert } from 'react-native'
import { t } from '../i18n'

export type Ask = {
  title: string
  message?: string
  action: string
  cancel?: string
  destructive?: boolean
  warning?: string
  check?: string
  foot?: string
  alert?: boolean
}

type Asking = Ask & { answer: (yes: boolean) => void }
type Host = (asking: Asking | null) => void

let host: Host | null = null
let open: ((yes: boolean) => void) | null = null

export function setConfirmHost(next: Host | null) {
  host = next
}

export function cancelConfirm() {
  open?.(false)
}

export function confirm(ask: Ask): Promise<boolean> {
  return new Promise((resolve) => {
    if (ask.alert || !host) {
      alertOf(ask, resolve)
      return
    }
    open?.(false)
    let done = false
    const answer = (yes: boolean) => {
      if (done) return
      done = true
      if (open === answer) open = null
      host?.(null)
      resolve(yes)
    }
    open = answer
    host({ ...ask, answer })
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
