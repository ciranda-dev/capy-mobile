import { Platform, Share } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { File, Paths } from 'expo-file-system'
import { t, lang, capital } from '../../../i18n'
import { timeOf } from '../../../store/format'
import { nameOf } from '../state/calls'
import { toast } from '../state/toast'
import { clock, lengthOf } from '../lib/clock'
import { isObject, listOf, numberOf, textOf } from '../lib/safe'
import { cleanView, minutesOf, type Question } from '../lib/questions'

export function whenOf(notes: any) {
  const start = new Date(numberOf(notes.startedAt))
  const day =
    start.toDateString() === new Date().toDateString()
      ? t('Today')
      : capital(
          start.toLocaleDateString(lang, { weekday: 'short', day: 'numeric', month: 'short' })
        )
  const length = notes.endedAt
    ? ' · ' + lengthOf(notes.endedAt - notes.startedAt)
    : ' · ' + t('still going')
  const people = listOf(notes.people).length
  return (
    day +
    ', ' +
    timeOf(numberOf(notes.startedAt)) +
    length +
    ' · ' +
    (people === 1 ? t('1 person') : t('{count} people', { count: people }))
  )
}

export function minutesText(roomId: string, notes: any, title: string) {
  const m = notes.minutes || {}
  const lines: string[] = [
    '# ' + (textOf(m.title, 300) || title),
    '',
    whenOf(notes),
    '',
    textOf(m.summary, 4000),
    ''
  ]
  const list = (heading: string, items: unknown, format: (entry: any) => string) => {
    const all = listOf(items)
    if (all.length === 0) return
    lines.push('## ' + heading, '')
    for (const entry of all) lines.push(format(entry))
    lines.push('')
  }
  list(t('Attendees'), notes.people, (p) => '- ' + nameOf(roomId, p.key))
  list(
    t('Agenda'),
    m.agenda,
    (a) => '- [' + (a.covered ? 'x' : ' ') + '] ' + a.title + (a.summary ? ': ' + a.summary : '')
  )
  list(t('Decisions'), m.decisions, (text) => '- ' + text)
  list(
    t('Action items'),
    m.actionItems,
    (a) => '- [ ] ' + a.task + (a.owner ? ' — ' + a.owner : '') + (a.due ? ' (' + a.due + ')' : '')
  )
  const asked = minutesOf(cleanView(notes).questions)
  list(t('Questions'), [...asked.answered, ...asked.open], (question: Question) => {
    const more = [
      question.answeredMs !== null ? clock(question.answeredMs) : '',
      votesOf(question.votes)
    ]
      .filter(Boolean)
      .join(' · ')
    return (
      '- [' +
      (question.answered ? 'x' : ' ') +
      '] ' +
      question.text +
      (more ? ' (' + more + ')' : '')
    )
  })
  list(t('Topics'), m.topics, (topic) => '- **' + topic.title + '**: ' + topic.summary)
  list(t('Open questions'), m.openQuestions, (text) => '- ' + text)
  list(t('Next steps'), m.nextSteps, (text) => '- ' + text)
  return lines.join('\n').trim() + '\n'
}

export function votesOf(count: number) {
  if (count === 0) return ''
  return count === 1 ? t('1 vote') : t('{count} votes', { count })
}

export function transcriptText(roomId: string, notes: any, title: string) {
  const lines: (string | { at: string; name: string; words: string[] })[] = [
    title,
    whenOf(notes),
    ''
  ]
  let last: any = null
  let turn: { at: string; name: string; words: string[] } | null = null
  for (const segment of listOf(notes.segments).filter(isObject)) {
    if (!segment.text) continue
    if (
      !last ||
      last.key !== segment.key ||
      last.voice !== segment.voice ||
      segment.startMs - last.endMs > 1500
    ) {
      turn = {
        at: clock(segment.startMs),
        name: segment.name || nameOf(roomId, segment.key),
        words: []
      }
      lines.push(turn)
    }
    turn!.words.push(segment.text)
    last = segment
  }
  return (
    lines
      .map((line) =>
        typeof line === 'string' ? line : `[${line.at}] ${line.name}: ${line.words.join(' ')}`
      )
      .join('\n')
      .trim() + '\n'
  )
}

export function fileName(title: string) {
  const name = String(title)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 60)
  return name || t('Call')
}

export async function copy(text: string) {
  try {
    await Clipboard.setStringAsync(text)
    toast(t('Copied'))
  } catch {
    toast(t("Couldn't copy"))
  }
}

export async function saveText(name: string, text: string) {
  try {
    if (Platform.OS === 'ios') {
      const file = new File(Paths.cache, name + '.txt')
      if (file.exists) file.delete()
      file.create()
      file.writeSync(text)
      await Share.share({ url: file.uri, title: name })
    } else {
      await Share.share({ message: text, title: name })
    }
  } catch {
    toast(t("Couldn't copy"))
  }
}
