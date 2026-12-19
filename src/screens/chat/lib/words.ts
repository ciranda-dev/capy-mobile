import { t } from '../../../i18n'
import type { Message } from '../../../store/rooms'
import { textOf } from '../../../store/roomList'
import { capyAsText } from '../data/capy'
import { plainText } from './code'
import { pollOf } from '../../../lib/polls'

export const PHOTO = /^image\/(png|jpeg|gif|webp|avif|bmp)$/
export const VIDEO = /^video\//
export const AUDIO = /^audio\//
export const GIF = 'image/gif'

export function sizeOf(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0) return ''
  if (bytes < 1000) return bytes + ' B'
  if (bytes < 1e6) return Math.round(bytes / 1e3) + ' KB'
  const mb = bytes / 1e6
  if (mb >= 1000) {
    const gb = mb / 1000
    return (gb < 10 ? gb.toFixed(1) : Math.round(gb)) + ' GB'
  }
  return (mb < 10 ? mb.toFixed(1) : Math.round(mb)) + ' MB'
}

export function shortTime(seconds: number) {
  if (seconds < 10) return Math.ceil(seconds) + ' s'
  if (seconds < 60) return Math.min(55, Math.round(seconds / 5) * 5) + ' s'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return minutes + ' min'
  return Math.floor(minutes / 60) + ' h ' + (minutes % 60) + ' min'
}

export function clock(ms: number) {
  const seconds = Math.max(0, Math.round((Number.isFinite(ms) ? ms : 0) / 1000))
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

export function measuredParts({
  speed = null,
  left = null,
  sources = 0
}: {
  speed?: number | null
  left?: number | null
  sources?: number
}) {
  const parts: string[] = []
  if (Number.isFinite(speed) && (speed as number) > 0) {
    parts.push(t('{speed}/s', { speed: sizeOf(speed as number) }))
  }
  if (Number.isFinite(left) && (left as number) > 0) {
    parts.push(t('about {time} left', { time: shortTime(left as number) }))
  }
  if (sources === 1) parts.push(t('from 1 device'))
  else if (Number.isInteger(sources) && sources > 1) {
    parts.push(t('from {count} devices', { count: sources }))
  }
  return parts
}

export type Incoming = {
  state?: string
  refused?: string
  bytes?: number
  size?: number
  speed?: number | null
  left?: number | null
  sources?: number
}

export function incomingText(status: Incoming | null, _author = '') {
  const state = status?.state
  if (state === 'downloading') {
    const lead = t('Downloading · {done} of {size}', {
      done: sizeOf(status!.bytes || 0),
      size: sizeOf(status!.size || 0)
    })
    return [lead, ...measuredParts(status!)].join(' · ')
  }
  if (state === 'waiting') return t('No device connected to you has it yet')
  if (state === 'locked') return t("Waiting for the message's key")
  if (state === 'failed') return t("Couldn't download")
  if (state === 'refused') {
    return status?.refused === 'long'
      ? t('Voice messages are up to 5 minutes, so Capy didn’t take this one in')
      : t('This is heavier than a voice message can be, so Capy didn’t take it in')
  }
  return ''
}

export function whatOf(files: { name?: string; type?: string }[]) {
  const count = files.length
  if (count > 0 && files.every((file) => PHOTO.test(file.type || ''))) {
    return count === 1 ? t('Photo') : t('{count} photos', { count })
  }
  if (count > 0 && files.every((file) => VIDEO.test(file.type || ''))) {
    return count === 1 ? t('Video') : t('{count} videos', { count })
  }
  return count === 1 ? String(files[0].name || kindOf(files[0])) : t('{count} files', { count })
}

export function percentOf(status: Incoming | null) {
  if (!status?.size) return 0
  return Math.min(100, Math.floor(((status.bytes || 0) / status.size) * 100))
}

export function kindOf(file: { name?: string; type?: string }) {
  const name = String(file.name || '')
  const ext = name.includes('.') ? name.split('.').pop()!.toUpperCase() : ''
  if (ext && ext.length <= 5) return ext
  return (String(file.type || '').split('/')[1] || t('file')).toUpperCase().slice(0, 8)
}

export function summaryOf(message: Message) {
  if (message.deleted) return t('Message deleted')
  if (message.locked) return t('Waiting for this message…')
  const poll = pollOf(message)
  if (poll) return t('Poll · {question}', { question: poll.question })
  if (message.sticker) return 'Sticker · ' + message.text
  if (message.voice) return t('Voice message')
  if (message.clip) return t('Video message')
  if (Array.isArray(message.files) && message.files.length) return textOf(message)
  return plainText(typeof message.text === 'string' ? message.text : '', capyAsText)
}
