// One model on Notes & AI (the desktop's views/settings/notes.js modelPicker card, for a phone): what
// it is for, its size and languages, whether this phone can run it (src/ai/models.ts's verdict, from
// the phone's own memory), whether the disk has room for it, its license; Download, Cancel while it
// comes, Remove once it's here, and a tap on a model that is here picks it. Nothing downloads, and
// nothing is picked, without a tap. The action keeps the width of its longest label (10.8).
import { Pressable, View } from 'react-native'
import { Button, Chip, Icon, T } from '../../../ui'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import type { Model, Verdict } from '../../../ai/models'
import { size } from './sizes'

export type CardState = {
  here: boolean // all of it is on this phone
  inUse: boolean // the one this kind uses now
  coming: boolean // downloading now
  percentage: number | null
  bytes: { downloaded: number; total: number } | null
  waiting: boolean // nothing came for a while: still looking for a source
  failed: string | null // why its last download didn't come
  verdict: Verdict
  disk: { ok: boolean; needs: number; free: number | null }
  recommended: boolean
  busy: boolean // another model of the kind is downloading
}

const VERDICTS: Record<Verdict, string> = {
  runs: 'Runs well on this phone',
  fits: 'Should run on this phone: its memory has room for it',
  heavy: 'Needs more memory than this phone has',
  closed: 'Capy closed while it loaded on this phone',
  // 0.0.4 item 18: never "should run" next to a lighter one that closed Capy
  bigger: 'Heavier than a model that closed Capy on this phone',
  unknown: 'Capy can’t read this phone’s memory'
}

export function verdictText(verdict: Verdict) {
  return t(VERDICTS[verdict])
}

export function ModelCard({
  model,
  state,
  onPick,
  onDownload,
  onCancel,
  onRemove
}: {
  model: Model
  state: CardState
  onPick: () => void
  onDownload: () => void
  onCancel: () => void
  onRemove: () => void
}) {
  const theme = useTheme()
  const good = state.verdict === 'runs' || state.verdict === 'fits'
  const warn = state.verdict === 'heavy' || state.verdict === 'closed' || state.verdict === 'bigger'
  const labels = ['Download', 'Try again', 'Cancel', 'Remove']
  const action = state.coming ? (
    <Button small icon='x' said='Cancel' also={labels} label={t('Cancel')} onPress={onCancel} />
  ) : state.here ? (
    <Button
      small
      kind='quiet'
      icon='trash'
      said='Remove'
      also={labels}
      label={t('Remove')}
      accessibilityLabel={t('Remove {model}', { model: model.name })}
      onPress={onRemove}
    />
  ) : (
    <Button
      small
      kind='primary'
      icon='download'
      said={state.failed ? 'Try again' : 'Download'}
      also={labels}
      label={state.failed ? t('Try again') : t('Download')}
      accessibilityLabel={t('Download {model}', { model: model.name })}
      disabled={state.busy || !state.disk.ok}
      onPress={onDownload}
    />
  )
  const percent = Math.floor(state.percentage || 0)
  return (
    <Pressable
      accessibilityRole='radio'
      accessibilityState={{ checked: state.inUse, disabled: !state.here }}
      accessibilityLabel={model.name + ', ' + t(model.label)}
      onPress={state.here ? onPick : undefined}
      style={({ pressed }) => ({
        marginHorizontal: 16,
        marginTop: 10,
        padding: 14,
        borderRadius: 16,
        borderWidth: state.inUse ? 2 : 1,
        borderColor: state.inUse ? theme.accent : theme.border,
        backgroundColor: pressed && state.here ? theme.rowPressed : theme.surface,
        gap: 6
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View
          style={{
            width: 18,
            height: 18,
            borderRadius: 9,
            borderWidth: 2,
            borderColor: state.inUse ? theme.accent : theme.borderMuted,
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          {state.inUse ? (
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />
          ) : null}
        </View>
        <T size={16} weight={700} style={{ flexShrink: 1 }} numberOfLines={2}>
          {model.name}
        </T>
        <View style={{ flex: 1 }} />
        <T size={12.5} mono muted>
          {size(model.size)}
        </T>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <T size={13} muted>
          {t(model.label)}
        </T>
        {state.recommended ? (
          <Chip small kind='accent' icon='check' label={t('Recommended for this phone')} />
        ) : null}
      </View>
      <T size={13.5} color={theme.text2}>
        {t(model.note)}
      </T>
      <T size={12.5} muted>
        {t(model.tongues)}
      </T>
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
        <Icon
          name={good ? 'check' : warn ? 'warn' : 'info'}
          size={15}
          color={good ? theme.success : warn ? theme.warning : theme.text3}
        />
        <T
          size={12.5}
          color={good ? theme.success : warn ? theme.warning : theme.text3}
          style={{ flex: 1 }}
          accessibilityLiveRegion='polite'
        >
          {verdictText(state.verdict)}
        </T>
      </View>
      {!state.here && !state.disk.ok ? (
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
          <Icon name='warn' size={15} color={theme.warning} />
          <T size={12.5} color={theme.warning} style={{ flex: 1 }}>
            {t('Needs {size} free; {free} free on this phone', {
              size: size(state.disk.needs),
              free: size(state.disk.free ?? 0)
            })}
          </T>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 }}>
        <View style={{ flex: 1, gap: 4 }}>
          {state.coming ? (
            <>
              <View
                style={{
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: theme.surface2,
                  overflow: 'hidden'
                }}
                accessibilityRole='progressbar'
                accessibilityValue={{ min: 0, max: 100, now: percent }}
              >
                <View style={{ width: `${percent}%`, height: 6, backgroundColor: theme.accent }} />
              </View>
              <T size={12} mono muted numberOfLines={1}>
                {state.waiting
                  ? t("Still looking for the model's source…")
                  : state.bytes
                    ? t('{done} of {size}', {
                        done: size(state.bytes.downloaded),
                        size: size(state.bytes.total)
                      })
                    : t('{percent}% of {size}', { percent, size: size(model.size) })}
              </T>
            </>
          ) : state.here ? (
            <T size={12.5} color={theme.success}>
              {state.inUse ? t('Downloaded · in use') : t('Downloaded · tap to use it')}
            </T>
          ) : state.failed ? (
            <T size={12.5} color={theme.danger} numberOfLines={3}>
              {t("Couldn't download it: {reason}", { reason: t(state.failed) })}
            </T>
          ) : (
            <T size={12} faint numberOfLines={2}>
              {model.license}
            </T>
          )}
        </View>
        {action}
      </View>
    </Pressable>
  )
}
