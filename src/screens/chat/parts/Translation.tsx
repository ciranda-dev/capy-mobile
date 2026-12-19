// A message's translation, under its text (1.0.21, the design's translate-message.md §2, §3 and
// §10): a hairline, the translated text drawn as a message is (its code and links as typed, the
// same people lit where their '@name' still is), and a foot with the AI mark, "Translated on this
// phone · from Português" and Show original, which folds it to its foot. In its place while there
// is no translation, the foot says why: working, already in that language, nothing to translate,
// the language not told apart (with Pick it…), the model not on this phone (with Open Settings,
// where it downloads on a tap: nothing downloads from here), or what went wrong (with Try again).
// It was made on this phone and is kept in its memory only (lib/translate.ts).
import { useEffect, useRef } from 'react'
import { ActivityIndicator, Pressable, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import type { Room } from '../../../store/rooms'
import * as ai from '../../../ai'
import { labelOf } from '../../../ai/captions'
import { AiNotice, Icon, T } from '../../../ui'
import { MessageText } from './MessageText'
import { useChatColors } from './colors'
import { mentionsIn } from '../lib/mentions'
import { mentionTokens } from '../lib/editRules'
import { missingOf } from '../lib/translateRules'
import { fold, picking, translate, type Translation } from '../lib/translate'

type Props = {
  room: Room
  message: any
  mine: boolean
  translation: Translation
  onLongPress: () => void
}

export function TranslationBlock({ room, message, mine, translation, onLongPress }: Props) {
  const theme = useTheme()
  const colors = useChatColors()
  const navigation = useNavigation<any>()
  const secure = !!room.secure
  const outcome = translation.outcome
  const ink = mine ? theme.onAccent : theme.text3
  const action = mine ? theme.onAccent : theme.accent
  const again = () => translate(room, message, { to: translation.to, from: translation.from })

  let line = ''
  let busy = false
  let button: { label: string; run: () => void; pressed?: boolean } | null = null
  let shown: string | null = null
  if (outcome.state === 'working') {
    busy = true
    line = t('Translating on this phone…')
  } else if (outcome.state === 'done') {
    line = t('Translated on this phone · from {language}', { language: labelOf(outcome.from) })
    button = {
      label: translation.folded ? t('Show translation') : t('Show original'),
      pressed: translation.folded,
      run: () => fold(room.id, message.id, !translation.folded)
    }
    if (!translation.folded) shown = outcome.text
  } else if (outcome.state === 'same') {
    line = t('Already in {language}', { language: labelOf(outcome.to) })
  } else if (outcome.state === 'empty') {
    line = t('Nothing to translate: this message is code, links or names.')
  } else if (outcome.state === 'language') {
    line = t("Couldn't tell what language this is.")
    button = {
      label: t('Pick it…'),
      run: () => picking.set({ roomId: room.id, messageId: message.id, side: 'from' })
    }
  } else if (outcome.state === 'error') {
    line = t("Couldn't translate: {reason}", { reason: t(outcome.reason) })
    button = { label: t('Try again'), run: again }
  }

  return (
    <View
      accessibilityLabel={t('Translation')}
      style={{
        marginTop: 6,
        paddingTop: 6,
        gap: 4,
        borderTopWidth: 1,
        borderColor: mine ? colors.codeMineBorder : colors.codeBorder
      }}
    >
      {shown !== null ? (
        <MessageText
          message={{ text: shown, mentions: mentionsIn(shown, mentionTokens(message)) }}
          mine={mine}
          links={!secure}
          copy={!secure}
          onLongPress={onLongPress}
        />
      ) : null}
      {outcome.state === 'no-model' ? (
        <NoModel
          models={outcome.models}
          ink={ink}
          action={action}
          onRetry={again}
          onOpen={(model) => navigation.navigate('settings.Notes', { model })}
        />
      ) : (
        <Foot
          ink={ink}
          action={action}
          mark={outcome.state === 'done' || outcome.state === 'same'}
          busy={busy}
          line={line}
          button={button}
          danger={outcome.state === 'error'}
        />
      )}
      {shown !== null ? <AiNotice size={12} lineHeight={16} color={ink} /> : null}
    </View>
  )
}

function Foot({
  ink,
  action,
  mark,
  busy,
  line,
  button,
  danger = false
}: {
  ink: string
  action: string
  mark: boolean
  busy: boolean
  line: string
  button: { label: string; run: () => void; pressed?: boolean } | null
  danger?: boolean
}) {
  const theme = useTheme()
  const color = danger ? theme.danger : ink
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8 }}>
      <View
        accessibilityLiveRegion='polite'
        style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 }}
      >
        {busy ? (
          <ActivityIndicator size='small' color={ink} style={{ transform: [{ scale: 0.7 }] }} />
        ) : null}
        {mark ? <Icon name='ai' size={12} color={action} /> : null}
        <T size={12} lineHeight={16} color={color} style={{ flexShrink: 1 }}>
          {line}
        </T>
      </View>
      {button ? (
        <Pressable
          accessibilityRole='button'
          accessibilityState={
            button.pressed === undefined ? undefined : { selected: button.pressed }
          }
          onPress={button.run}
          hitSlop={8}
        >
          <T size={13} weight={600} color={danger ? theme.danger : action}>
            {button.label}
          </T>
        </Pressable>
      ) : null}
    </View>
  )
}

// The model the translation needs isn't on this phone: which one, and the way to Settings → Notes
// & AI, where it downloads on a tap. While Settings downloads it the line says so; once it is here
// the translation runs by itself, the bubble still on screen
function NoModel({
  models,
  ink,
  action,
  onRetry,
  onOpen
}: {
  models: string[]
  ink: string
  action: string
  onRetry: () => void
  onOpen: (model: string) => void
}) {
  const state = ai.useAi()
  const missing = missingOf(models)
  const coming = state.nmtComing !== null && models.includes(state.nmtComing)
  const here = models.length > 0 && models.every((model) => state.nmt[model]?.cached === true)
  // only a download that ends while this shows: what the phone knew before isn't asked again
  const before = useRef(here)
  useEffect(() => {
    if (here && !before.current) onRetry()
    before.current = here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here])
  const language = missing ? labelOf(missing.code) : ''
  const line = coming
    ? t('Downloading the {language} model in Settings…', { language })
    : missing?.side === 'to'
      ? t('To translate to {language}, download its model in Settings → Notes & AI.', { language })
      : t('To translate from {language}, download its model in Settings → Notes & AI.', {
          language
        })
  return (
    <Foot
      ink={ink}
      action={action}
      mark={false}
      busy={coming}
      line={line}
      button={
        coming
          ? null
          : { label: t('Open Settings'), run: () => onOpen(missing?.model ?? models[0]) }
      }
    />
  )
}
