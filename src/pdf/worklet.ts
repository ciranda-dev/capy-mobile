// The PDF worklet (11.18, 0.0.11): capy-worker's PDF worker (workers/pdf.js, bundled into
// pdf.bundle.js) in a Bare worklet of its own, through src/worker/worklet.ts like the AI's, and
// the client pdfWorker.ts drives it: started when a PDF is presented, terminated when an answer is
// late, after a trap and when presenting stops. Android only: an iPhone's Bare has no WebAssembly,
// and its build carries no bundle (bundle.ts). Like every worklet but the main one, it is suspended
// while Capy is in the background (src/worker/linger.ts), so presenting stops then (state/deck.ts).
import { Platform } from 'react-native'
import FramedStream from 'framed-stream'
import b4a from 'b4a'
import bundle from './bundle'
import { createWorklet, type AnyWorklet } from '../worker/worklet'
import { createPdfWorker, type PdfDriver } from './pdfWorker'

// Whether this phone can present a PDF: Android, in a build with the worklet's bundle
export function available() {
  return Platform.OS === 'android' && typeof bundle === 'string' && bundle.length > 0
}

let worklet: AnyWorklet | null = null
let pipe: FramedStream | null = null

const driver: PdfDriver = {
  start(data, exit) {
    if (!available()) return false
    const made = createWorklet('pdf')
    made.start('/pdf.bundle', bundle, [])
    const framed = new FramedStream(made.IPC)
    framed.on('data', (bytes: Uint8Array) => data(b4a.toString(bytes)))
    framed.on('error', () => {})
    // the worklet's pipe closes when it ends: by itself (out of memory), or terminated
    made.IPC.on('close', () => {
      if (worklet === made) {
        worklet = null
        pipe = null
        exit()
      }
    })
    worklet = made
    pipe = framed
    return true
  },
  stop() {
    const was = worklet
    worklet = null
    pipe = null
    was?.terminate()
  },
  write(text) {
    pipe?.write(text)
  }
}

export const pdfWorker = createPdfWorker({ driver })
