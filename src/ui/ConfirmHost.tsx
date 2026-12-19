// The one place confirm() draws its sheet (src/ui/confirm.ts), mounted once over the navigator
import { useEffect, useState } from 'react'
import { ConfirmSheet } from './ConfirmSheet'
import { paragraphs, setConfirmHost, type Ask } from './confirm'

type Asking = Ask & { answer: (yes: boolean) => void }

export function ConfirmHost() {
  const [asking, setAsking] = useState<Asking | null>(null)
  // the last question stays drawn while the sheet slides away
  const [shown, setShown] = useState<Asking | null>(null)
  useEffect(() => {
    setConfirmHost(setAsking)
    return () => setConfirmHost(null)
  }, [])
  useEffect(() => {
    if (asking) setShown(asking)
  }, [asking])
  if (!shown) return null
  return (
    <ConfirmSheet
      visible={asking !== null}
      title={shown.title}
      body={paragraphs(shown.message)}
      warning={shown.warning ?? null}
      check={shown.check ?? null}
      foot={shown.foot ?? null}
      confirmLabel={shown.action}
      cancelLabel={shown.cancel}
      danger={shown.destructive}
      onConfirm={() => shown.answer(true)}
      onClose={() => shown.answer(false)}
    />
  )
}
