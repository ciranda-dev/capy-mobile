import { t } from '../../i18n'

export type Mode = 'public' | 'private' | 'nearby'
export type Nearby = { host: string | null; nodes: number; blocked: boolean; failed: boolean }
export type Status = { status: string; reason: string; relay: boolean }
export type Tone = 'ok' | 'warn' | 'danger' | 'checking'

const MODES: Mode[] = ['public', 'private', 'nearby']

// the mode the worker runs, not a saved one waiting for a restart
export function runningModeOf(message: unknown): Mode | null {
  const mode = (message as { active?: { mode?: unknown } } | null)?.active?.mode
  return MODES.includes(mode as Mode) ? (mode as Mode) : null
}

// a nearby message with no fields says the worker is back on the public network
export function nearbyOf(message: unknown): Nearby | null {
  const nearby = message as Record<string, unknown> | null
  if (!nearby || typeof nearby !== 'object' || nearby.nodes === undefined) return null
  const nodes = typeof nearby.nodes === 'number' && Number.isFinite(nearby.nodes) ? nearby.nodes : 0
  return {
    host: typeof nearby.host === 'string' && nearby.host ? nearby.host.slice(0, 60) : null,
    nodes: Math.max(0, Math.floor(nodes)),
    blocked: nearby.blocked === true,
    failed: nearby.failed === true
  }
}

function causeOf(nearby: Nearby | null, os: string) {
  if (nearby?.failed) {
    return { title: t('The local network didn’t start'), line: t('Restart Capy to try again.') }
  }
  if (!nearby?.blocked) return null
  return {
    title: t('Capy can’t use the local network'),
    line:
      os === 'ios'
        ? t('Turn Capy on in Settings → Privacy & Security → Local Network, then restart Capy.')
        : t('Let Capy use the local network in its app settings, then restart Capy.')
  }
}

export function nearbyStripOf(nearby: Nearby | null, os: string) {
  if (!nearby) return null
  const why = causeOf(nearby, os)
  if (why) return { alert: true, ...why }
  const others = Math.max(0, nearby.nodes - 1)
  return {
    alert: false,
    title: nearby.host
      ? t('On the local network · {host}', { host: nearby.host })
      : t('On the local network'),
    line:
      others === 0
        ? t('Looking for other devices on this network…')
        : others === 1
          ? t('1 other device found')
          : t('{count} other devices found', { count: others })
  }
}

export function stateOf(
  net: Status | null,
  mode: Mode | null,
  nearby: Nearby | null,
  os: string
): { tone: Tone; title: string; pill: string; line: string } {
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
    case 'nearby':
      // the public mode is here only when the worker moved while the internet is gone
      if (mode === 'public') {
        return {
          tone: 'warn',
          title: t('No internet'),
          pill: t('Using the local network'),
          line: t(
            'Devices on this network still reach you. Capy goes back to the internet when it returns.'
          )
        }
      }
      return {
        tone: 'ok',
        title: t('On the local network'),
        pill: t('Local network only'),
        line: t('Devices on this network reach you directly, without the internet.')
      }
    case 'offline': {
      const why = causeOf(nearby, os)
      if (mode !== 'nearby' && !why) {
        return {
          tone: 'danger',
          title: t('Offline'),
          pill: t('The network isn’t answering'),
          line: t('Check your internet. Messages sync when you are back.')
        }
      }
      return {
        tone: 'danger',
        title: t('Offline'),
        pill: why ? why.title : t('The local network isn’t answering'),
        line: why ? why.line : t('Check your Wi-Fi or cable. Messages sync when you are back.')
      }
    }
    default:
      return {
        tone: 'checking',
        title: t('Checking'),
        pill:
          mode === 'nearby'
            ? t('Local network only')
            : nearby
              ? t('Using the local network')
              : t('Joining the network'),
        line:
          mode === 'nearby' || nearby
            ? t('Looking for other devices on this network…')
            : t('Joining the network')
      }
  }
}

export function testLineOf(
  test: { asked: number | null; answered: number | null } | null,
  { testing, unanswered, local }: { testing: boolean; unanswered: boolean; local: boolean }
) {
  const silent = local
    ? t('The local network didn’t answer.')
    : t('The network didn’t answer. Check your internet.')
  const done = test && test.asked !== null && test.answered !== null ? test : null
  if (testing) return t('Checking the network…')
  if (!done) return unanswered ? silent : ''
  if (done.asked === 0) return t('Not on the network yet. Try again soon.')
  if (done.answered === 0) return silent
  return local ? t('The local network answered.') : t('The network answered. You’re connected.')
}
