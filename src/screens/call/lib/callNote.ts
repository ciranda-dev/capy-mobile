import { t } from '../../../i18n'
import { listed } from '../../../lib/listed'

type Shown = { me: boolean; recording: boolean; studio: boolean; voices: boolean; name: string }

function recordingNote(people: Shown[]) {
  const me = people.some((person) => person.me && person.recording)
  const names = people
    .filter((person) => !person.me && person.recording)
    .map((person) => person.name)
  if (names.length === 0) return me ? t('You’re recording') : ''
  const list = listed(me ? [t('You'), ...names] : names).join('')
  return names.length === 1 && !me
    ? t('{name} is recording', { name: list })
    : t('{names} are recording', { names: list })
}

function studioNote(people: Shown[]) {
  const me = people.some((person) => person.me && person.studio)
  const names = people.filter((person) => !person.me && person.studio).map((person) => person.name)
  if (names.length === 0) return me ? t('You’re recording in studio mode') : ''
  const list = listed(me ? [t('You'), ...names] : names).join('')
  return names.length === 1 && !me
    ? t('{name} is recording in studio mode', { name: list })
    : t('{names} are recording in studio mode', { names: list })
}

function voicesNote(people: Shown[]) {
  const names = people.filter((person) => !person.me && person.voices).map((person) => person.name)
  if (names.length === 0) return ''
  return names.length === 1
    ? t('{name}’s computer is telling apart the voices of the people with them', { name: names[0] })
    : t('The computers of {names} are telling apart the voices of the people with them', {
        names: listed(names).join('')
      })
}

// the same note a computer shows: nobody is recorded without knowing
export function callNote(people: Shown[]) {
  const others = people.map((person) => (person.studio ? { ...person, recording: false } : person))
  return [studioNote(people), recordingNote(others), voicesNote(people)].filter(Boolean).join(' · ')
}
