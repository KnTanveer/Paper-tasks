import type { AppData, Goal, Milestone, Op, Repeat, Task } from './types'
import { REPEATS } from './types'

export const TITLE_MAX = 300
const ID_RE = /^[A-Za-z0-9_-]{1,140}$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function cleanTitle(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const title = value.replace(/\s+/g, ' ').trim()
  if (!title) return null
  return title.slice(0, TITLE_MAX)
}

function isRepeat(value: unknown): value is Repeat {
  return typeof value === 'string' && (REPEATS as string[]).includes(value)
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && ID_RE.test(value)
}

function addMonthsClamped(date: Date, months: number): Date {
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth() + months
  const day = date.getUTCDate()
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month, Math.min(day, lastDay)))
}

export function nextRepeatDate(today: string, repeat: Repeat): string {
  const base = DATE_RE.test(today) ? today : new Date().toISOString().slice(0, 10)
  const [y, m, d] = base.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  if (repeat === 'daily') date.setUTCDate(date.getUTCDate() + 1)
  else if (repeat === 'weekly') date.setUTCDate(date.getUTCDate() + 7)
  else if (repeat === 'monthly') {
    const next = addMonthsClamped(date, 1)
    return next.toISOString().slice(0, 10)
  }
  return date.toISOString().slice(0, 10)
}

function findTask(data: AppData, id: string): Task | undefined {
  return data.tasks.find((task) => task.id === id)
}

function findGoal(data: AppData, id: string): Goal | undefined {
  return data.goals.find((goal) => goal.id === id)
}

function minPosition(items: { position: number }[]): number {
  return items.reduce((min, item) => Math.min(min, item.position), 0) - 1
}

function nextTaskPosition(items: { position: number }[]): number {
  return items.reduce((max, item) => Math.max(max, item.position), -1) + 1
}

function maxMilestonePosition(goal: Goal): number {
  return goal.milestones.reduce((max, item) => Math.max(max, item.position), 0) + 1
}

/**
 * Check that an op from the network has the expected shape before it is
 * applied by the client and its offline queue.
 */
export function isValidOp(raw: unknown): raw is Op {
  if (!raw || typeof raw !== 'object') return false
  const op = raw as Record<string, unknown>
  if (!isId(op.opId) || typeof op.at !== 'string' || op.at.length > 40) return false
  switch (op.kind) {
    case 'task.create':
      return (
        isId(op.taskId) &&
        cleanTitle(op.title) !== null &&
        (op.repeat === undefined || isRepeat(op.repeat))
      )
    case 'task.update':
      return (
        isId(op.taskId) &&
        (op.title === undefined || cleanTitle(op.title) !== null) &&
        (op.repeat === undefined || isRepeat(op.repeat))
      )
    case 'task.complete':
      return isId(op.taskId) && typeof op.completed === 'boolean' && typeof op.today === 'string' && DATE_RE.test(op.today)
    case 'task.star':
      return isId(op.taskId) && typeof op.starred === 'boolean'
    case 'task.delete':
      return isId(op.taskId)
    case 'goal.create':
    case 'goal.update':
      return isId(op.goalId) && cleanTitle(op.title) !== null
    case 'goal.delete':
      return isId(op.goalId)
    case 'milestone.create':
    case 'milestone.update':
      return isId(op.goalId) && isId(op.milestoneId) && cleanTitle(op.title) !== null
    case 'milestone.complete':
      return isId(op.goalId) && isId(op.milestoneId) && typeof op.completed === 'boolean'
    case 'milestone.delete':
      return isId(op.goalId) && isId(op.milestoneId)
    default:
      return false
  }
}

/**
 * Apply one operation in place. Every operation is idempotent so a retried
 * offline op cannot create duplicates. Returns true when data changed.
 *
 * Rules:
 * - A completed task is never starred. Completing a starred task clears its star.
 * - A completed task cannot be starred.
 * - Completing a repeating task creates its next open occurrence.
 */
export function applyOp(data: AppData, rawOp: Op): boolean {
  if (!isValidOp(rawOp)) return false
  const op = rawOp
  const at = op.at

  switch (op.kind) {
    case 'task.create': {
      if (findTask(data, op.taskId)) return false
      const title = cleanTitle(op.title)
      if (!title) return false
      data.tasks.push({
        id: op.taskId,
        title,
        completed: false,
        starred: false,
        repeat: op.repeat && isRepeat(op.repeat) ? op.repeat : 'none',
        dueDate: null,
        position: nextTaskPosition(data.tasks),
        createdAt: at,
        updatedAt: at,
        completedAt: null,
      })
      return true
    }

    case 'task.update': {
      const task = findTask(data, op.taskId)
      if (!task) return false
      let changed = false
      if (op.title !== undefined) {
        const title = cleanTitle(op.title)
        if (title && title !== task.title) {
          task.title = title
          changed = true
        }
      }
      if (op.repeat !== undefined && isRepeat(op.repeat) && op.repeat !== task.repeat) {
        task.repeat = op.repeat
        changed = true
      }
      if (changed) task.updatedAt = at
      return changed
    }

    case 'task.complete': {
      const task = findTask(data, op.taskId)
      if (!task) return false
      if (op.completed) {
        if (task.completed) return false
        task.completed = true
        task.completedAt = at
        task.starred = false
        task.updatedAt = at
        if (task.repeat !== 'none') {
          const today = DATE_RE.test(op.today) ? op.today : at.slice(0, 10)
          if (!task.dueDate) task.dueDate = today
          const nextId = `${op.opId}-next`
          if (!findTask(data, nextId)) {
            data.tasks.push({
              id: nextId,
              title: task.title,
              completed: false,
              starred: false,
              repeat: task.repeat,
              dueDate: nextRepeatDate(today, task.repeat),
              position: nextTaskPosition(data.tasks),
              createdAt: at,
              updatedAt: at,
              completedAt: null,
            })
          }
        }
        return true
      }
      if (!task.completed) return false
      task.completed = false
      task.completedAt = null
      task.updatedAt = at
      return true
    }

    case 'task.star': {
      const task = findTask(data, op.taskId)
      // Completed tasks cannot be starred.
      if (!task || task.completed) return false
      if (task.starred === op.starred) return false
      task.starred = op.starred
      task.updatedAt = at
      return true
    }

    case 'task.delete': {
      const index = data.tasks.findIndex((task) => task.id === op.taskId)
      if (index === -1) return false
      const task = data.tasks[index]
      if (task.archived) return false
      // Deleting a completed repeating task hides it from the list, but keeps
      // its completion record so past stats do not disappear.
      if (task.completed && task.repeat !== 'none') {
        task.archived = true
        task.starred = false
        task.updatedAt = at
        return true
      }
      data.tasks.splice(index, 1)
      return true
    }

    case 'goal.create': {
      if (findGoal(data, op.goalId)) return false
      const title = cleanTitle(op.title)
      if (!title) return false
      data.goals.push({
        id: op.goalId,
        title,
        position: minPosition(data.goals),
        createdAt: at,
        updatedAt: at,
        milestones: [],
      })
      return true
    }

    case 'goal.update': {
      const goal = findGoal(data, op.goalId)
      const title = cleanTitle(op.title)
      if (!goal || !title || goal.title === title) return false
      goal.title = title
      goal.updatedAt = at
      return true
    }

    case 'goal.delete': {
      const index = data.goals.findIndex((goal) => goal.id === op.goalId)
      if (index === -1) return false
      data.goals.splice(index, 1)
      return true
    }

    case 'milestone.create': {
      const goal = findGoal(data, op.goalId)
      const title = cleanTitle(op.title)
      if (!goal || !title) return false
      if (goal.milestones.some((item) => item.id === op.milestoneId)) return false
      const milestone: Milestone = {
        id: op.milestoneId,
        goalId: goal.id,
        title,
        completed: false,
        position: maxMilestonePosition(goal),
        createdAt: at,
        updatedAt: at,
      }
      goal.milestones.push(milestone)
      goal.updatedAt = at
      return true
    }

    case 'milestone.update': {
      const goal = findGoal(data, op.goalId)
      const milestone = goal?.milestones.find((item) => item.id === op.milestoneId)
      const title = cleanTitle(op.title)
      if (!goal || !milestone || !title || milestone.title === title) return false
      milestone.title = title
      milestone.updatedAt = at
      goal.updatedAt = at
      return true
    }

    case 'milestone.complete': {
      const goal = findGoal(data, op.goalId)
      const milestone = goal?.milestones.find((item) => item.id === op.milestoneId)
      if (!goal || !milestone || milestone.completed === op.completed) return false
      milestone.completed = op.completed
      milestone.updatedAt = at
      goal.updatedAt = at
      return true
    }

    case 'milestone.delete': {
      const goal = findGoal(data, op.goalId)
      if (!goal) return false
      const index = goal.milestones.findIndex((item) => item.id === op.milestoneId)
      if (index === -1) return false
      goal.milestones.splice(index, 1)
      goal.updatedAt = at
      return true
    }
  }
}

export function applyOps(data: AppData, ops: Op[]): boolean {
  let changed = false
  for (const op of ops) {
    if (applyOp(data, op)) changed = true
  }
  return changed
}
