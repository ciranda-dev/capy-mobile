/* global __DEV__ */
// Your screen in the call you're in (0.0.4 item 6), as the desktop's call.js startScreen and
// camera.js startVideo(…, SCREEN) send theirs (6.1): the native side captures it (Android's
// MediaProjection, iOS's ReplayKit broadcast extension: modules/capy-media CapyScreen), the codec
// worklet turns each picture into VP8 at the screen's settings (up to 10 a second, sharp text over
// smooth motion), and the worker gets `screen` { roomId, on } and `video` { …, track: 'screen' },
// the desktop's own messages, so a desktop (1.0.18) or another phone shows it as anyone's shared
// screen, with their own Minimize (14.27). A keyframe asked for with track 'screen' is this
// share's; the bitrate follows this device's worst link and how many people take the screen (the
// worker's `audience`), and nothing is encoded while nobody does. Never in a secure room: the call
// area doesn't offer it there and start() refuses one. No sound is shared, as on the desktop.
import * as bus from '../worker/bus'
import { native } from './native'
import * as worklet from './worklet'
import { createInFlight, createRate, screenShareFor, KEY_GAP_MS, SCREEN } from './rules'

export type ScreenState = 'off' | 'on'
// Why it ended: 'user' (stopped from Capy), 'system' (the phone ended it: iOS's status bar or
// Control Center, Android's own stop), 'error' (it stopped working), 'left' (the call ended)
export type ScreenEnd = 'user' | 'system' | 'error' | 'left'
// The words the phone's own parts say, in the app's language: Android's ongoing notification and
// its action; iOS's alert when Capy ends the broadcast
export type ScreenWords = { notification: string; stop: string; ended: string }

type Listener = (state: ScreenState, why: ScreenEnd | null) => void

const MAX_IN_FLIGHT = 2 // pictures at the encoder before the next is dropped (camera.js)
const listeners = new Set<Listener>()
let current: Share | null = null

// This build and this phone can share a screen: the module has it, and (iOS) the extension and its
// app group are in the app
export function screenSupported(): boolean {
  try {
    return native?.screenSupported?.() === true
  } catch {
    return false
  }
}

// What the call's More offers: 'yes'; 'no' (this build has it, this phone can't: a simulator, an
// extension iOS didn't load), shown off with its reason; 'none' (a build before 0.0.4), not shown
export function screenSupport(): 'yes' | 'no' | 'none' {
  if (!native?.screenSupported || !native.startScreen) return 'none'
  return screenSupported() ? 'yes' : 'no'
}

export function screenOn(roomId?: string | null): boolean {
  return !!current && current.live && (!roomId || current.roomId === roomId)
}

export function onScreen(fn: Listener): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

function emit(state: ScreenState, why: ScreenEnd | null) {
  for (const fn of listeners) {
    try {
      fn(state, why)
    } catch (err) {
      console.error('media: a screen listener', err)
    }
  }
}

// Asks the phone for the screen (its own sheet or dialog): 'on' once Android's capture runs,
// 'asked' once iOS's broadcast sheet is up (the share starts when the person taps Start Broadcast,
// onScreen 'on'), 'denied' when the person said no. Throws when the phone couldn't start it
export async function startScreen(
  roomId: string,
  { secure, words }: { secure: boolean; words: ScreenWords }
): Promise<'on' | 'asked' | 'denied'> {
  if (secure) throw new Error('A secure room shares no screen')
  if (!native?.startScreen || !screenSupported()) throw new Error('No screen sharing here')
  if (current && current.roomId !== roomId) current.stop('left')
  if (!current) current = new Share(roomId)
  const share = current
  share.open()
  let answer: string
  try {
    answer = await native.startScreen(SCREEN.longest, SCREEN.fps, words)
  } catch (err) {
    if (current === share && !share.live) share.close()
    throw err
  }
  if (answer === 'denied') {
    if (current === share && !share.live) share.close()
    return 'denied'
  }
  return answer === 'on' ? 'on' : 'asked'
}

// Stopped from Capy (Stop, leaving the call, a secure room opened): why says which
export function stopScreen(why: ScreenEnd = 'user') {
  if (!current) {
    native?.stopScreen?.()
    return
  }
  current.stop(why)
}

class Share {
  readonly roomId: string
  readonly sid: string
  live = false // the phone captures it and the worker was told
  private starting = false
  private offs: (() => void)[] = []
  private opened = false
  private seq = 0
  private inFlight = createInFlight({ most: MAX_IN_FLIGHT })
  private wantKey = false
  private lastKeyAt: number | null = null
  private idle = false
  private rate = createRate({ start: SCREEN.start, min: SCREEN.min, max: SCREEN.bitrate })
  private stats = { pictures: 0, vp8Out: 0, asks: 0 }
  private statsTimer: ReturnType<typeof setInterval> | null = null

  constructor(roomId: string) {
    this.roomId = roomId
    this.sid = 'screen:' + roomId
  }

  // Listens for the phone's capture before it is asked, so its 'on' and first frames aren't missed
  open() {
    if (this.opened) return
    this.opened = true
    native?.wantScreenFrames?.(true) // a share before may have ended with nobody taking it
    const { roomId, sid } = this
    const frames = native!.addListener('onScreenFrame', () => this.frame())
    const states = native!.addListener('onScreen', ({ state, why }) => {
      if (state === 'on') this.started()
      else if (state === 'off') this.ended(why === 'user' || why === 'error' ? why : 'system')
    })
    this.offs.push(
      () => frames.remove(),
      () => states.remove(),
      // the encoder answers each picture: its VP8, or 'cam-none' when nothing came of it
      worklet.on('cam-none', (h) => {
        if (h.sid === sid) this.inFlight.done()
      }),
      worklet.on('vp8', (h) => {
        if (h.sid !== sid) return
        this.inFlight.done()
        if (!this.live) return
        if (h.key) this.lastKeyAt = Date.now()
        this.seq = (this.seq + 1) >>> 0
        this.stats.vp8Out++
        bus.send({
          type: 'video',
          roomId,
          seq: this.seq,
          at: h.at,
          key: h.key === true,
          track: 'screen',
          data: h.data
        })
      }),
      bus.on((message) => this.fromWorker(message))
    )
  }

  private fromWorker(message: bus.Message) {
    if (message.roomId !== this.roomId) return
    if (message.type === 'keyframe' && message.track === 'screen') {
      // someone lost a picture of yours: the next one is a keyframe (at most one every KEY_GAP_MS)
      this.wantKey = true
      this.rate.ask()
      this.stats.asks++
      return
    }
    if (message.type === 'call' && Array.isArray(message.people)) {
      const me = message.people.find((person: any) => person?.me)
      if (!me) return
      const level = typeof me.quality?.level === 'string' ? me.quality.level : null
      this.rate.update(level, Date.now())
      const audience = me.audience?.screen
      if (Number.isInteger(audience) && audience >= 0) this.audience(audience)
    }
  }

  // 1.0.15: how many take the screen. Nobody: nothing is packed nor encoded until someone does,
  // who gets a keyframe first; each gets less as there are more (adapt.js shareFor)
  private audience(count: number) {
    const was = this.idle
    this.idle = count === 0
    if (was !== this.idle) native?.wantScreenFrames?.(!this.idle)
    if (was && !this.idle) this.lastKeyAt = null
    this.rate.cap(screenShareFor(count))
  }

  private async started() {
    if (this.live || this.starting) return
    this.starting = true
    try {
      await worklet.request({
        type: 'cam-open',
        sid: this.sid,
        fps: SCREEN.fps,
        keyEvery: SCREEN.keyEvery,
        longest: SCREEN.longest
      })
    } catch (err) {
      console.warn('screen encoder:', (err as Error)?.message)
      this.starting = false
      native?.stopScreen?.()
      this.ended('error')
      return
    }
    this.starting = false
    if (current !== this || !this.opened) return
    this.live = true
    this.lastKeyAt = null
    this.inFlight.reset()
    bus.send({ type: 'screen', roomId: this.roomId, on: true })
    if (__DEV__) {
      this.statsTimer = setInterval(() => {
        console.log('media screen ' + this.roomId.slice(0, 8), JSON.stringify(this.stats))
      }, 5000)
    }
    emit('on', null)
  }

  private frame() {
    const buffer = native?.takeScreenFrame?.()
    if (!buffer || buffer.byteLength < 16 || !this.live || this.idle) return
    const now = Date.now()
    if (!this.inFlight.take(now)) return // behind: dropped rather than fall further behind
    this.stats.pictures++
    const key = this.lastKeyAt === null || (this.wantKey && now - this.lastKeyAt >= KEY_GAP_MS)
    if (key) {
      this.wantKey = false
      this.lastKeyAt = now
    }
    worklet.post(
      { type: 'cam', sid: this.sid, key, bitrate: this.rate.bitrate },
      new Uint8Array(buffer)
    )
  }

  stop(why: ScreenEnd) {
    native?.stopScreen?.()
    this.ended(why)
  }

  private ended(why: ScreenEnd) {
    const was = this.live
    this.close()
    if (was) bus.send({ type: 'screen', roomId: this.roomId, on: false })
    if (was || why !== 'user') emit('off', why)
  }

  close() {
    this.live = false
    if (this.statsTimer) clearInterval(this.statsTimer)
    this.statsTimer = null
    for (const off of this.offs) off()
    this.offs = []
    this.opened = false
    worklet.post({ type: 'cam-close', sid: this.sid })
    if (current === this) current = null
  }
}
