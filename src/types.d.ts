declare module 'b4a' {
  export function toString(data: Uint8Array, encoding?: string): string
}

declare module 'framed-stream' {
  export default class FramedStream {
    constructor(stream: unknown)
    on(event: 'data', listener: (data: Uint8Array) => void): this
    on(event: 'error', listener: (err: Error) => void): this
    write(data: string): void
    destroy(): void
  }
}

declare module '*.bundle.js' {
  const bundle: string
  export default bundle
}

// The worker's limits table (16w), required as it is: capy-worker exports ./lib/* for the phone
declare module 'capy-worker/lib/limits' {
  export type Limit = {
    min?: number
    max: number
    count?: 'units' | 'points'
    units?: number
    line?: boolean
    lines?: number
  }
  export const TEXT: Record<string, Limit>
  export const COUNT: Record<string, number>
  // Sizes in bytes (1.0.15): file, an ordinary message's file; clip, a video or voice message as
  // recorded; voice and voiceMs, a voice message's bytes and length
  export const BYTES: Record<string, number> & {
    file: number
    clip: number
    voice: number
    voiceMs: number
  }
  export function lengthOf(text: string, count?: 'units' | 'points'): number
  export function measure(text: string, limit: Limit): { left: number; over: number }
  export function fits(text: string, limit: Limit): boolean
}
