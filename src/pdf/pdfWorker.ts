// The phone's client for the PDF worker (11.18, 0.0.11), the desktop's renderer/js/views/call/
// pdf-worker.js: capy-worker's PDF worker, in a worklet of its own (worklet.ts) that reads a
// presented PDF with PDFium compiled to WebAssembly and holds nothing else. The main worker never
// reads a PDF: this phone opens the document in the PDF worklet, asks it for the pages (its own
// stage's, and those somebody in the call wants, which it hands to the main worker), and terminates
// it when an answer is late (DEADLINE, the time to read and parse the file included), when the
// reader broke on the document (a trap), and when presenting stops. A fresh one starts the next
// time one is needed. What the worker says is one JSON object per frame (capy-worker's
// lib/pdfservice.js). Pure: the worklet comes in as a driver, so test/pdf-worker.test.ts runs it.
export const DEADLINE = 5000 // ms the worker has for an answer before it is terminated
export const STARTUP = 15000 // ms a worklet has to start and say it is ready

// What starts, stops and writes to a worklet: `start` makes one and hands what it says to `data`
// and its end to `exit`; false when there is none to make
export type PdfDriver = {
  start(data: (text: string) => void, exit: () => void): boolean
  stop(): void
  write(text: string): void
}

type Timers = {
  setTimeout(fn: () => void, ms: number): unknown
  clearTimeout(timer: unknown): void
}

export type PdfFailure = Error & { reason: string }

// The worker's own reasons ('not-pdf', 'too-big', 'password', 'unreadable', 'page', 'slow',
// 'closed', 'unavailable', 'failed'), or this client's: 'late', 'broken', 'exited', 'stopped'
export function pdfFailure(reason: string): PdfFailure {
  return Object.assign(new Error('PDF: ' + reason), { reason })
}

// After these the worklet is gone, and its document with it
export const LOST = new Set(['late', 'broken', 'exited'])

type Job = { resolve: (msg: any) => void; reject: (err: Error) => void }

export function createPdfWorker({
  driver,
  deadline = DEADLINE,
  startup = STARTUP,
  timers = globalThis as unknown as Timers
}: {
  driver: PdfDriver
  deadline?: number
  startup?: number
  timers?: Timers
}) {
  let ready: Promise<any> | null = null
  let onReady: { resolve: (msg: any) => void; reject: (err: Error) => void } | null = null
  let next = 1
  const waiting = new Map<number, Job>()

  function data(text: string) {
    let msg: any
    try {
      msg = JSON.parse(text)
    } catch {
      return
    }
    if (!msg || typeof msg !== 'object') return
    if (msg.type === 'ready') {
      onReady?.resolve(msg)
      onReady = null
      return
    }
    const job = waiting.get(msg.id)
    if (!job) return
    waiting.delete(msg.id)
    job.resolve(msg)
  }

  function drop(reason: string) {
    ready = null
    onReady?.reject(pdfFailure(reason))
    onReady = null
    for (const job of waiting.values()) job.reject(pdfFailure(reason))
    waiting.clear()
  }

  function kill(reason = 'stopped') {
    if (ready === null) return
    drop(reason)
    driver.stop()
  }

  function within<T>(promise: Promise<T>, reason: string, ms = deadline): Promise<T> {
    return new Promise((resolve, reject) => {
      const timer = timers.setTimeout(() => {
        reject(pdfFailure(reason))
        kill(reason)
      }, ms)
      promise.then(
        (value) => {
          timers.clearTimeout(timer)
          resolve(value)
        },
        (err) => {
          timers.clearTimeout(timer)
          reject(err)
        }
      )
    })
  }

  function start() {
    let started = ready
    if (!started) {
      const made = new Promise((resolve, reject) => (onReady = { resolve, reject }))
      made.catch(() => {})
      ready = started = made
      const exit = () => {
        if (ready === made) drop('exited')
      }
      if (!driver.start(data, exit)) drop('unavailable')
    }
    return within(started, 'late', startup)
  }

  async function request(message: Record<string, unknown>) {
    const hello = await start()
    if (hello.available !== true) throw pdfFailure('unavailable')
    const id = next++
    const answer = new Promise<any>((resolve, reject) => {
      waiting.set(id, { resolve, reject })
      driver.write(JSON.stringify({ ...message, id }))
    })
    const msg = await within(answer, 'late')
    if (msg.ok === false) {
      const reason = typeof msg.reason === 'string' ? msg.reason : 'failed'
      if (reason === 'broken') kill('broken')
      throw pdfFailure(reason)
    }
    return msg
  }

  return {
    async open(path: string, name?: string) {
      const msg = await request({ type: 'open', path, name })
      return { name: String(msg.name), pages: Number(msg.pages) }
    },
    async page(page: number) {
      const msg = await request({ type: 'page', page })
      return { width: Number(msg.width), height: Number(msg.height), data: String(msg.data) }
    },
    close() {
      kill('stopped')
    },
    get running() {
      return ready !== null
    }
  }
}
