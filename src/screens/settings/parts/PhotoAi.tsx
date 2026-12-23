import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Image, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { Button, Chip, Icon, Input, T } from '../../../ui'
import { ConfirmSheet } from '../../../ui/ConfirmSheet'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import * as ai from '../../../ai'
import { MAX_INSTRUCTION, STYLES, nextDownload, sayOf } from '../../../ai/photo'
import type { Download, PhotoFit, Style } from '../../../ai/photo'
import type { Counts } from '../../../ai/worklet'
import type { Frame } from '../../../ai/client'
import type { Photo } from '../../../lib/photo'
import { size } from './sizes'

export function fitText(fit: PhotoFit) {
  if (fit.verdict === 'checking') return t('Checking whether this phone can run it…')
  if (fit.verdict === 'fits') {
    return t('Turn your photo into a cartoon, a painting or what you say, on this phone.')
  }
  if (fit.verdict === 'too-large') {
    return fit.need !== null && fit.free !== null
      ? t('Not on this phone: it needs about {need} of memory, {free} free.', {
          need: size(fit.need),
          free: size(fit.free)
        })
      : t('Not on this phone: it needs more memory than it has free.')
  }
  return t('Capy couldn’t check whether this phone can run it.')
}

export function PhotoAiSheet({
  visible,
  photo,
  fit,
  onUse,
  onClose
}: {
  visible: boolean
  photo: string
  fit: PhotoFit
  onUse: (photo: Photo) => void
  onClose: () => void
}) {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const [typed, setTyped] = useState('')
  const [style, setStyle] = useState<Style | null>(null)
  const [made, setMade] = useState<Photo | null>(null)
  const [busy, setBusy] = useState(false)
  const [download, setDownload] = useState<Download | null>(null)
  const [step, setStep] = useState<Counts | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [here, setHere] = useState(fit.cached)
  const [removing, setRemoving] = useState(false)
  useEffect(() => setHere(fit.cached), [fit.cached])
  const job = useRef<{ cancel: () => void } | null>(null)
  useEffect(() => () => job.current?.cancel(), [])

  useEffect(() => {
    if (!visible) {
      job.current?.cancel()
      job.current = null
      setBusy(false)
      setTyped('')
      setStyle(null)
      setMade(null)
      setProblem(null)
      setDownload(null)
      setStep(null)
    }
  }, [visible])

  async function run() {
    if (job.current) return
    const said = sayOf(typed, style, style ? t(style.label) : '')
    if (!said) {
      setProblem(t('Pick a style or say how to change it.'))
      return
    }
    setBusy(true)
    setProblem(null)
    setStep(null)
    setDownload(null)
    const onDownload = (frame: Frame) =>
      setDownload((before) => nextDownload(before, frame, fit.size))
    const edit = ai.editPhoto(photo.slice(photo.indexOf(',') + 1), said, {
      onStep: (counts) => {
        setDownload(null)
        setStep(counts)
      },
      onDownload
    })
    job.current = edit
    try {
      const answer = await edit.promise
      if (job.current !== edit) return
      if (typeof answer.photo !== 'string') throw new Error('Something went wrong. Try again.')
      setMade({ url: 'data:image/webp;base64,' + answer.photo, base64: answer.photo })
      setHere(true)
    } catch (err: any) {
      if (job.current !== edit) return
      if (err?.noRoom) setProblem(t('Not on this phone: it needs more memory than it has free.'))
      else if (!err?.cancelled) {
        setProblem(t(String(err?.message || 'Something went wrong. Try again.')))
      }
    } finally {
      if (job.current === edit) {
        job.current = null
        setBusy(false)
        setDownload(null)
        setStep(null)
      }
    }
  }

  async function forget() {
    setProblem(null)
    setRemoving(true)
    try {
      await ai.removePhotoModel()
      setHere(false)
    } catch (err: any) {
      setProblem(t(String(err?.message || 'Something went wrong. Try again.')))
    } finally {
      setRemoving(false)
    }
  }

  let line: string | null = null
  if (download?.waiting) line = t("Still looking for the model's source…")
  else if (download) {
    line =
      download.downloaded > 0
        ? t('Downloading · {done} of {size}', {
            done: size(download.downloaded),
            size: size(download.total)
          })
        : t('Downloading · {percent}% of {size}', {
            percent: Math.floor(download.percentage),
            size: size(download.total)
          })
  } else if (busy) {
    line = step
      ? t('Making it · step {step} of {total}', { step: step.done, total: step.total })
      : t('Making it…')
  } else if (!here && fit.size) {
    line = t('The first time, Capy downloads the model once: {size}.', { size: size(fit.size) })
  }
  const square = { width: '100%' as const, aspectRatio: 1, borderRadius: 14 }

  return (
    <ConfirmSheet
      visible={visible}
      title={t('Edit your photo with AI')}
      body={[
        t(
          'It runs on this phone. Only the photo you choose with Use this photo goes to your rooms.'
        )
      ]}
      busy={removing}
      onClose={onClose}
      stack={
        made
          ? [
              {
                label: t('Use this photo'),
                kind: 'primary',
                onPress: () => {
                  onUse(made)
                  onClose()
                }
              },
              { label: t('Try again'), onPress: run }
            ]
          : [{ label: t('Make it'), kind: 'primary', onPress: run }]
      }
    >
      <View style={{ flexDirection: 'row', gap: 12, marginTop: 4 }}>
        <Side label={t('Now')}>
          <Image source={{ uri: photo }} style={square} accessibilityLabel={t('Your photo now')} />
        </Side>
        <Side label={t('New|photo')}>
          {made ? (
            <Image
              source={{ uri: made.url }}
              style={square}
              accessibilityLabel={t('Your new photo')}
            />
          ) : (
            <View
              style={[
                square,
                {
                  backgroundColor: theme.surface2,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: busy ? 0.6 : 1
                }
              ]}
            >
              <Icon name='ai' size={28} color={theme.text4} />
            </View>
          )}
        </Side>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {STYLES.map((each) => (
          <Chip
            key={each.label}
            label={t(each.label)}
            kind={style === each && typed === t(each.label) ? 'accent' : undefined}
            onPress={
              busy
                ? undefined
                : () => {
                    setStyle(each)
                    setTyped(t(each.label))
                    setProblem(null)
                  }
            }
          />
        ))}
      </View>
      <Input
        value={typed}
        onChangeText={(value) => {
          setTyped(value)
          setProblem(null)
        }}
        editable={!busy}
        maxLength={MAX_INSTRUCTION}
        placeholder={t('Or say how, like “a comic book drawing”')}
        accessibilityLabel={t('How to change your photo')}
      />
      <T size={12.5} muted>
        {t(
          'Use only photos of yourself, or of people who agreed. Don’t make sexual images or images that deceive or harass anyone.'
        )}
      </T>
      <T size={12} faint>
        {t(
          'Uses FLUX.2 [klein] 4B by Black Forest Labs and Qwen3 4B, under the Apache License 2.0.'
        )}
      </T>
      {download && !download.waiting ? (
        <View
          style={{
            height: 6,
            borderRadius: 3,
            backgroundColor: theme.surface2,
            overflow: 'hidden'
          }}
          accessibilityRole='progressbar'
          accessibilityValue={{ min: 0, max: 100, now: Math.floor(download.percentage) }}
        >
          <View
            style={{ width: `${download.percentage}%`, height: 6, backgroundColor: theme.accent }}
          />
        </View>
      ) : null}
      {line ? (
        <T size={13} muted accessibilityLiveRegion='polite'>
          {line}
        </T>
      ) : null}
      {problem ? (
        <T size={13} color={theme.danger}>
          {problem}
        </T>
      ) : null}
      {made ? (
        <T
          size={13}
          color={theme.accent}
          accessibilityRole='link'
          onPress={() => {
            onClose()
            navigation.navigate('settings.Report', {
              kind: 'bug',
              happened: t('A picture made with Edit with AI: ')
            })
          }}
        >
          {t('Report a problem with this picture')}
        </T>
      ) : null}
      {here && !busy && fit.size ? (
        <Button
          label={t('Remove the model ({size})', { size: size(fit.size) })}
          kind='quiet'
          small
          busy={removing}
          onPress={forget}
        />
      ) : null}
    </ConfirmSheet>
  )
}

function Side({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 6 }}>
      {children}
      <T size={12} weight={600} muted>
        {label}
      </T>
    </View>
  )
}
