import { useCallback, useState } from 'react'
import { Platform, Pressable, View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { Button, Chip, Icon, Input, Strip, T } from '../../../ui'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { useDevPress } from '../../../dev/press'
import * as bus from '../../../worker/bus'
import { multicast } from '../../../worker/multicast'
import { toast } from '../../call/state/toast'
import { restart } from '../update'
import {
  asksNearby,
  asksPrivate,
  bootstrapOf,
  keepListed,
  MAX_NODES,
  NOT_TESTED,
  reachOf,
  refusalOf,
  sectionOf,
  sendable,
  type Bootstrap,
  type Mode,
  type Reach,
  type Refusal
} from '../bootstrapRules'
import { nearbyStripOf, type Nearby } from '../networkState'
import { Card } from './Page'
import { ConfirmSheet } from './ConfirmSheet'

export function AdvancedNetwork({ nearby }: { nearby: Nearby | null }) {
  const theme = useTheme()
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null)
  const [reaches, setReaches] = useState<Record<string, Reach>>({})
  const [text, setText] = useState('')
  const [refused, setRefused] = useState<Refusal | null>(null)
  const [adding, setAdding] = useState(false)
  const [asked, setAsked] = useState('')
  const [removing, setRemoving] = useState(false)
  const [askPrivate, setAskPrivate] = useState<'mode' | 'line' | null>(null)
  const [askNearby, setAskNearby] = useState<'mode' | 'line' | null>(null)
  const [busy, setBusy] = useState(false)
  const [restarting, setRestarting] = useState(false)
  const section = sectionOf(bootstrap, multicast)
  // a restart waiting speaks for the network instead, as on the desktop
  const strip =
    section.mode !== 'nearby' && section.restart ? null : nearbyStripOf(nearby, Platform.OS)

  function take(message: bus.Message) {
    const next = bootstrapOf(message)
    if (!next) return
    setBootstrap(next)
    setReaches((now) => keepListed(now, next.nodes))
  }

  bus.useWorker('bootstrap', take)

  useFocusEffect(
    useCallback(() => {
      bus.send({ type: 'get-bootstrap' })
    }, [])
  )

  async function add(confirmed = false) {
    if (adding || !sendable(text)) return
    if (!confirmed && asksPrivate(text, section.mode)) return setAskPrivate('line')
    // without multicast the local network can't work here, so a line never saves it
    if (asksNearby(text, section.mode)) {
      if (!multicast) return setRefused('no-multicast')
      if (!confirmed) return setAskNearby('line')
    }
    setAdding(true)
    try {
      take(await bus.request({ type: 'add-bootstrap', text: text.trim() }, 'bootstrap'))
      setText('')
      setRefused(null)
      toast(t('Node added'))
    } catch (err) {
      setRefused(refusalOf(err))
    } finally {
      setAdding(false)
      setAskPrivate(null)
      setAskNearby(null)
    }
  }

  async function test(node: string) {
    setReaches((now) => ({ ...now, [node]: { state: 'checking', ms: null } }))
    let reach = NOT_TESTED
    try {
      const reply = await bus.request(
        { type: 'test-bootstrap-node', node },
        (message) => reachOf(message)?.node === node
      )
      reach = reachOf(reply)?.reach ?? NOT_TESTED
    } catch {}
    setReaches((now) => (now[node] ? { ...now, [node]: reach } : now))
  }

  async function change(message: bus.Message, done: string) {
    setBusy(true)
    try {
      take(await bus.request(message, 'bootstrap'))
      toast(done)
    } catch (err) {
      toast(
        refusalOf(err) !== 'no-nodes'
          ? t('Couldn’t do that. Try again.')
          : section.modesOn
            ? t('Add a node to use the private DHT only.')
            : t('Add a node to choose a mode.')
      )
    } finally {
      setBusy(false)
      setRemoving(false)
      setAskPrivate(null)
      setAskNearby(null)
    }
  }

  async function remove() {
    await change({ type: 'remove-bootstrap', node: asked }, t('Node removed'))
  }

  async function pick(mode: Mode) {
    if (busy || mode === section.mode) return
    if (mode === 'private') return setAskPrivate('mode')
    if (mode === 'nearby') return setAskNearby('mode')
    await change({ type: 'set-bootstrap-mode', mode }, t('Saved'))
  }

  function useNearby() {
    if (askNearby === 'line') add(true)
    else change({ type: 'set-bootstrap-mode', mode: 'nearby' }, t('Saved'))
  }

  function usePrivate() {
    if (askPrivate === 'line') add(true)
    else change({ type: 'set-bootstrap-mode', mode: 'private' }, t('Saved'))
  }

  async function restartNow() {
    setRestarting(true)
    try {
      await restart()
    } catch {
      setRestarting(false)
      toast(t('Couldn’t do that. Try again.'))
    }
  }

  if (!bootstrap) return null

  const hint =
    refused === 'invalid-node'
      ? t('That isn’t an address. Use host:port, such as 203.0.113.10:49742.')
      : refused === 'too-many-nodes'
        ? t('Capy takes up to {count} nodes. Remove one to add another.', { count: MAX_NODES })
        : refused === 'no-multicast'
          ? t('This phone can’t use the local network only.')
          : refused
            ? t('Couldn’t do that. Try again.')
            : t('A node is given as host:port, such as 203.0.113.10:49742.')

  return (
    <Card style={{ marginTop: 12, gap: 14 }}>
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T size={17} weight={700} accessibilityRole='header' style={{ flex: 1 }}>
            {t('Advanced network')}
          </T>
          {section.count > 0 ? (
            <T size={13} weight={600} muted>
              {String(section.count)}
            </T>
          ) : null}
        </View>
        <T size={13.5} muted lineHeight={19}>
          {t(
            'Add your own bootstrap nodes to join a private network. Most people never need this.'
          )}
        </T>
      </View>

      <View style={{ gap: 6 }}>
        <T size={13} weight={600}>
          {t('Bootstrap node')}
        </T>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Input
            mono
            value={text}
            onChangeText={(value) => {
              setText(value)
              setRefused(null)
            }}
            onSubmitEditing={() => add()}
            placeholder='host:port'
            accessibilityLabel={t('Bootstrap node')}
            autoCapitalize='none'
            autoCorrect={false}
            spellCheck={false}
            returnKeyType='done'
            bad={refused !== null}
            style={{ flex: 1 }}
          />
          <Button
            icon='plus'
            label={t('Add')}
            busy={adding}
            disabled={!sendable(text)}
            onPress={() => add()}
          />
        </View>
        <T
          size={13}
          color={refused ? theme.danger : theme.text3}
          lineHeight={18}
          accessibilityLiveRegion='polite'
          style={{ marginHorizontal: 4 }}
        >
          {hint}
        </T>
      </View>

      {section.empty ? (
        <T size={13} muted>
          {section.mode === 'nearby'
            ? t('No nodes added. Capy finds people on the local network.')
            : t('No nodes added. Capy uses the public network.')}
        </T>
      ) : (
        <View>
          {bootstrap.nodes.map((node, index) => (
            <NodeRow
              key={node}
              node={node}
              reach={reaches[node] ?? NOT_TESTED}
              first={index === 0}
              onTest={() => test(node)}
              onRemove={() => {
                setAsked(node)
                setRemoving(true)
              }}
            />
          ))}
        </View>
      )}

      <View accessibilityRole='radiogroup' accessibilityLabel={t('Mode')} style={{ gap: 10 }}>
        <ModeOption
          title={t('Public DHT plus your nodes')}
          line={t(
            'Capy uses your nodes and the public network. The default when nodes are listed.'
          )}
          on={section.modesOn && section.mode === 'public'}
          disabled={!section.modesOn || busy}
          onPress={() => pick('public')}
        />
        <ModeOption
          title={t('Private DHT only')}
          line={t(
            'Isolated. Capy asks only your nodes, so you reach only people on the same private network.'
          )}
          on={section.privateOn && section.mode === 'private'}
          disabled={!section.privateOn || busy}
          onPress={() => pick('private')}
        />
        {section.nearbyOn ? (
          <ModeOption
            title={t('Local network only')}
            line={t('No internet needed. Capy finds the devices on this Wi-Fi or cable network.')}
            on={section.mode === 'nearby'}
            disabled={busy}
            onPress={() => pick('nearby')}
          />
        ) : null}
      </View>
      {section.privateOn ? null : (
        <T size={13} muted>
          {section.modesOn
            ? t('Add a node to use the private DHT only.')
            : t('Add a node to choose a mode.')}
        </T>
      )}

      {strip ? (
        <Strip
          kind={strip.alert ? undefined : 'accent'}
          icon={strip.alert ? 'alert' : 'wifi'}
          style={{ marginHorizontal: 0, marginBottom: 0 }}
        >
          <T size={13.5} weight={700} color={strip.alert ? undefined : theme.accent}>
            {strip.title}
          </T>
          <T size={13} muted>
            {strip.line}
          </T>
        </Strip>
      ) : null}

      {section.restart ? (
        <Strip kind='accent' icon='info' style={{ marginHorizontal: 0, marginBottom: 0 }}>
          <View style={{ gap: 8, alignItems: 'flex-start' }}>
            <T size={13.5} weight={600} color={theme.accent}>
              {t('Restart Capy to use the new network.')}
            </T>
            <Button
              small
              kind='primary'
              label={t('Restart now')}
              busy={restarting}
              onPress={restartNow}
            />
          </View>
        </Strip>
      ) : null}

      <Strip icon='alert' style={{ marginHorizontal: 0, marginBottom: 0 }}>
        <T size={13.5} weight={700}>
          {t('A wrong node means Capy finds nobody')}
        </T>
        <T size={13} muted>
          {t('If people stop appearing, remove the nodes you added here.')}
        </T>
      </Strip>

      <ConfirmSheet
        visible={removing}
        title={t('Remove this node?')}
        confirmLabel={t('Remove node')}
        danger
        busy={busy}
        foot={
          section.mode === 'nearby'
            ? t('Capy stops asking this node.')
            : t(
                'Capy stops asking this node. With no node left, Capy uses the public network again.'
              )
        }
        onConfirm={remove}
        onClose={() => setRemoving(false)}
      >
        <View
          style={{
            padding: 12,
            borderRadius: 12,
            backgroundColor: theme.surface2,
            borderWidth: 1,
            borderColor: theme.border
          }}
        >
          <T size={14} mono style={{ writingDirection: 'ltr' }}>
            {asked}
          </T>
        </View>
      </ConfirmSheet>

      <ConfirmSheet
        visible={askPrivate !== null}
        title={t('Use the private DHT only?')}
        body={[
          t(
            'Capy stops using the public network to find people. It asks only the nodes you added, so you reach only people on the same private network.'
          )
        ]}
        confirmLabel={t('Use private DHT only')}
        busy={busy || adding}
        onConfirm={usePrivate}
        onClose={() => setAskPrivate(null)}
      >
        <Strip kind='warn' icon='alert' style={{ marginHorizontal: 0, marginBottom: 0 }}>
          <T size={13.5} weight={700} color={theme.warning}>
            {t('When every node is down')}
          </T>
          <T size={13} color={theme.warning}>
            {t('Capy finds nobody new until one answers. Connections that are already open stay.')}
          </T>
        </Strip>
      </ConfirmSheet>

      <ConfirmSheet
        visible={askNearby !== null}
        title={t('Use the local network only?')}
        body={[
          t(
            'Capy stops using the internet to find people. It finds the devices on this network, so you reach only people on the same Wi-Fi or cable network.'
          )
        ]}
        confirmLabel={t('Use local network only')}
        busy={busy || adding}
        onConfirm={useNearby}
        onClose={() => setAskNearby(null)}
      >
        <Strip kind='warn' icon='alert' style={{ marginHorizontal: 0, marginBottom: 0 }}>
          <T size={13.5} weight={700} color={theme.warning}>
            {t('Some things need the internet')}
          </T>
          <T size={13} color={theme.warning}>
            {t('Pushes to phones and Capy’s updates wait until you go back to the public network.')}
          </T>
        </Strip>
      </ConfirmSheet>
    </Card>
  )
}

function NodeRow({
  node,
  reach,
  first,
  onTest,
  onRemove
}: {
  node: string
  reach: Reach
  first: boolean
  onTest: () => void
  onRemove: () => void
}) {
  const theme = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 12,
        paddingVertical: 12,
        borderTopWidth: first ? 0 : 1,
        borderColor: theme.border
      }}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 12,
          backgroundColor: theme.surface2,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <Icon name='server' size={20} color={theme.text2} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
        <T size={15} mono selectable style={{ writingDirection: 'ltr' }}>
          {node}
        </T>
        <Pill reach={reach} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button
            small
            label={t('Test')}
            accessibilityLabel={t('Test {name}', { name: node })}
            busy={reach.state === 'checking'}
            onPress={onTest}
          />
          <Button
            small
            kind='danger'
            label={t('Remove')}
            accessibilityLabel={t('Remove {name}', { name: node })}
            onPress={onRemove}
          />
        </View>
      </View>
    </View>
  )
}

function Pill({ reach }: { reach: Reach }) {
  if (reach.state === 'ok') {
    return (
      <Chip
        kind='ok'
        label={
          reach.ms === null ? t('Reachable') : t('Reachable · {ms} ms', { ms: String(reach.ms) })
        }
      />
    )
  }
  if (reach.state === 'down') return <Chip kind='danger' label={t('Unreachable')} />
  if (reach.state === 'checking') return <Chip kind='accent' label={t('Checking')} />
  return <Chip label={t('Not tested')} />
}

function ModeOption({
  title,
  line,
  on,
  disabled,
  onPress
}: {
  title: string
  line: string
  on: boolean
  disabled: boolean
  onPress: () => void
}) {
  const theme = useTheme()
  useDevPress(title, disabled ? null : onPress)
  return (
    <Pressable
      accessibilityRole='radio'
      accessibilityState={{ checked: on, disabled }}
      accessibilityLabel={title}
      accessibilityHint={line}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: 12,
        padding: 16,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: on ? theme.accentBorder : theme.border,
        backgroundColor: on ? theme.surfaceSelected : pressed ? theme.rowPressed : theme.surface
      })}
    >
      <View
        style={{
          width: 18,
          height: 18,
          marginTop: 2,
          borderRadius: 9,
          borderWidth: 2,
          borderColor: on ? theme.accent : theme.borderMuted,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        {on ? (
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />
        ) : null}
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <T size={15} weight={700} color={disabled && !on ? theme.text3 : theme.text}>
          {title}
        </T>
        <T size={13} muted lineHeight={18}>
          {line}
        </T>
      </View>
    </Pressable>
  )
}
