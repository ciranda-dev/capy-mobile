// React Native's URL is partial (no hostname), so the address is read here by hand
import { codeRanges, inCode } from './code'

export const URL_IN_TEXT = /\bhttps?:\/\/[^\s<>"'`]+/gi
export const TRAILING = /[.,;:!?)\]}'"»”’]+$/
export const MAX_URL = 2048
// eslint-disable-next-line no-control-regex
const UNSHOWN = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/
const PARTS = /^(https?):\/\/([^/?#]*)([^#]*)(#.*)?$/i

function parse(text: string) {
  const match = PARTS.exec(text)
  if (!match) return null
  const authority = match[2]
  if (!authority || authority.includes('@')) return null
  const host = authority.replace(/:\d*$/, '').toLowerCase()
  if (!host || /[^a-z0-9.\-[\]:¡-￿]/i.test(host)) return null
  const path = match[3] || '/'
  return {
    protocol: match[1].toLowerCase(),
    host,
    href: match[1].toLowerCase() + '://' + authority.toLowerCase() + path + (match[4] || '')
  }
}

export function linkOf(text: unknown) {
  if (typeof text !== 'string' || text.length === 0 || text.length > MAX_URL) return null
  if (UNSHOWN.test(text) || /\s/.test(text)) return null
  const url = parse(text)
  if (!url) return null
  return url.href.length <= MAX_URL ? url.href : null
}

export type Link = { start: number; end: number; text: string; href: string }

export function linksIn(text: unknown): Link[] {
  if (typeof text !== 'string') return []
  const out: Link[] = []
  for (const match of text.matchAll(URL_IN_TEXT)) {
    const typed = match[0].replace(TRAILING, '')
    const href = linkOf(typed)
    const start = match.index ?? 0
    if (href) out.push({ start, end: start + typed.length, text: typed, href })
  }
  return out
}

export function firstLink(text: unknown) {
  if (typeof text !== 'string') return null
  const code = codeRanges(text)
  for (const match of text.matchAll(URL_IN_TEXT)) {
    const start = match.index ?? 0
    if (inCode(code, start, start + match[0].length)) continue
    const link = match[0].replace(TRAILING, '')
    if (parse(link)) return link
  }
  return null
}

export function hostOf(url: unknown) {
  if (typeof url !== 'string') return ''
  return (parse(url)?.host || '').replace(/^www\./, '')
}
