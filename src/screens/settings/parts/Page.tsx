// A Settings page: the top bar with the back to Settings (iOS: the accent arrow and "Settings";
// Android: the arrow and the page's title at the start), then a scrolling body, as each F-screen
// of the design. Small pieces every page uses sit here too: a padded paragraph and a card.
/* global __DEV__ */
import { useEffect, useRef, type ReactNode } from 'react'
import { ScrollView, View, type ViewStyle } from 'react-native'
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
  footer?: ReactNode // pinned under the scroll (a save bar)
  scrollTo?: number | null // 1.0.21: a part of the page another screen sent the person to
}) {
  const insets = useSafeAreaInsets()
  // Dev builds only: capy://dev/settings.<Page>?devScroll=<y> scrolls the page to y (a simulator
  // can't be swiped from a script on this Mac)
  const scroller = useRef<ScrollView>(null)
  const route = useRoute() as any
  const devScroll = Number(route.params?.devScroll)
  // A new language redraws the app where the person was: this page comes back scrolled where it
  // was (navigation/place.ts), once its content is tall enough to scroll there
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

// .muted.small.pad: a line of explanation, 20 from the sides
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

// .card: a surface with a border, 18 radius, 16 inside, 16 from the sides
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

// h2.t: a page's big heading inside the body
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
