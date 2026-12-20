import type { Task } from '../../../store/rooms'

export function assignerOf(task: Task, me: string | undefined) {
  const by = typeof task.assignedBy === 'string' ? task.assignedBy : ''
  if (!by || by === task.owner) return null
  return { key: by, mine: by === me }
}
