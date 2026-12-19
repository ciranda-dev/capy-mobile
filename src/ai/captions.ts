import { createElement, Fragment, useEffect, useState } from 'react'
import * as settings from '../store/settings'
import * as ai from './index'

export const CAPTION_LANGUAGES = [
  { id: 'en', label: 'English' },
  { id: 'pt', label: 'Português' },
  { id: 'es', label: 'Español' },
  { id: 'fr', label: 'Français' },
  { id: 'de', label: 'Deutsch' },
  { id: 'it', label: 'Italiano' },
  { id: 'nl', label: 'Nederlands' },
  { id: 'pl', label: 'Polski' },
  { id: 'ru', label: 'Русский' },
  { id: 'uk', label: 'Українська' },
  { id: 'tr', label: 'Türkçe' },
  { id: 'ja', label: '日本語' },
  { id: 'zh', label: '中文' },
  { id: 'ko', label: '한국어' },
  { id: 'hi', label: 'हिन्दी' },
  { id: 'ar', label: 'العربية' }
]

export function labelOf(id: string) {
  return CAPTION_LANGUAGES.find((language) => language.id === id)?.label || id
}

export function target(): string | null {
  const value = settings.get('captionLanguage')
  return typeof value === 'string' &&
    value !== 'off' &&
    CAPTION_LANGUAGES.some((l) => l.id === value)
    ? value
    : null
}

export function modelsFor(to: string) {
  const up = (code: string) => code.toUpperCase()
  const fromEnglish = to === 'en' ? null : 'BERGAMOT_EN_' + up(to)
  const intoEnglish = CAPTION_LANGUAGES.filter(
    (language) => language.id !== 'en' && language.id !== to
  ).map((language) => ({ from: language.id, model: 'BERGAMOT_' + up(language.id) + '_EN' }))
  return { fromEnglish, intoEnglish }
}

const done = new Map<string, string>()
const asked = new Set<string>()
const landed = new Set<() => void>()
const MAX_KEPT = 200

export function useTranslated(text: string, from = '') {
  const to = target()
  const key = to ? to + '\n' + text : ''
  const [, redraw] = useState(0)
  useEffect(() => {
    if (!to || !text || done.has(key) || asked.has(key)) return
    asked.add(key)
    let live = true
    ai.translate(text, { from, to })
      .then((answer: any) => {
        done.set(key, typeof answer?.text === 'string' && answer.text ? answer.text : text)
        while (done.size > MAX_KEPT) done.delete(done.keys().next().value as string)
      })
      .catch(() => done.set(key, text))
      .finally(() => {
        asked.delete(key)
        if (live) redraw((n) => n + 1)
        for (const run of landed) run()
      })
    return () => {
      live = false
    }
  }, [key, text, from, to])
  return (to && done.get(key)) || text
}

export function Translated({ text, from = '' }: { text: string; from?: string }) {
  return createElement(Fragment, null, useTranslated(text, from))
}

export function useAnyTranslated(texts: string[]) {
  const [, redraw] = useState(0)
  useEffect(() => {
    const run = () => redraw((n) => n + 1)
    landed.add(run)
    return () => {
      landed.delete(run)
    }
  }, [])
  const to = target()
  return !!to && texts.some((text) => (done.get(to + '\n' + text) ?? text) !== text)
}
