// Network, the desktop's views/settings/network.js on a phone: what this phone's DHT node sees of
// the peer-to-peer network (workers/lib/network.js): a status (Connected, Limited, Offline, or
// Checking while it joins), the peers it's connected to and its local UDP port, "Test again"
// (a few DHT nodes pinged), then its IP address and keys, each masked until shown. While the page
// is open the worker pushes what changes ('watch-network', then 'unwatch-network'). Nothing here
// leaves the phone: Copy only writes the clipboard, on a tap.
import { useCallback, useRef, useState } from 'react'
import { View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import * as Clipboard from 'expo-clipboard'
import { Button, Icon, IconButton, T } from '../../ui'
import { useTheme } from '../../theme/theme'
import { useMe } from '../../store/me'
import { t } from '../../i18n'
import * as bus from '../../worker/bus'
import { Card, Page } from './parts/Page'
import { Tallest, Widest } from './parts/Fit'

type Net = {
  status: string
  reason: string
  relay: boolean
  version: string
  peers: number | null
  port: number | null
  ip: string
  nat: string
  dhtKey: string
  swarmKey: string
  test: { at: number | null; asked: number | null; answered: number | null } | null
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '')
const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null)

// What the worker says, every field as the type it should be (the desktop's cleanNet)
function cleanNet(message: any): Net | null {
  if (!message || typeof message !== 'object') return null
  const peers = num(message.peers)
  const port = num(message.port)
  const test = message.test && typeof message.test === 'object' ? message.test : null
  return {
    status: text(message.status, 20),
    reason: text(message.reason, 20),
    relay: message.relay === true,
    version: text(message.version, 40),
    peers: peers !== null && peers >= 0 ? Math.floor(peers) : null,
    port: port !== null && port > 0 && port < 65536 ? Math.floor(port) : null,
    ip: text(message.ip, 100),
    nat: text(message.nat, 20),
    dhtKey: text(message.dhtKey, 200),
    swarmKey: text(message.swarmKey, 200),
    test: test ? { at: num(test.at), asked: num(test.asked), answered: num(test.answered) } : null
  }
}

// The words for what the worker says (the desktop's stateOf)
function stateOf(net: Net | null) {
  switch (net?.status) {
    case 'open':
      return {
        tone: 'ok',
        title: t('Connected to the network'),
        pill: t('Open network'),
        line: t('Nothing is in the way: others reach you directly.')
      }
    case 'good':
      return {
        tone: 'ok',
        title: t('Connected to the network'),
        pill: t('Direct connection'),
        line: t('Your router keeps its port, so direct connections can be punched through it.')
      }
    case 'limited':
      return {
        tone: 'warn',
        title: t('Limited'),
        pill: t('Limited network'),
        line:
          net.reason === 'nat' && !net.relay
            ? t('Some people may not be able to reach you. Rooms still work.')
            : t('Some people may take longer to reach you. Rooms still work.')
      }
    case 'offline':
      return {
        tone: 'danger',
        title: t('Offline'),
        pill: t('The network isn’t answering'),
        line: t('Check your internet. Messages sync when you are back.')
      }
    default:
      return {
        tone: 'checking',
        title: t('Checking'),
        pill: t('Joining the network'),
        // no time promised: nothing measures how long it takes (P10)
        line: t('Joining the network')
      }
  }
}

function natName(nat: string) {
  if (nat === 'open') return t('None in the way')
  if (nat === 'consistent') return t('Consistent')
  if (nat === 'random') return t('Random')
  return t('Not known yet')
}

// A key in groups of four; an address as it is; the mask as long as what it hides
const spaced = (id: string, value: string) =>
  id === 'ip' ? value : (value.match(/.{1,4}/g) || []).join(' ')
const maskOf = (value: string) => value.replace(/[^\s.]/g, '•')

export default function Network() {
  const theme = useTheme()
  const { me } = useMe()
  const [net, setNet] = useState<Net | null>(null)
  const [testing, setTesting] = useState(false)
  const [unanswered, setUnanswered] = useState(false)
  const [shown, setShown] = useState<Set<string>>(new Set())
  const [copied, setCopied] = useState<string | null>(null)
  const before = useRef<number | null>(null)
  const waitTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  bus.useWorker('network', (message) => {
    const next = cleanNet(message)
    if (!next) return
    setNet(next)
    if (testing && next.test && next.test.at !== before.current) finish()
  })
  bus.useWorker('error', (message) => {
    if (message.request === 'test-network') finish()
  })

  // Pushed while the page is open; the revealed values hide again once you leave
  useFocusEffect(
    useCallback(() => {
      bus.send({ type: 'watch-network' })
      return () => {
        bus.send({ type: 'unwatch-network' })
        setShown(new Set())
      }
    }, [])
  )

  function finish(late = false) {
    if (waitTimer.current) clearTimeout(waitTimer.current)
    waitTimer.current = null
    setTesting(false)
    if (late) setUnanswered(true)
  }

  function runTest() {
    if (testing) return
    setTesting(true)
    setUnanswered(false)
    before.current = net?.test?.at ?? null
    waitTimer.current = setTimeout(() => finish(true), 20000)
    bus.send({ type: 'test-network' })
  }

  const state = stateOf(net)
  const colour =
    state.tone === 'ok'
      ? theme.success
      : state.tone === 'warn'
        ? theme.warning
        : state.tone === 'danger'
          ? theme.danger
          : theme.text3
  const soft =
    state.tone === 'ok'
      ? theme.successSoft
      : state.tone === 'warn'
        ? theme.warningSoft
        : state.tone === 'danger'
          ? theme.dangerSoft
          : theme.surface2

  const done = net?.test && net.test.asked !== null && net.test.answered !== null ? net.test : null
  const result = testing
    ? t('Checking the network…')
    : !done
      ? unanswered
        ? t('The network didn’t answer. Check your internet.')
        : ''
      : done.asked === 0
        ? t('Not on the network yet. Try again soon.')
        : done.answered === 0
          ? t('The network didn’t answer. Check your internet.')
          : t('The network answered. You’re connected.')

  const entries = [
    {
      id: 'ip',
      label: t('IP address'),
      about: t('Your public address, as the other DHT nodes see it.'),
      value: net?.ip || null
    },
    {
      id: 'key',
      label: t('Public key'),
      about: t('Your identity, from your 24 words: the same on all your devices.'),
      value: me?.key || null
    },
    {
      id: 'dht',
      label: t('DHT public key'),
      about: t(
        'This device on the DHT, new each time Capy opens. Blind peers and relays see this one.'
      ),
      value: net?.dhtKey || null
    },
    {
      id: 'swarm',
      label: t('Swarm public key'),
      about: t(
        'This device in your rooms’ swarm, new each time Capy opens. The peers you connect to see this one.'
      ),
      value: net?.swarmKey || null
    }
  ]

  // What Copy details puts on the clipboard: every row unmasked, for someone helping you
  function details() {
    const known = (value: unknown) =>
      value === null || value === undefined || value === '' ? t('Not known yet') : String(value)
    const lines: [string, string][] = [
      [t('Status'), state.title + ' · ' + state.pill],
      ['DHT', net?.version ? 'v' + net.version : known(null)],
      [t('Peers connected'), known(net?.peers)],
      [t('Local port'), net?.port ? net.port + ' (UDP)' : known(null)],
      [t('NAT type'), natName(net?.nat || '')],
      ...entries.map((entry): [string, string] => [entry.label, known(entry.value)])
    ]
    return ['Capy · ' + t('Network'), ...lines.map(([name, value]) => name + ': ' + value)].join(
      '\n'
    )
  }

  async function copy(id: string, value: string) {
    await Clipboard.setStringAsync(value)
    setCopied(id)
    setTimeout(() => setCopied((now) => (now === id ? null : now)), 1600)
  }

  return (
    <Page title={t('Network')}>
      <View style={{ alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingTop: 6 }}>
        <View
          style={{
            width: 76,
            height: 76,
            borderRadius: 38,
            backgroundColor: soft,
            borderWidth: 6,
            borderColor: theme.bg,
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <Icon name='globe' size={36} color={colour} />
        </View>
        <T size={26} weight={800} align='center' accessibilityRole='header'>
          {state.title}
        </T>
        <T size={14.5} muted align='center'>
          {state.line}
        </T>
        <View
          style={{
            paddingVertical: 5,
            paddingHorizontal: 12,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: colour,
            backgroundColor: soft
          }}
        >
          <T size={13} weight={600} color={colour}>
            {state.pill}
          </T>
        </View>
      </View>

      <Card style={{ marginTop: 16, gap: 12 }}>
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <T size={17} weight={700}>
            {t('Connection')}
          </T>
          <Widest
            shown={testing ? 1 : 0}
            variants={[
              <Button key='a' small kind='primary' label={t('Test again')} onPress={runTest} />,
              <Button key='b' small kind='primary' label={t('Testing…')} disabled />
            ]}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {[
            [t('Peers connected'), net && net.peers !== null ? String(net.peers) : '—'],
            [t('Local port'), net?.port ? String(net.port) : '—']
          ].map(([label, value]) => (
            <View
              key={label}
              style={{
                flex: 1,
                padding: 12,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: theme.border,
                backgroundColor: theme.surface2
              }}
            >
              <T size={13} muted>
                {label}
              </T>
              <T size={26} weight={800} mono>
                {value}
              </T>
            </View>
          ))}
        </View>
        <Tallest
          shown={0}
          variants={[
            <T key='now' size={13.5} muted accessibilityLiveRegion='polite'>
              {result || ' '}
            </T>,
            <T key='a' size={13.5}>
              {t('The network didn’t answer. Check your internet.')}
            </T>,
            <T key='b' size={13.5}>
              {t('Not on the network yet. Try again soon.')}
            </T>
          ]}
        />
      </Card>

      <Card style={{ marginTop: 12, paddingVertical: 8 }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingVertical: 6
          }}
        >
          <T size={17} weight={700}>
            {t('Address and keys')}
          </T>
          <Widest
            shown={copied === 'all' ? 1 : 0}
            variants={[
              <Button
                key='a'
                small
                icon='copy'
                label={t('Copy details')}
                onPress={() => copy('all', details())}
              />,
              <Button
                key='b'
                small
                icon='check'
                label={t('Copied ✓')}
                onPress={() => copy('all', details())}
              />
            ]}
          />
        </View>
        {entries.map((entry, index) => {
          const value = entry.value ? spaced(entry.id, entry.value) : null
          const open = value !== null && shown.has(entry.id)
          return (
            <View
              key={entry.id}
              style={{
                paddingVertical: 12,
                borderTopWidth: index === 0 ? 0 : 1,
                borderColor: theme.border,
                gap: 4
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <T size={15} weight={600} style={{ flex: 1 }}>
                  {entry.label}
                </T>
                <IconButton
                  name={copied === entry.id ? 'check' : 'copy'}
                  size={36}
                  label={t('Copy {name}', { name: entry.label })}
                  color={copied === entry.id ? theme.success : theme.text3}
                  disabled={value === null}
                  onPress={() => entry.value && copy(entry.id, entry.value)}
                />
                <Widest
                  shown={open ? 1 : 0}
                  variants={[
                    <Button
                      key='show'
                      small
                      kind='quiet'
                      icon='eye'
                      label={t('Show')}
                      disabled={value === null}
                      accessibilityLabel={t('Show {name}', { name: entry.label })}
                      onPress={() => setShown((now) => new Set(now).add(entry.id))}
                    />,
                    <Button
                      key='hide'
                      small
                      kind='quiet'
                      icon='eye-off'
                      label={t('Hide')}
                      accessibilityLabel={t('Hide {name}', { name: entry.label })}
                      onPress={() =>
                        setShown((now) => {
                          const next = new Set(now)
                          next.delete(entry.id)
                          return next
                        })
                      }
                    />
                  ]}
                />
              </View>
              <T
                size={13}
                mono
                color={value === null ? theme.text4 : open ? theme.text : theme.text3}
                selectable={open}
              >
                {value === null ? t('Not known yet') : open ? value : maskOf(value)}
              </T>
              <T size={12} faint>
                {entry.about}
              </T>
            </View>
          )
        })}
      </Card>

      <View
        style={{
          flexDirection: 'row',
          gap: 8,
          alignItems: 'center',
          justifyContent: 'center',
          marginTop: 14
        }}
      >
        <Icon name='lock' size={14} color={theme.text4} />
        <T size={12.5} faint>
          {t('Peer to peer. These details stay on this device.')}
        </T>
      </View>
    </Page>
  )
}
