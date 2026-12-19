// 0.0.4 (item 20): the number on Capy's home-screen icon, as messaging apps show it. The rule,
// pure, so Node tests it: the unread messages of every room on the list, a muted room counting
// only the messages that mention you, a secure room counting nothing (nothing of one leaves the
// app, a number on the icon included), none when everything is read. src/store/badge.ts works it
// out from the rooms store and sets it (expo-notifications' setBadgeCountAsync) whenever Capy's
// JavaScript runs. Each platform then carries that one count where the app's JavaScript can't set it:
// on Android, with Capy behind other apps and Stay connected on, src/push/background.ts also puts it
// on the rooms' notifications (`carry` below), which is where most of Android's launchers read it
// from; on iOS, with the app closed, nothing of Capy's JavaScript runs, and each push its
// Notification Service Extension shows for a room's new messages adds one to the count the app last
// set (badgeAfterPush below, the extension's own rule), until the app runs and sets the exact count
// again.
export type BadgeRoom = {
  listed: boolean // on the room list (named, not broken)
  secure: boolean
  muted: boolean
  unread: number // messages from others newer than the last one read, on any device of yours
  mentions: number // of those, the ones that mention you
}

export const MAX_BADGE = 999 // what a launcher shows at most; more reads as this

// What one room adds to the number
export function countOf(room: BadgeRoom) {
  if (!room.listed || room.secure) return 0
  return room.muted ? Math.max(0, room.mentions) : Math.max(0, room.unread)
}

export function badgeCount(rooms: Iterable<BadgeRoom>) {
  let total = 0
  for (const room of rooms) total += countOf(room)
  return Math.min(total, MAX_BADGE)
}

// Android 8 and later draw an app's badge from its notifications: a dot while one is up on a
// channel that allows it, and as the number (what a Pixel's launcher says of the icon; the icon
// itself where a launcher shows numbers) the numbers of those notifications added up, each counting
// 1 unless it says its own (Android's "Notification badges", "Set custom notification count":
// NotificationCompat.Builder.setNumber, expo-notifications' content `badge`; Launcher3's
// NotificationKeyData counts max(1, number)). Capy posts one notification per room (src/push/background.ts), so
// their numbers share out the app's count: each carries its own room's count, and one of them also
// carries what no notification shows (a room still unread from before Capy left the front, a muted
// room's mentions), so that they add up to the count exactly. The one that carries it keeps it, so a
// new message moves nothing else; the newest posted takes it when none does. A room read meanwhile
// (on another device of yours) has its notification taken away, and the ones whose number changed
// without a new message are posted again silently.
export type Notice = {
  id: string // the room
  own: number // the room's count now (countOf)
  number: number // what its notification up now carries; 0 for one not up yet
  fresh: boolean // posted now for new messages (with its alert), so free to carry any number
}

export type Carry = {
  numbers: Map<string, number> // the notifications that stay or go up, each with its number
  again: string[] // up, and its number changed with no new message: posted again, silently
  gone: string[] // nothing of its room counts any more: taken away
}

// notices: the ones up now, oldest first, then the ones posted now, in the order they go up
export function carry(total: number, notices: readonly Notice[]): Carry {
  const kept = notices.filter((notice) => notice.own > 0)
  const gone = notices.filter((notice) => notice.own <= 0).map((notice) => notice.id)
  let rest = Math.max(0, Math.min(total, MAX_BADGE))
  for (const notice of kept) rest -= notice.own
  rest = Math.max(0, rest)
  const holder =
    kept.find((notice) => !notice.fresh && notice.number > notice.own) ??
    kept.filter((notice) => notice.fresh).pop() ??
    kept[kept.length - 1]
  const numbers = new Map<string, number>()
  const again: string[] = []
  for (const notice of kept) {
    const number = notice.own + (notice === holder ? rest : 0)
    numbers.set(notice.id, number)
    if (!notice.fresh && number !== notice.number) again.push(notice.id)
  }
  return { numbers, again, gone }
}

// What a closed iPhone's icon shows after one push, the rule of
// modules/capy-push/notification-service/NotificationService.swift's Badge (keep the two the same):
// one more than the count the app last wrote for the extension (`stored`), for a push the table
// says counts (src/push/rules.ts countsOnIcon: a room's new messages). null leaves the icon as it
// is: a push that doesn't count (a call that starts, a topic the table doesn't know: a room muted or
// left a moment ago, a log out), or no count written yet (an app not opened since this build was
// installed). A push carries nothing readable, so each message is one push (at most one per room per second,
// capy-worker push.js) and a reply in a thread is one more: the app puts the exact count
// back when it runs.
export function badgeAfterPush(stored: number | null, counts: boolean): number | null {
  if (!counts || stored === null || !Number.isInteger(stored) || stored < 0) return null
  return Math.min(stored + 1, MAX_BADGE)
}
