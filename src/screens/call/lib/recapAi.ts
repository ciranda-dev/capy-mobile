const HEX = /^[0-9a-f]{64}$/

const listOf = (value: unknown): any[] => (Array.isArray(value) ? value : [])

const clean = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : ''

export type Question = { text: string; momentMs: number | null }

export type Facts = {
  title: string
  you: string
  came: string[]
  minutes: Record<string, unknown> | null
  decisions: string[]
  tasks: { title: string; owner: string; due: string }[]
}

export function missedCall(calls: unknown, me: string | null | undefined) {
  const call = listOf(calls).find((one) => one && one.recap)
  if (!call || !me || !call.endedAt) return null
  return listOf(call.recap.people).includes(me) ? null : call
}

export function mayFollowUp(call: any, me: string | null | undefined) {
  const recap = call?.recap
  if (!me || !recap || !call.endedAt || recap.host !== me) return false
  return (
    hasText(call.minutes) || listOf(recap.decisions).length > 0 || listOf(recap.tasks).length > 0
  )
}

export function factsOf({
  recap,
  minutes,
  me,
  nameOf
}: {
  recap: any
  minutes: any
  me: string | null | undefined
  nameOf: (key: string) => string
}): Facts {
  const named = (owner: unknown) => {
    const text = clean(owner, 200)
    return HEX.test(text) ? nameOf(text) : text
  }
  return {
    title: clean(recap.title, 300) || clean(minutes?.title, 300),
    you: me ? nameOf(me) : '',
    came: listOf(recap.people).map((key) => nameOf(String(key))),
    minutes: minutes
      ? {
          title: minutes.title,
          summary: minutes.summary,
          decisions: minutes.decisions,
          actionItems: minutes.actionItems,
          openQuestions: minutes.openQuestions,
          nextSteps: minutes.nextSteps
        }
      : null,
    decisions: listOf(recap.decisions)
      .map((item) => clean(item?.text, 300))
      .filter(Boolean),
    tasks: listOf(recap.tasks)
      .map((task) => ({
        title: clean(task?.title, 300),
        owner: named(task?.owner),
        due: clean(task?.due, 40)
      }))
      .filter((task) => task.title)
  }
}

function hasText(value: unknown): boolean {
  if (typeof value === 'string') return value.trim() !== ''
  return !!value && typeof value === 'object' && Object.values(value).some(hasText)
}

export function hasFacts(facts: Facts) {
  return hasText(facts.minutes) || facts.decisions.length > 0 || facts.tasks.length > 0
}

export function questionsOf(minutes: any, moments: any): Question[] {
  const heard = listOf(moments?.openQuestions)
  return listOf(minutes?.openQuestions)
    .map((text, i) => ({
      text: typeof text === 'string' ? text.trim() : '',
      momentMs: Number.isFinite(heard[i]?.startMs) ? (heard[i].startMs as number) : null
    }))
    .filter((question) => question.text)
}
