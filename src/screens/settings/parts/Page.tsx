/* global __DEV__ */
import { useEffect, useRef, type ReactNode } from 'react'
import { ScrollView, View, type ViewStyle, type ScrollViewInstance } from 'react-native'
import { useRoute } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Screen, TopBar, T } from '../../../ui'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { noteScroll, takeScroll } from '../../../navigation/place'

export function Page({
  title,
  back,
  actions,
  children,
  footer,
  scrollTo
}: {
  title: string
  back?: string
  actions?: ReactNode
  children: ReactNode
  footer?: ReactNode
  scrollTo?: number | null
}) {
  const insets = useSafeAreaInsets()
  const scroller = useRef<ScrollViewInstance>(null)
  const route = useRoute() as any
  const devScroll = Number(route.params?.devScroll)
  const restore = useRef(takeScroll(route.name))
  useEffect(() => {
    if (!__DEV__ || !Number.isFinite(devScroll)) return
    const timer = setTimeout(
      () => scroller.current?.scrollTo({ y: devScroll, animated: false }),
      400
    )
    return () => clearTimeout(timer)
  }, [devScroll])
  useEffect(() => {
    if (typeof scrollTo !== 'number' || !Number.isFinite(scrollTo)) return
    restore.current = undefined
    scroller.current?.scrollTo({ y: Math.max(0, scrollTo - 12), animated: true })
  }, [scrollTo])
  return (
    <Screen>
      <TopBar title={title} back={back ?? t('Settings')} actions={actions} />
      <ScrollView
        ref={scroller}
        contentContainerStyle={{ paddingBottom: (footer ? 16 : insets.bottom) + 24 }}
        keyboardShouldPersistTaps='handled'
        scrollEventThrottle={100}
        onScroll={(event) => noteScroll(route.name, event.nativeEvent.contentOffset.y)}
        onContentSizeChange={(_, height) => {
          const y = restore.current
          if (y === undefined || height < y) return
          restore.current = undefined
          scroller.current?.scrollTo({ y, animated: false })
        }}
      >
        {children}
      </ScrollView>
      {footer}
    </Screen>
  )
}

export function Note({
  children,
  style,
  size = 13,
  color
}: {
  children: ReactNode
  style?: ViewStyle
  size?: number
  color?: string
}) {
  const theme = useTheme()
  return (
    <View style={[{ paddingHorizontal: 20 }, style]}>
      <T size={size} color={color ?? theme.text3} lineHeight={Math.round(size * 1.4)}>
        {children}
      </T>
    </View>
  )
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const theme = useTheme()
  return (
    <View
      style={[
        {
          marginHorizontal: 16,
          backgroundColor: theme.surface,
          borderWidth: 1,
          borderColor: theme.border,
          borderRadius: 18,
          padding: 16
        },
        style
      ]}
    >
      {children}
    </View>
  )
}

export function Heading({ children }: { children: string }) {
  return (
    <T
      size={26}
      weight={800}
      lineHeight={32}
      accessibilityRole='header'
      style={{ letterSpacing: -0.26 }}
    >
      {children}
    </T>
  )
}
