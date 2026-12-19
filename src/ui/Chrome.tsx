// A screen's frame: the safe area and background (Screen), the top bar with back, title and
// actions (TopBar, mobile.css .top), the iOS large title (.large) and the bottom sheet (.sheet)
import { useState, type ReactNode } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
  type LayoutChangeEvent,
  type ViewStyle
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useNavigation } from '@react-navigation/native'
import { useTheme } from '../theme/theme'
import { useKeyboardInset } from './keyboard'
import { usePresentation } from './usePresentation'
import { T } from './Text'
import { Icon } from './Icon'
import { t } from '../i18n'

export function Screen({
  children,
  style,
  edges = ['top']
}: {
  children: ReactNode
  style?: ViewStyle
  edges?: ('top' | 'bottom')[]
}) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View
      style={[
        {
          flex: 1,
          backgroundColor: theme.bg,
          paddingTop: edges.includes('top') ? insets.top : 0,
          paddingBottom: edges.includes('bottom') ? insets.bottom : 0
        },
        style
      ]}
    >
      {children}
    </View>
  )
}

type TopBarProps = {
  title?: string
  subtitle?: ReactNode
  back?: string | false // the previous screen's title beside the chevron on iOS ("Rooms")
  onBack?: () => void
  left?: ReactNode // instead of back (an avatar on the Rooms root)
  center?: ReactNode // instead of the title (the chat's avatar and name)
  actions?: ReactNode
  titleAlign?: 'center' | 'start'
}

// .top: 52 high at least, 6/16/10 padding; the back is the accent chevron and its label on iOS,
// the arrow alone on Android; the title at the start (Android, 20/600) or centred (iOS): on the
// bar's own middle, as a native bar puts it, whatever the back's label and the actions take at the
// sides (centred in what they left, it sat in a different place on each screen, 0.0.2 item 4),
// kept clear of them by the widest side's room. A title too long for that (a longer language)
// takes the room between the sides as they are, and one too long even for that drops the back's
// label and keeps its chevron, as iOS's own bars do, before it is ever cut
export function TopBar({
  title,
  subtitle,
  back,
  onBack,
  left,
  center,
  actions,
  titleAlign
}: TopBarProps) {
  const theme = useTheme()
  const navigation = useNavigation()
  const align = titleAlign ?? (theme.android ? 'start' : 'center')
  const goBack = onBack ?? (() => navigation.canGoBack() && navigation.goBack())
  const [sides, setSides] = useState({ start: 0, end: 0, bar: 0, title: 0 })
  const side = (which: 'start' | 'end' | 'bar' | 'title') => (event: LayoutChangeEvent) => {
    const width = Math.ceil(event.nativeEvent.layout.width)
    setSides((before) => (before[which] === width ? before : { ...before, [which]: width }))
  }
  const centred = !center && align === 'center'
  // Where the centred title may go: the same room on both sides (symmetric), else between the
  // sides as they are, else with the back's label gone
  const wide = Math.max(sides.start, sides.end)
  const fits = (room: number) => sides.title === 0 || sides.title <= room
  const symmetric = fits(sides.bar - 32 - 2 * wide - 20)
  const between = symmetric || fits(sides.bar - 32 - sides.start - sides.end - 20)
  const backLabel = theme.ios && !!back && (!centred || between)
  const titleBlock = (
    <>
      {title ? (
        <T
          size={theme.android ? 20 : 17}
          weight={theme.android ? 600 : 700}
          align={centred ? 'center' : undefined}
          numberOfLines={1}
          accessibilityRole='header'
        >
          {title}
        </T>
      ) : null}
      {typeof subtitle === 'string' ? (
        <T
          size={theme.android ? 13 : 12}
          weight={500}
          muted
          numberOfLines={1}
          align={centred ? 'center' : undefined}
        >
          {subtitle}
        </T>
      ) : (
        subtitle
      )}
    </>
  )
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingTop: 6,
        paddingBottom: 10,
        paddingHorizontal: 16,
        minHeight: 52
      }}
      onLayout={centred ? side('bar') : undefined}
    >
      {centred ? (
        // under the sides, read first: the title is the bar's heading
        <View
          pointerEvents='none'
          style={{
            position: 'absolute',
            top: 6,
            bottom: 10,
            start: 16 + (symmetric ? wide : sides.start) + 10,
            end: 16 + (symmetric ? wide : sides.end) + 10,
            justifyContent: 'center'
          }}
        >
          {titleBlock}
        </View>
      ) : null}
      {centred && title ? (
        // the title at its own width, unseen: what room it needs
        <View
          pointerEvents='none'
          accessibilityElementsHidden
          importantForAccessibility='no-hide-descendants'
          style={{ position: 'absolute', top: 0, start: 0, width: 4000, height: 0, opacity: 0 }}
        >
          <T
            size={theme.android ? 20 : 17}
            weight={theme.android ? 600 : 700}
            onLayout={side('title')}
            style={{ alignSelf: 'flex-start' }}
          >
            {title}
          </T>
        </View>
      ) : null}
      {(back !== undefined && back !== false) || left ? (
        <View
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
          onLayout={side('start')}
        >
          {back !== undefined && back !== false ? (
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={back ? t('Back to {name}', { name: back }) : t('Back')}
              onPress={goBack}
              hitSlop={8}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
            >
              <Icon
                name={theme.android ? 'arrow-l' : 'arrow-l'}
                color={theme.android ? theme.text : theme.accent}
              />
              {backLabel ? (
                <T size={17} weight={600} color={theme.accent}>
                  {back}
                </T>
              ) : null}
            </Pressable>
          ) : null}
          {left}
        </View>
      ) : null}
      {center ?? <View style={{ flex: 1, minWidth: 0 }}>{centred ? null : titleBlock}</View>}
      {actions ? (
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }} onLayout={side('end')}>
          {actions}
        </View>
      ) : null}
    </View>
  )
}

// .large: the iOS large title of a tab's root (34/800); Android keeps its top app bar title
export function LargeTitle({ children, after }: { children: string; after?: ReactNode }) {
  const theme = useTheme()
  if (theme.android) return null
  return (
    <View
      style={{
        paddingTop: 4,
        paddingHorizontal: 20,
        paddingBottom: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10
      }}
    >
      <T
        size={34}
        weight={800}
        lineHeight={41}
        accessibilityRole='header'
        style={{ letterSpacing: -0.34 }}
      >
        {children}
      </T>
      {after}
    </View>
  )
}

// .sheet: a bottom sheet over a dim, with the grabber (iOS) or the drag handle (Android), 22
// (28 on Android) top radius; a tap on the dim closes it (= Cancel), unless scrimCloses is false
// (a destructive sheet whose tick is on: a slip doesn't lose the reading). Modal for VoiceOver
// and TalkBack; Android's Back closes it as Cancel does. It opens and closes one at a time with
// every other sheet and picker (present.ts), and onClosed says when it's gone from the screen
export function Sheet({
  visible,
  onClose,
  onClosed,
  children,
  scroll,
  scrimCloses = true
}: {
  visible: boolean
  onClose: () => void
  onClosed?: () => void
  children: ReactNode
  scroll?: boolean
  scrimCloses?: boolean
}) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const keyboardInset = useKeyboardInset()
  const shown = usePresentation(visible, onClosed)
  return (
    <Modal
      visible={shown.visible}
      transparent
      animationType='slide'
      onRequestClose={onClose}
      onShow={shown.onShow}
      onDismiss={shown.onDismiss}
    >
      {/* a field in the sheet keeps above the keyboard: iOS through KeyboardAvoidingView, Android
          by the keyboard's height (keyboard.ts: a Modal is a window of its own, which the
          activity's resize never reaches) */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, justifyContent: 'flex-end', paddingBottom: keyboardInset }}
      >
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Close')}
          onPress={scrimCloses ? onClose : undefined}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: theme.dim
          }}
        />
        <View
          accessibilityViewIsModal
          style={{
            backgroundColor: theme.panel,
            borderTopLeftRadius: theme.android ? 28 : 22,
            borderTopRightRadius: theme.android ? 28 : 22,
            paddingTop: 8,
            paddingHorizontal: 16,
            paddingBottom: (keyboardInset > 0 ? 0 : insets.bottom) + 8,
            maxHeight: '88%'
          }}
        >
          <View
            style={{
              alignSelf: 'center',
              width: 36,
              height: 5,
              borderRadius: 3,
              backgroundColor: theme.borderMuted,
              marginTop: 4,
              marginBottom: 12
            }}
          />
          {scroll ? (
            <ScrollView keyboardShouldPersistTaps='handled'>{children}</ScrollView>
          ) : (
            children
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}
