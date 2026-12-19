import { Platform } from 'react-native'
import FramedStream from 'framed-stream'
import b4a from 'b4a'
import bundle from './bundle'
import { createWorklet, type AnyWorklet } from '../worker/worklet'
import { createPdfWorker, type PdfDriver } from './pdfWorker'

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
