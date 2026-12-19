// react-native-bare-kit's Worklet calls JS on every pipe wake, which froze a busy app for seconds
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
  lingerBegin?(): Promise<number>
  lingerEnd?(id: number): Promise<void>
  wakeIn?(id: number, ms: number): void
  cancelWake?(id: number): void
  addListener(event: 'onReadable', fn: (payload: { id: string }) => void): { remove(): void }
  addListener(event: 'onLingerEnd', fn: (payload: { id: number }) => void): { remove(): void }
  addListener(event: 'onWake', fn: (payload: { id: number }) => void): { remove(): void }
}

const native = requireOptionalNativeModule<Native>('CapyWorklet')

type Fn = (...args: any[]) => void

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

  drain() {
    if (this.paused || this.closed) return
    const bytes = native!.take(this.id)
    if (bytes && bytes.byteLength > 0) this.emit('data', new Uint8Array(bytes))
  }
}

const pipes = new Map<string, Pipe>()
const running = new Map<string, Worklet>()

let away = false

function setAway(on: boolean) {
  away = on
  refreshWorklets()
}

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

export function refreshWorklets() {
  for (const worklet of running.values()) worklet.update()
}

const ios = Platform.OS === 'ios'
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
  AppState.addEventListener('change', (state) => linger.change(state))
  if (AppState.currentState === 'background') linger.change('background')
}

export class Worklet {
  readonly IPC: Pipe
  private started = false
  private ended = false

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

export type AnyWorklet = {
  start(filename: string, source: string, args?: string[]): void
  readonly IPC: any
  terminate(): void
}

export function createWorklet(
  id: string,
  options: { memoryLimit?: number; dropAbove?: number } = {}
): AnyWorklet {
  if (native) return new Worklet(id, options)
  return new BareKitWorklet(id, { memoryLimit: options.memoryLimit ?? 0 })
}

export const offThread = native !== null
