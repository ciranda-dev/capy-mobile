/* global __DEV__ */
import { AppState, Platform } from 'react-native'
import * as bus from '../worker/bus'
import { native } from './native'
import * as worklet from './worklet'
import { createReorder, createDrawGate, decodable } from './rules'
import { wantOf, onWants } from './wants'
import { heardOf } from './heard'
import { pipShown } from './pip'
import { emitter } from './emitter'
import type { VideoCounts } from './call-counts'
import type { Track } from './types'

const PICTURE_FORMAT = Platform.OS === 'ios' ? 'nv12' : 'rgba'
const knobs = { longest: 640, fps: 30 }
if (__DEV__) (globalThis as any).__capyPictures = knobs
const QUIET_AFTER = 300
const ASK_EVERY = 1000
const SCREEN_SOUND = ':screen'

type Size = { width: number; height: number }

type Voice = {
  reorder: ReturnType<typeof createReorder<string>>
  level: number
  heardAt: number
  from: string
  screen: boolean
}

type Picture = {
  seq: number | null
  waitKey: boolean
  askedAt: number
  gate: ReturnType<typeof createDrawGate>
  drawnAt: number
  size: Size | null
  track: Track
  from: string
}

export function createCallRemote(
  roomId: string,
  count: () => VideoCounts,
  level: (key: string, level: number) => void,
  stopped: () => boolean
) {
  const voices = new Map<string, Voice>()
  const pictures = new Map<string, Picture>()
  const videos = emitter<[string, Track, Size | null]>()

  function fall() {
    const now = performance.now()
    for (const [key, voice] of voices) {
      if (voice.level > 0 && now - voice.heardAt > QUIET_AFTER) {
        voice.level = 0
        level(key, 0)
      }
    }
  }

  function ask(picture: Picture) {
    const now = performance.now()
    if (now - picture.askedAt < ASK_EVERY) return
    picture.askedAt = now
    count().asks++
    bus.send(
      picture.track === 'screen'
        ? { type: 'keyframe', roomId, from: picture.from, track: 'screen' }
        : { type: 'keyframe', roomId, from: picture.from }
    )
  }

  function forgetPicture(stream: string) {
    const picture = pictures.get(stream)
    if (!picture) return
    pictures.delete(stream)
    worklet.post({ type: 'vp8-forget', stream })
    native!.clearFrames(stream)
    videos.emit(picture.from, picture.track, null)
  }

  function forgetVoice(key: string) {
    const voice = voices.get(key)
    if (!voice) return
    voice.reorder.close()
    voices.delete(key)
    worklet.post({ type: 'opus-forget', key })
    native!.forgetPeer(key)
    if (!voice.screen) level(key, 0)
  }

  function hear(key: string, from: string, screen: boolean, seq: number, data: string) {
    let voice = voices.get(key)
    if (!voice) {
      voice = {
        reorder: createReorder<string>((bytes, lost) =>
          worklet.post({ type: 'opus-in', key, lost, data: bytes, t: Date.now() })
        ),
        level: 0,
        heardAt: 0,
        from,
        screen
      }
      voices.set(key, voice)
    }
    count().opusIn++
    voice.reorder.push(seq, data)
  }

  return {
    onVideo: videos.on,
    fall,
    listen() {
      const offs = [
        worklet.on('pcm', (h, payload) => {
          const voice = voices.get(h.key)
          if (!voice || stopped()) return
          native!.playPcm(h.key, payload)
          if (voice.screen) return
          voice.level = h.level
          voice.heardAt = performance.now()
          level(h.key, h.level)
        }),
        worklet.on('picture', (h, payload) => {
          const picture = pictures.get(h.stream)
          if (!picture || stopped()) return
          const now = performance.now()
          const counts = count()
          counts.drawn++
          const gap = now - picture.drawnAt
          if (picture.drawnAt > 0 && gap < 5000) counts.gap = Math.max(counts.gap, gap)
          picture.drawnAt = now
          native!.pushFrame(h.stream, h.width, h.height, payload)
          const size = { width: h.sourceWidth, height: h.sourceHeight }
          if (
            !picture.size ||
            picture.size.width !== size.width ||
            picture.size.height !== size.height
          ) {
            picture.size = size
            videos.emit(picture.from, picture.track, size)
          }
        }),
        worklet.on('vp8-broken', (h) => {
          const picture = pictures.get(h.stream)
          if (!picture) return
          picture.waitKey = true
          ask(picture)
        }),
        onWants(() => {
          for (const picture of pictures.values()) picture.gate.reset()
        })
      ]
      return () => {
        for (const off of offs) off()
      }
    },
    audio({ from, seq, data }: bus.Message) {
      if (typeof from !== 'string' || typeof data !== 'string' || typeof seq !== 'number') return
      hear(from, from, false, seq, data)
    },
    screenAudio({ from, seq, data }: bus.Message) {
      if (typeof from !== 'string' || typeof data !== 'string' || typeof seq !== 'number') return
      hear(from + SCREEN_SOUND, from, true, seq, data)
    },
    video({ from, seq, key, data, track }: bus.Message) {
      if (typeof from !== 'string' || typeof data !== 'string' || typeof seq !== 'number') return
      const which: Track = track === 'screen' ? 'screen' : 'camera'
      const stream = from + '|' + which
      let picture = pictures.get(stream)
      if (!picture) {
        picture = {
          seq: null,
          waitKey: true,
          askedAt: -Infinity,
          gate: createDrawGate({ fps: knobs.fps }),
          drawnAt: 0,
          size: null,
          track: which,
          from
        }
        pictures.set(stream, picture)
      }
      const isKey = key === true
      count().came++
      if (picture.seq !== null) {
        const step = (seq - picture.seq) | 0
        if (step <= 0 && !isKey) return
        if (step > 1) picture.waitKey = true
      }
      picture.seq = seq
      if (picture.waitKey && !isKey) {
        count().waited++
        ask(picture)
        return
      }
      if (!decodable(data, isKey)) {
        picture.waitKey = true
        ask(picture)
        return
      }
      picture.waitKey = false
      const want = wantOf(stream)
      const now = performance.now()
      const show =
        want !== null &&
        (AppState.currentState === 'active' || pipShown()) &&
        picture.gate.take(now)
      worklet.post({
        type: 'vp8-in',
        stream,
        data,
        want,
        format: PICTURE_FORMAT,
        longest: which === 'camera' ? knobs.longest : 0,
        show,
        key: isKey,
        t: now
      })
    },
    keep(people: any[], mine: unknown) {
      const heard = heardOf(people, Array.isArray(mine) ? mine.filter(Boolean) : [])
      for (const [key, voice] of [...voices]) {
        if (!(voice.screen ? heard.screen : heard.voices).has(voice.from)) forgetVoice(key)
      }
      for (const [stream, picture] of [...pictures]) {
        const on = (picture.track === 'screen' ? heard.screen : heard.camera).has(picture.from)
        if (!on) forgetPicture(stream)
      }
    },
    stop() {
      for (const key of [...voices.keys()]) forgetVoice(key)
      for (const stream of [...pictures.keys()]) forgetPicture(stream)
    }
  }
}
