// Capy's Bare worklets: the worker (bus.ts), the codec worklet (src/media/worklet.ts) and the AI's
// (src/ai/client.ts). Each is started by modules/capy-worklet with Bare Kit's own API, which reads
// and writes its pipe off the JavaScript thread and tells this thread once per batch of bytes.
//
// Why not react-native-bare-kit's Worklet: its binding calls JavaScript back on every wake of the
// pipe's dispatch source (iOS) or looper (Android), and those wake again and again for as long as
// the pipe stays readable or writable, i.e. until JavaScript gets to it. So whenever this thread
// was busy (a screen rendering, a call's 300 messages a second) it was handed thousands of
// callbacks to run, fell further behind, and the app froze for seconds: measured on the iOS
// simulator in a call, the JavaScript thread busy 85% of the time and stalls of 5 to 13 s; the
// same call through this module: 18%. A build without the module (an older native app running a
// newer bundle) still gets react-native-bare-kit's.
import { AppState, Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo-modules-core'
import { Worklet as BareKitWorklet } from 'react-native-bare-kit'
import { ANDROID_MOST_MS, IOS_MOST_MS, busy, createLinger, suspends } from './linger'

type Native = {
  create(id: string, memoryLimit: number, dropAbove: number): void
  start(id: string, filename: string, source: string, args: string[]): Promise<void>
  write(id: string, data: Uint8Array): boolean
  take(id: string): ArrayBuffer | null
  suspend(id: string): void
  resume(id: string): void
  terminate(id: string): void
  lingerBegin?(): Promise<number> // iOS: a background task's id, -1 for none (builds since 0.0.3)
  lingerEnd?(id: number): Promise<void>
  wakeIn?(id: number, ms: number): void // Android: onWake after ms, timers or not (since 0.0.3)
  cancelWake?(id: number): void
  addListener(event: 'onReadable', fn: (payload: { id: string }) => void): { remove(): void }
  addListener(event: 'onLingerEnd', fn: (payload: { id: number }) => void): { remove(): void }
  addListener(event: 'onWake', fn: (payload: { id: number }) => void): { remove(): void }
}

const native = requireOptionalNativeModule<Native>('CapyWorklet')

type Fn = (...args: any[]) => void

// The worklet's end of things as FramedStream uses a stream: 'data', 'drain', 'end', 'error' and
// 'close'; write (never refused: the native side queues, in order), pause, resume and destroy
export class Pipe {
  private events = new Map<string, Set<Fn>>()
  private paused = false
  private closed = false

  constructor(private readonly id: string) {}

  on(event: string, fn: Fn) {
    let set = this.events.get(event)
    if (!set) {
      set = new Set()
      this.events.set(event, set)
    }
    set.add(fn)
    return this
  }

  emit(event: string, ...args: any[]) {
    for (const fn of [...(this.events.get(event) ?? [])]) fn(...args)
  }

  write(data: Uint8Array) {
    if (this.closed) return false
    native!.write(this.id, data)
    return true
  }

  end() {}

  pause() {
    this.paused = true
  }

  resume() {
    if (!this.paused) return
    this.paused = false
    this.drain()
  }

  destroy(err?: Error | null) {
    if (this.closed) return
    this.closed = true
    if (err) this.emit('error', err)
    this.emit('close')
  }

  // What the worklet wrote since the last time, in one piece
  drain() {
    if (this.paused || this.closed) return
    const bytes = native!.take(this.id)
    if (bytes && bytes.byteLength > 0) this.emit('data', new Uint8Array(bytes))
  }
}

const pipes = new Map<string, Pipe>()
const running = new Map<string, Worklet>()

// The worklets are suspended (Capy in the back, and nothing on its way: linger.ts), all but the
// worker while Stay connected keeps it (below)
let away = false

function setAway(on: boolean) {
  away = on
  refreshWorklets()
}

// Android's Stay connected in the background (src/push/stay.ts): while its foreground service
// runs, the worker is not suspended with Capy in the back, so it stays connected to the rooms'
// peers and what they send reaches the phone (src/push/background.ts posts it). 0.0.4 suspended it
// all the same, a few seconds after Capy left the screen: the service kept an idle process alive,
// the peers saw the phone go offline and no message ever came (linger.ts `suspends`)
const keepers = new Set<() => boolean>()

function keptAwake() {
  for (const check of keepers) {
    try {
      if (check()) return true
    } catch {}
  }
  return false
}

export function keepWorkerWhile(check: () => boolean) {
  keepers.add(check)
  refreshWorklets()
  return () => {
    keepers.delete(check)
    refreshWorklets()
  }
}

// Each worklet suspended or running again as things stand now (Capy in the back, Stay connected)
export function refreshWorklets() {
  for (const worklet of running.values()) worklet.update()
}

const ios = Platform.OS === 'ios'
// Android's timers, woken natively: React Native runs no JavaScript timer in the background
const wakes = new Map<number, () => void>()
let nextWake = 0
const androidTimers = !ios && !!native?.wakeIn

function wakeIn(fn: () => void, ms: number) {
  const id = ++nextWake
  wakes.set(id, fn)
  native!.wakeIn!(id, ms)
  return id
}

function cancelWake(id: number) {
  if (!wakes.delete(id)) return
  native!.cancelWake?.(id)
}

// `fn` after `ms`, also with Capy in the background on Android (the native wake, builds since
// 0.0.3), where a setTimeout waits for Capy to come back to the front. Returns its cancel
export function wakeAfter(fn: () => void, ms: number): () => void {
  if (!androidTimers) {
    const timer = setTimeout(fn, ms)
    return () => clearTimeout(timer)
  }
  const id = wakeIn(fn, ms)
  return () => cancelWake(id)
}

export const linger = createLinger({
  busy,
  away: setAway,
  // iOS: a background task; Android: its few seconds before the freezer, with the native wake. A
  // build without them: suspended at once, as before
  begin: () => {
    if (!ios) return Promise.resolve(androidTimers ? 0 : null)
    if (!native?.lingerBegin) return Promise.resolve(null)
    return native.lingerBegin().then((id) => (id >= 0 ? id : null))
  },
  end: (id) => {
    if (ios) native?.lingerEnd?.(id).catch(() => {})
  },
  most: ios ? IOS_MOST_MS : ANDROID_MOST_MS,
  ...(androidTimers && {
    later: wakeIn,
    cancel: (id: unknown) => cancelWake(id as number)
  })
})

if (native) {
  native.addListener('onReadable', ({ id }) => {
    pipes.get(id)?.drain()
    linger.poke()
  })
  native.addListener('onLingerEnd', ({ id }) => linger.expired(id))
  native.addListener('onWake', ({ id }) => {
    const fn = wakes.get(id)
    wakes.delete(id)
    fn?.()
  })
  // As react-native-bare-kit did: a worklet is suspended with Capy in the back, resumed in front
  // (a worklet that is busy, a call, cancels its own suspension), once nothing is on its way
  AppState.addEventListener('change', (state) => linger.change(state))
  if (AppState.currentState === 'background') linger.change('background')
}

export class Worklet {
  readonly IPC: Pipe
  private started = false
  private ended = false

  // id: one worklet per id (a new one ends the one before). dropAbove > 0: writes that would
  // queue more than that many bytes for a worklet that is behind are dropped whole (media frames)
  constructor(
    private readonly id: string,
    { memoryLimit = 0, dropAbove = 0 }: { memoryLimit?: number; dropAbove?: number } = {}
  ) {
    running.get(id)?.terminate()
    native!.create(id, memoryLimit, dropAbove)
    this.IPC = new Pipe(id)
    pipes.set(id, this.IPC)
  }

  start(filename: string, source: string, args: string[] = []) {
    if (this.started) throw new Error('Worklet has already been started')
    this.started = true
    running.set(this.id, this)
    native!
      .start(this.id, filename, source, args)
      .then(() => {
        if (!this.ended) this.update()
      })
      .catch((err: Error) => {
        if (!this.ended) this.IPC.destroy(err)
      })
  }

  update() {
    if (this.ended) return
    if (suspends(this.id, away, keptAwake())) native!.suspend(this.id)
    else native!.resume(this.id)
  }

  terminate() {
    if (this.ended) return
    this.ended = true
    if (running.get(this.id) === this) running.delete(this.id)
    if (pipes.get(this.id) === this.IPC) pipes.delete(this.id)
    native!.terminate(this.id)
    this.IPC.destroy()
  }
}

// What every caller needs of a worklet: start, its pipe, an end
export type AnyWorklet = {
  start(filename: string, source: string, args?: string[]): void
  readonly IPC: any
  terminate(): void
}

// The worklet for `id`: this module's, or react-native-bare-kit's in a build without it
export function createWorklet(
  id: string,
  options: { memoryLimit?: number; dropAbove?: number } = {}
): AnyWorklet {
  if (native) return new Worklet(id, options)
  return new BareKitWorklet(id, { memoryLimit: options.memoryLimit ?? 0 })
}

// Whether the worklets' pipes are handled off the JavaScript thread (this module in the build)
export const offThread = native !== null
