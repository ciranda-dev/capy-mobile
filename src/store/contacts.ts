import { useSyncExternalStore } from 'react'
import * as bus from '../worker/bus'
import { contactsOf, offersOf, type Contact, type Offer } from '../lib/contacts'

let list: Contact[] | null = null
let offers: Offer[] = []
let failed: string | null = null
let wired = false
const listeners = new Set<() => void>()

const keys = (value: unknown) =>
  Array.isArray(value) ? value.filter((key) => typeof key === 'string') : []

function changed() {
  for (const fn of [...listeners]) fn()
}

function ask() {
  failed = null
  bus.send({ type: 'get-contacts' })
  bus.send({ type: 'get-contact-offers' })
}

function wire() {
  if (wired) return
  wired = true
  bus.on((message) => {
    if (message.type === 'identity') {
      if (message.state === 'ready') ask()
      else {
        list = null
        offers = []
        failed = null
      }
    } else if (message.type === 'contacts') {
      list = contactsOf(message.contacts)
      failed = null
    } else if (message.type === 'contact-offers') {
      offers = offersOf(message.offers)
    } else if (
      message.type === 'error' &&
      (message.request === 'get-contacts' || message.request === 'get-contact-offers')
    ) {
      failed = String(message.message || 'Something went wrong. Try again.')
    } else return
    changed()
  })
  ask()
}

function subscribe(fn: () => void) {
  wire()
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

async function request(...args: Parameters<typeof bus.request>) {
  try {
    return await bus.request(...args)
  } catch (err: any) {
    throw err?.message === 'The worker did not answer'
      ? new Error('Capy didn’t answer. Try again.')
      : err
  }
}

export function refreshContacts() {
  if (wired) ask()
  else wire()
  changed()
}

export function contactOf(key: string) {
  wire()
  return list?.find((contact) => contact.key === key)
}

export function useContacts() {
  return useSyncExternalStore(subscribe, () => list)
}

export function useContactsFailure() {
  return useSyncExternalStore(subscribe, () => failed)
}

export function useOffers() {
  return useSyncExternalStore(subscribe, () => offers)
}

export function useOfferCount() {
  return useSyncExternalStore(subscribe, () => offers.length)
}

export async function setContact(
  key: string,
  fields: { saved?: boolean; blocked?: boolean; nickname?: string; note?: string }
) {
  await request(
    { type: 'set-contact', key, ...fields },
    (answer) => answer.type === 'contact-set' && answer.key === key
  )
}

export async function saveContact(link: string) {
  wire()
  const reply = await request(
    { type: 'contact-save', link },
    (answer) => answer.type === 'contact-saved' && answer.link === link
  )
  return String(reply.key)
}

export async function directRoom(key: string, text?: string) {
  const reply = await request(
    { type: 'contact-direct', key, ...(text ? { text } : {}) },
    (answer) => answer.type === 'contact-room' && answer.key === key,
    { timeout: 120000 }
  )
  return String(reply.roomId)
}

export async function addToRoom(roomId: string, people: string[]) {
  const reply = await request({ type: 'contact-add-to-room', roomId, keys: people }, 'contact-adds')
  return { added: keys(reply.added), already: keys(reply.already) }
}

export function contactCard(reset: boolean) {
  return request({ type: reset ? 'reset-contact-link' : 'get-contact-card' }, 'contact-card')
}

export async function answerOffer(id: string, accept: boolean) {
  const reply = await request(
    { type: 'contact-offer-answer', id, accept },
    (answer) => answer.type === 'contact-offer-answered' && answer.id === id,
    { timeout: 120000 }
  )
  return typeof reply.roomId === 'string' ? reply.roomId : null
}
