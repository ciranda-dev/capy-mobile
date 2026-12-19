// Captions translated on this phone (the desktop's 8.3, Settings → Notes & AI → "Translate captions
// to"): each caption line goes to the AI worklet, which translates it with the Bergamot models that
// are on the phone (through English for a pair that has no model of its own) and never with the LLM,
// in a call or not; a line whose models aren't here comes back as it was, and nothing downloads by
// itself (Settings has a Download for each model). The line said shows where nothing is here.
import { createElement, Fragment, useEffect, useState } from 'react'
import * as settings from '../store/settings'
import * as ai from './index'

// The languages captions can be translated to (the desktop's CAPTION_LANGUAGES): QVAC's Bergamot
// models go from English to each and back. Their names are each language's own, never translated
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

// The language captions go to, or null (off)
export function target(): string | null {
  const value = settings.get('captionLanguage')
  return typeof value === 'string' &&
    value !== 'off' &&
    CAPTION_LANGUAGES.some((l) => l.id === value)
    ? value
    : null
}

// The Bergamot models a target needs, as Settings lists them: the one from English first, then one
// into English from each other language (a caption in it goes through English)
export function modelsFor(to: string) {
  const up = (code: string) => code.toUpperCase()
  const fromEnglish = to === 'en' ? null : 'BERGAMOT_EN_' + up(to)
  const intoEnglish = CAPTION_LANGUAGES.filter(
    (language) => language.id !== 'en' && language.id !== to
  ).map((language) => ({ from: language.id, model: 'BERGAMOT_' + up(language.id) + '_EN' }))
  return { fromEnglish, intoEnglish }
}

const done = new Map<string, string>() // `${to}\n${text}` -> the translation (or the text)
const asked = new Set<string>()
const landed = new Set<() => void>() // useAnyTranslated's redraws
const MAX_KEPT = 200

// A caption line as it shows: translated when a target is picked and the phone has its models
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

// The same as a piece of text, for a caption that is drawn inside a <T>
export function Translated({ text, from = '' }: { text: string; from?: string }) {
  return createElement(Fragment, null, useTranslated(text, from))
}

// Whether any of these caption lines shows a translation rather than the words said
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
