import type { RefObject } from 'react'
import {
  I18nManager,
  Platform,
  Pressable,
  TextInput,
  View,
  type TextInputInstance
} from 'react-native'
import type { PanResponderInstance } from 'react-native'
import { useTheme, type Theme } from '../../../theme/theme'
import { fonts } from '../../../theme/tokens'
import { t } from '../../../i18n'
import { roomTitle, type Room } from '../../../store/rooms'
import { Icon, T } from '../../../ui'
import type { Editing } from '../lib/compose'

export const fieldPill = (
  theme: Theme,
  {
    blocked,
    over,
    edit,
    secure
  }: { blocked: boolean; over: boolean; edit: boolean; secure: boolean }
) => ({
  flex: 1,
  minHeight: 46,
  borderRadius: 23,
  backgroundColor: blocked ? theme.btn2BgOff : theme.surface,
  borderWidth: 1,
  borderColor: over
    ? theme.dangerStrong
    : edit
      ? theme.accent
      : secure
        ? theme.dangerBorder
        : theme.accentBorder,
  flexDirection: 'row' as const,
  alignItems: 'flex-end' as const,
  paddingStart: secure || edit ? 12 : 6,
  paddingEnd: 8,
  gap: 8
})

export function ComposerField({
  input,
  room,
  thread,
  edit,
  text,
  fieldHeight,
  emptyHeight,
  onChange,
  selection,
  onCaret,
  onFocus,
  limit,
  over,
  counter,
  blocked,
  picker,
  onEmoji,
  onAttach,
  holdCamera,
  onCamera
}: {
  input: RefObject<TextInputInstance | null>
  room: Room
  thread: string | null
  edit: Editing | undefined
  text: string
  fieldHeight: number | undefined
  emptyHeight: RefObject<number | null>
  onChange: (value: string) => void
  selection: { start: number; end: number } | undefined
  onCaret: (at: number) => void
  onFocus: () => void
  limit: string
  over: boolean
  counter: string
  blocked: boolean
  picker: boolean
  onEmoji: () => void
  onAttach: () => void
  holdCamera: PanResponderInstance
  onCamera?: (hold: boolean) => void
}) {
  const theme = useTheme()
  const secure = !!room.secure

  const placeholder = edit
    ? edit.caption
      ? t('Message {room}', { room: roomTitle(room) })
      : t('To remove the message, delete it')
    : room.broken
      ? t('This room couldn’t open on this device')
      : room.refused
        ? t('This room didn’t let this device in')
        : room.syncing && !room.waiting
          ? room.here
            ? t('Opening this room…')
            : t('This room is coming over from your other devices…')
          : room.waiting
            ? t('Waiting for a member to let this device in…')
            : thread
              ? secure
                ? t('Reply in the secure room')
                : t('Reply')
              : t('Message {room}', { room: roomTitle(room) })

  return (
    <>
      {secure || edit ? null : (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Attach')}
          accessibilityState={{ disabled: blocked }}
          onPress={onAttach}
          disabled={blocked}
          hitSlop={{ top: 4, bottom: 4, left: 6, right: 0 }}
          style={{ width: 32, height: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name='plus' color={blocked ? theme.btn2InkOff : theme.text3} />
        </Pressable>
      )}
      <View style={{ flex: 1 }}>
        <TextInput
          ref={input}
          value={text}
          onChangeText={onChange}
          onLayout={(event) => {
            if (text || fieldHeight !== undefined || emptyHeight.current !== null) return
            emptyHeight.current = Math.round(event.nativeEvent.layout.height)
          }}
          selection={selection}
          onSelectionChange={(event) => onCaret(event.nativeEvent.selection.end)}
          onFocus={onFocus}
          accessibilityLabel={edit ? t(edit.title) : thread ? t('Reply in thread') : t('Message')}
          accessibilityHint={over ? limit : counter || (text ? undefined : placeholder)}
          editable={!blocked}
          multiline
          contextMenuHidden={secure}
          textAlignVertical='center'
          style={{
            color: theme.text,
            fontFamily: fonts[400],
            fontSize: 16,
            lineHeight: 21,
            maxHeight: 132,
            height: fieldHeight,
            paddingTop: Platform.OS === 'ios' ? 12 : 10,
            paddingBottom: Platform.OS === 'ios' ? 12 : 10,
            writingDirection: I18nManager.isRTL ? 'rtl' : 'ltr'
          }}
        />
        {text ? null : (
          <View
            pointerEvents='none'
            accessibilityElementsHidden
            importantForAccessibility='no-hide-descendants'
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              start: 0,
              end: 0,
              justifyContent: 'center'
            }}
          >
            <T size={16} lineHeight={21} color={theme.text4} numberOfLines={1}>
              {placeholder}
            </T>
          </View>
        )}
      </View>
      {counter ? (
        <View
          accessibilityLiveRegion={over ? 'polite' : 'none'}
          style={{ height: 44, justifyContent: 'center' }}
        >
          <T size={12} mono color={over ? theme.danger : theme.text4}>
            {counter}
          </T>
        </View>
      ) : null}
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={picker ? t('Keyboard') : t('Emoji')}
        accessibilityState={{ expanded: picker }}
        onPress={onEmoji}
        disabled={blocked}
        style={{ height: 44, justifyContent: 'center' }}
      >
        <Icon name='smile' color={picker ? theme.accent : theme.text3} />
      </Pressable>
      {!edit && !secure && !thread && onCamera ? (
        <View
          {...(blocked ? {} : holdCamera.panHandlers)}
          accessible
          accessibilityRole='button'
          accessibilityLabel={t('Photo or video message')}
          accessibilityHint={t('Hold to record a video message')}
          accessibilityState={{ disabled: blocked }}
          accessibilityActions={[{ name: 'activate' }]}
          onAccessibilityAction={() => !blocked && onCamera(false)}
          onAccessibilityTap={() => !blocked && onCamera(false)}
          style={{ height: 44, justifyContent: 'center' }}
        >
          <Icon name='camera' color={theme.text3} />
        </View>
      ) : null}
    </>
  )
}
