import type { Goal, Milestone, Task } from './types'

export interface GoalProgress {
  done: number
  total: number
  percent: number
  complete: boolean
  next: Milestone | null
}

export function goalProgress(goal: Goal): GoalProgress {
  const total = goal.milestones.length
  const done = goal.milestones.filter((item) => item.completed).length
  const next = goal.milestones.find((item) => !item.completed) ?? null
  return {
    done,
    total,
    percent: total === 0 ? 0 : Math.round((done / total) * 100),
    complete: total > 0 && done === total,
    next,
  }
}

export function sortMilestones(goal: Goal): Milestone[] {
  return [...goal.milestones].sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt))
}

/** Starred open tasks first; other tasks keep the order they were added, so new tasks sit at the bottom. */
export function sortActiveTasks(tasks: Task[]): Task[] {
  return tasks
    .filter((task) => !task.completed && !task.archived)
    .sort((a, b) => {
      if (a.starred !== b.starred) return a.starred ? -1 : 1
      return a.position - b.position || b.createdAt.localeCompare(a.createdAt)
    })
}

export function sortCompletedTasks(tasks: Task[]): Task[] {
  return tasks
    .filter((task) => task.completed && !task.archived)
    .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '') || b.createdAt.localeCompare(a.createdAt))
}

export function sortGoals(goals: Goal[]): Goal[] {
  return [...goals].sort((a, b) => a.position - b.position || b.createdAt.localeCompare(a.createdAt))
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function todayStamp(date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function formatLongDate(date = new Date()): string {
  return `${WEEKDAYS[date.getDay()].toUpperCase()}, ${MONTHS[date.getMonth()].toUpperCase()} ${date.getDate()}`
}

export function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate
  return `${MONTHS[parts[1] - 1]} ${parts[2]}`
}
