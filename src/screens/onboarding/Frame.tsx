import type { ReactNode } from 'react'
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { StatusBar } from 'expo-status-bar'
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../../theme/theme'
import { CapyLogo, Eyebrow, Fit, Measure, Steps, T, type Said } from '../../ui'

const LAKE = require('../../../assets/images/login-background.png')

export function Frame({
  say,
  sayAlso = [],
  children,
  below
}: {
  say: Said
  sayAlso?: Said[]
  children: ReactNode
  below?: ReactNode
}) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View style={{ flex: 1, backgroundColor: theme.onbA }}>
      <LinearGradient
        colors={[theme.onbA, theme.onbB, theme.onbC]}
        locations={[0, 0.7, 1]}
        style={StyleSheet.absoluteFill}
      />
      <Svg style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id='sky' cx='50%' cy='0%' rx='70%' ry='40%'>
            <Stop offset='0' stopColor={theme.onbTop} stopOpacity={1} />
            <Stop offset='0.7' stopColor={theme.onbTop} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width='100%' height='100%' fill='url(#sky)' />
      </Svg>
      <StatusBar style='light' />
      <Image
        source={LAKE}
        resizeMode='cover'
        style={styles.lake}
        accessibilityIgnoresInvertColors
      />
      {/* iOS KeyboardAvoidingView overwrites a paddingBottom given to it, so the margins sit on the View inside */}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={{
            flex: 1,
            paddingTop: insets.top + 10,
            paddingBottom: below ? 0 : insets.bottom + 10
          }}
        >
          <Measure name='bubble'>
            <Bubble say={say} also={sayAlso} />
          </Measure>
          <Measure name='card' style={{ flex: 1, marginTop: 14 }}>
            {children}
          </Measure>
          {below ? (
            <Measure name='below' style={{ paddingBottom: insets.bottom }}>
              {below}
            </Measure>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </View>
  )
}

function Bubble({ say, also }: { say: Said; also: Said[] }) {
  const theme = useTheme()
  return (
    <View
      style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginHorizontal: 16 }}
      accessibilityLiveRegion='polite'
    >
      <CapyLogo size={40} />
      <View
        style={{
          flex: 1,
          backgroundColor: theme.surface,
          borderWidth: 1,
          borderColor: theme.border,
          borderRadius: 14,
          borderTopStartRadius: 4,
          paddingVertical: 9,
          paddingHorizontal: 12
        }}
      >
        <Fit
          show={say}
          also={also}
          render={(text) => (
            <T size={14} color={theme.text2} lineHeight={19}>
              {text}
            </T>
          )}
        />
      </View>
    </View>
  )
}

export function Quest({
  eyebrow,
  steps,
  done,
  title,
  titleAlso = [],
  titleSize = 24,
  text,
  textAlso = [],
  children,
  actions
}: {
  eyebrow: Said
  steps: number
  done: number
  title: Said
  titleAlso?: Said[]
  titleSize?: number
  text?: Said
  textAlso?: Said[]
  children?: ReactNode
  actions?: ReactNode
}) {
  const theme = useTheme()
  return (
    <View
      style={{
        flex: 1,
        marginHorizontal: 16,
        backgroundColor: theme.quest,
        borderWidth: 1,
        borderColor: theme.border,
        borderRadius: 22,
        overflow: 'hidden'
      }}
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 20, paddingBottom: 8 }}
        keyboardShouldPersistTaps='handled'
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
          <Fit style={{ flex: 1 }} show={eyebrow} render={(line) => <Eyebrow>{line}</Eyebrow>} />
          <View style={{ paddingTop: 4 }}>
            <Steps count={steps} done={done} />
          </View>
        </View>
        <Fit
          style={{ marginTop: 10 }}
          show={title}
          also={titleAlso}
          render={(line) => (
            <T
              size={titleSize}
              weight={800}
              lineHeight={Math.round(titleSize * 1.3)}
              style={{ letterSpacing: -0.26 }}
              accessibilityRole='header'
            >
              {line}
            </T>
          )}
        />
        {text ? (
          <Fit
            style={{ marginTop: 6 }}
            show={text}
            also={textAlso}
            render={(line) => (
              <T size={14} muted lineHeight={19}>
                {line}
              </T>
            )}
          />
        ) : null}
        {children}
      </ScrollView>
      {actions ? (
        <View style={{ paddingHorizontal: 20, paddingBottom: 18, paddingTop: 6 }}>{actions}</View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  lake: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '36%',
    width: '100%',
    opacity: 0.9
  }
})
