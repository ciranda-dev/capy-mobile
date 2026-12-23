import { useEffect, useState } from 'react'
import { Share, View } from 'react-native'
import * as bus from '../../../worker/bus'
import { contactCard, saveContact } from '../../../store/contacts'
import { copyText, pasteText, saveProblem, sayError } from '../actions'
import { Button, Chip, Input, Sheet, Spinner, T, confirm } from '../../../ui'
import { QrCode, type Qr } from '../../../ui/QrCode'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { FitButton } from './Fit'

type Card = Qr & { link: string }

const CODE = 200

export function AddContactSheet({
  visible,
  onClose,
  onSaved
}: {
  visible: boolean
  onClose: () => void
  onSaved: (key: string) => void
}) {
  const theme = useTheme()
  const [text, setText] = useState('')
  const [asking, setAsking] = useState(false)
  const [problem, setProblem] = useState('')
  const [card, setCard] = useState<Card | null>(null)
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  const [resetting, setResetting] = useState(false)

  useEffect(() => {
    if (!visible || card || failed) return
    contactCard(false).then(
      (reply) => setCard(cardOf(reply)),
      () => setFailed(true)
    )
  }, [visible, card, failed])
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(timer)
  }, [copied])

  const clean = text.trim()
  const ask = async () => {
    if (!clean || asking) return
    setAsking(true)
    setProblem('')
    try {
      const key = await saveContact(clean)
      setText('')
      onSaved(key)
    } catch (err: any) {
      setProblem(t(saveProblem(err)))
    } finally {
      setAsking(false)
    }
  }
  const paste = async () => {
    const pasted = await pasteText()
    if (pasted === null) setProblem(t("Couldn't paste"))
    else setText(pasted)
  }
  const reset = async () => {
    const ok = await confirm({
      title: t('Reset your contact link?'),
      message: t('Your old link and QR code will stop working.'),
      action: t('Reset link'),
      destructive: true,
      alert: true
    })
    if (!ok) return
    setResetting(true)
    try {
      setCard(cardOf(await contactCard(true)))
      setCopied(false)
    } catch (err: any) {
      sayError(err?.message || 'Something went wrong. Try again.')
    } finally {
      setResetting(false)
    }
  }
  const copy = async () => {
    if (!card?.link) return
    if (await copyText(card.link)) setCopied(true)
    else sayError(t("Couldn't copy"))
  }

  return (
    <Sheet visible={visible} onClose={onClose} scroll>
      <View style={{ gap: 12, paddingHorizontal: 4, paddingBottom: 6 }}>
        <T size={20} weight={700} lineHeight={26} accessibilityRole='header'>
          {t('Add contact')}
        </T>
        <Input
          value={text}
          onChangeText={(value) => {
            setText(value)
            setProblem('')
          }}
          placeholder={t('Paste a contact link or key')}
          accessibilityLabel={t('Paste a contact link or key')}
          autoCapitalize='none'
          autoCorrect={false}
          mono
          returnKeyType='send'
          onSubmitEditing={ask}
          hint={problem || null}
          bad={!!problem}
          right={clean ? undefined : <Chip kind='accent' label={t('Paste')} onPress={paste} />}
        />
        <Button
          wide
          kind='primary'
          label={t('Add contact')}
          disabled={!clean}
          busy={asking}
          onPress={ask}
        />
        <T size={17} weight={700} accessibilityRole='header' style={{ marginTop: 12 }}>
          {t('Your contact link')}
        </T>
        <View
          style={{
            alignSelf: 'center',
            padding: 12,
            borderRadius: 20,
            backgroundColor: '#ffffff',
            borderWidth: 1,
            borderColor: theme.borderStrong
          }}
        >
          <View
            style={{ width: CODE, height: CODE, alignItems: 'center', justifyContent: 'center' }}
          >
            {card ? (
              <QrCode qr={card} size={CODE} label={t('QR code of your contact link')} />
            ) : failed ? (
              <View style={{ alignItems: 'center', gap: 10 }}>
                <T size={14} color='#3d4250' align='center'>
                  {t('Couldn’t load your contact link.')}
                </T>
                <Chip kind='accent' label={t('Try again')} onPress={() => setFailed(false)} />
              </View>
            ) : (
              <Spinner size={24} />
            )}
          </View>
        </View>
        {card?.link ? (
          <T
            size={12.5}
            mono
            selectable
            color={theme.text3}
            align='center'
            numberOfLines={2}
            style={{ writingDirection: 'ltr' }}
          >
            {card.link}
          </T>
        ) : null}
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
          <FitButton
            icon={copied ? 'check' : 'copy'}
            variants={[t('Copy link'), t('Copied')]}
            shown={copied ? t('Copied') : t('Copy link')}
            disabled={!card?.link}
            onPress={copy}
          />
          <FitButton
            icon='share'
            variants={[t('Share')]}
            shown={t('Share')}
            disabled={!card?.link}
            onPress={() => {
              if (card?.link) Share.share({ message: card.link }).catch(() => {})
            }}
          />
        </View>
        <Button
          small
          kind='ghost'
          icon='x'
          label={t('Reset link')}
          disabled={!card?.link}
          busy={resetting}
          onPress={reset}
          style={{ alignSelf: 'center' }}
        />
      </View>
    </Sheet>
  )
}

function cardOf(reply: bus.Message): Card {
  return {
    link: typeof reply.link === 'string' ? reply.link : '',
    size: Number(reply.size) || 0,
    rows: Array.isArray(reply.rows) ? reply.rows : []
  }
}
