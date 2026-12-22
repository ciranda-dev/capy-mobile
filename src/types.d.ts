declare module 'b4a' {
  export function toString(data: Uint8Array, encoding?: string): string
  export function from(data: string, encoding?: string): Uint8Array
}

declare module 'framed-stream' {
  export default class FramedStream {
    constructor(stream: unknown)
    on(event: 'data', listener: (data: Uint8Array) => void): this
    on(event: 'error', listener: (err: Error) => void): this
    on(event: 'close', listener: () => void): this
    write(data: string): void
    destroy(): void
  }
}

declare module '*.bundle.js' {
  const bundle: string
  export default bundle
}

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
  export const BYTES: Record<string, number> & {
    file: number
    clip: number
    voice: number
    voiceMs: number
  }
  export function lengthOf(text: string, count?: 'units' | 'points'): number
  export function measure(text: string, limit: Limit): { left: number; over: number }
  export function fits(text: string, limit: Limit): boolean
  export function cleanName(name: unknown): string
}
