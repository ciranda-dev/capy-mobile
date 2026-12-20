/* global __DEV__ */
import * as bus from '../worker/bus'
import { native } from './native'
import * as worklet from './worklet'
import { createInFlight, createRate, screenShareFor, KEY_GAP_MS, SCREEN } from './rules'

export type ScreenState = 'off' | 'on'
export type ScreenEnd = 'user' | 'system' | 'error' | 'left'
export type ScreenWords = { notification: string; stop: string; ended: string }

type Listener = (state: ScreenState, why: ScreenEnd | null) => void

const MAX_IN_FLIGHT = 2
const listeners = new Set<Listener>()
let current: Share | null = null

export function screenSupported(): boolean {
  try {
    return native?.screenSupported?.() === true
  } catch {
    return false
  }
}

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
  live = false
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

  open() {
    if (this.opened) return
    this.opened = true
    native?.wantScreenFrames?.(true)
    const { roomId, sid } = this
    const frames = native!.addListener('onScreenFrame', () => this.frame())
    const states = native!.addListener('onScreen', ({ state, why }) => {
      if (state === 'on') this.started()
      else if (state === 'off') this.ended(why === 'user' || why === 'error' ? why : 'system')
    })
    this.offs.push(
      () => frames.remove(),
      () => states.remove(),
      worklet.on('cam-none', (h) => {
        if (h.sid === sid) this.inFlight.done()
      }),
      worklet.on('vp8', (h) => {
        if (h.sid !== sid) return
        this.inFlight.done()
        if (!this.live) return
        if (h.key) this.lastKeyAt = performance.now()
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
      this.wantKey = true
      this.rate.ask()
      this.stats.asks++
      return
    }
    if (message.type === 'call' && Array.isArray(message.people)) {
      const me = message.people.find((person: any) => person?.me)
      if (!me) return
      const level = typeof me.quality?.level === 'string' ? me.quality.level : null
      this.rate.update(level, performance.now())
      const audience = me.audience?.screen
      if (Number.isInteger(audience) && audience >= 0) this.audience(audience)
    }
  }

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
    const now = performance.now()
    if (!this.inFlight.take(now)) return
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
