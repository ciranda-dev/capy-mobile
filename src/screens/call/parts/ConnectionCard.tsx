import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Button, T } from '../../../ui'
import { t } from '../../../i18n'
import * as bus from '../../../worker/bus'
import * as perf from '../../../lib/perf'
import {
  SHAPE,
  detailsOf,
  explainLobby,
  fromTest,
  levelOf,
  wordOf,
  type Reading
} from '../lib/connection'
import { Signal } from './Signal'

const TEST_WAIT = 20000

export function ConnectionCard({ roomId }: { roomId: string }) {
  const theme = useTheme()
  const [reading, setReading] = useState<Reading | null>(null)
  const [testing, setTesting] = useState(false)
  const turn = useRef(0)
  const alive = useRef(true)
  useEffect(
    () => () => {
      alive.current = false
    },
    []
  )
  const test = async () => {
    if (testing || !roomId) return
    setTesting(true)
    const ref = 'conn-' + ++turn.current + '-' + Date.now()
    const answered = Promise.race([
      bus.once((message) => message.type === 'connection-test' && message.ref === ref, TEST_WAIT),
      bus
        .once(
          (message) => message.type === 'error' && message.request === 'test-connection',
          TEST_WAIT
        )
        .then(() => null)
    ])
    bus.send({ type: 'test-connection', roomId, ref, shape: SHAPE })
    perf.mark('probe sent')
    try {
      const answer = await answered
      perf.mark('probe answered')
      if (answer && alive.current) setReading(fromTest(answer))
    } catch {
    } finally {
      if (alive.current) setTesting(false)
    }
  }
  useEffect(() => {
    test()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId])
  const level = levelOf(reading?.level)
  const word = wordOf(level, reading)
  const look =
    level === 'good'
      ? { fg: theme.connGood, bg: theme.connGoodSoft }
      : level === 'fair'
        ? { fg: theme.connFair, bg: theme.connFairSoft }
        : level === 'poor'
          ? { fg: theme.connPoor, bg: theme.connPoorSoft }
          : { fg: theme.text3, bg: theme.surface2 }
  const sentence = explainLobby(reading)
  const details = detailsOf(reading)
  return (
    <View
      style={{
        marginTop: 10,
        marginHorizontal: 16,
        padding: 14,
        gap: 10,
        borderRadius: 16,
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: theme.border
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40 }}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: theme.android ? 20 : 10,
            backgroundColor: look.bg,
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <Signal level={level ?? 'none'} dim />
        </View>
        <View
          style={{ flex: 1, minWidth: 0 }}
          accessible
          accessibilityLabel={t('Your connection') + ': ' + word}
          accessibilityLiveRegion='polite'
        >
          <T
            size={10.5}
            mono
            color={theme.text3}
            style={{ letterSpacing: 1.6, textTransform: 'uppercase' }}
            numberOfLines={1}
          >
            {t('Your connection')}
          </T>
          <T size={18} weight={700} color={look.fg} numberOfLines={1}>
            {word}
          </T>
        </View>
        <Button
          small
          label={testing ? t('Testing…') : t('Test')}
          said={testing ? 'Testing…' : 'Test'}
          also={['Test', 'Testing…']}
          disabled={testing}
          accessibilityLabel={t('Test the connection again')}
          onPress={test}
        />
      </View>
      <T
        size={13}
        lineHeight={18}
        color={theme.text3}
        numberOfLines={2}
        style={{ minHeight: 36 }}
        accessibilityLabel={sentence}
      >
        {sentence}
      </T>
      <View
        style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, height: 32 }}
        accessible={details !== ''}
        accessibilityLabel={details ? t('Details') + ': ' + details : undefined}
      >
        {details ? (
          <>
            <T size={11} lineHeight={16} weight={600} color={theme.text3}>
              {t('Details')}
            </T>
            <T
              size={11}
              lineHeight={16}
              mono
              color={theme.text3}
              numberOfLines={2}
              style={{ flex: 1 }}
            >
              {details}
            </T>
          </>
        ) : null}
      </View>
    </View>
  )
}
