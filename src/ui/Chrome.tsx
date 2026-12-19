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
  back?: string | false
  onBack?: () => void
  left?: ReactNode
  center?: ReactNode
  actions?: ReactNode
  titleAlign?: 'center' | 'start'
}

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
