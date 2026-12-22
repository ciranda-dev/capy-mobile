import { native } from '../media/native'
import * as settings from '../store/settings'

const HTTPS = /^https:\/\/[^\s/]+$/
const TOKEN = /^[0-9a-f]{16,256}$/
const ASK_MS = 10000
// what the gateway last took, kept across launches: an unreachable gateway still rings those
const HELD = 'voipHeld'
// the gateway forgets a token 30 days after its last registration
const KEEP_MS = 25 * 24 * 60 * 60 * 1000

type Held = { token: string; topics: string[]; at: number }

// asked once per launch for the same token and rings, whatever the answer, as the watch is
let told = ''
let gone = false

export function voipGateway(url: unknown) {
  return typeof url === 'string' && HTTPS.test(url) ? url : null
}

export function onVoipToken(fn: () => void): () => void {
  if (!native?.setVoip) return () => {}
  const subscription = native.addListener('onVoipToken', () => fn())
  return () => subscription.remove()
}

// the rings that go to the iPhone as calls (CallKit) through the VoIP gateway; none when it has no VoIP (404)
export async function syncVoip(topics: string[], gateway: string | null): Promise<Set<string>> {
  if (!gateway || gone || !native?.setVoip || !native.voipToken) return new Set()
  native.setVoip(true)
  const token = await native.voipToken()
  if (!TOKEN.test(token)) return new Set()
  const sorted = [...new Set(topics)].sort()
  const wanted = token + ' ' + sorted.join(',')
  if (wanted === told) return heldFor(token)
  told = wanted
  const answer = await ask(
    gateway,
    sorted.length > 0 ? 'POST' : 'DELETE',
    sorted.length > 0 ? { token, topics: sorted } : { token }
  )
  if (answer === 'failed') return heldFor(token)
  if (answer === 'gone') gone = true
  hold(answer === 'ok' && sorted.length > 0 ? { token, topics: sorted, at: Date.now() } : null)
  return heldFor(token)
}

export async function stopVoip(gateway: string | null) {
  if (!native?.setVoip || !native.voipToken) return
  const token = await native.voipToken().catch(() => '')
  native.setVoip(false)
  told = ''
  hold(null)
  if (gateway && !gone && TOKEN.test(token)) await ask(gateway, 'DELETE', { token })
}

function heldFor(token: string) {
  const held = settings.get(HELD) as Held | null | undefined
  const fresh = held?.token === token && Date.now() - held.at < KEEP_MS
  return new Set(fresh && Array.isArray(held.topics) ? held.topics : [])
}

// settings tell their listeners on every set, and the push sync is one of them
function hold(next: Held | null) {
  if (JSON.stringify(settings.get(HELD) ?? null) !== JSON.stringify(next)) settings.set(HELD, next)
}

// 'gone': a gateway without VoIP (404, 405); 'refused': the token or the topics (400)
async function ask(
  gateway: string,
  method: 'POST' | 'DELETE',
  body: object
): Promise<'ok' | 'gone' | 'refused' | 'failed'> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ASK_MS)
  try {
    const res = await fetch(gateway + '/v1/push/voip', {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal
    })
    if (res.ok) return 'ok'
    if (res.status === 404 || res.status === 405) return 'gone'
    console.warn('voip: the gateway answered', res.status)
    return res.status === 400 ? 'refused' : 'failed'
  } catch (err) {
    console.warn('voip:', (err as Error)?.message)
    return 'failed'
  } finally {
    clearTimeout(timer)
  }
}
