import type { Task } from '../../shared/types'

export type StatsView = 'week' | 'month' | 'year'

export interface StatsBucket {
  key: string
  label: string
  ariaLabel: string
  count: number
}

export interface StatsPeriod {
  title: string
  buckets: StatsBucket[]
  total: number
  max: number
  startKey: string
  endKey: string
}

export interface CompletionItem {
  id: string
  title: string
  time: string
}

export interface CompletionGroup {
  dateKey: string
  dateLabel: string
  items: CompletionItem[]
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function localDateKey(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

function countByDate(tasks: Task[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const task of tasks) {
    if (!task.completed || !task.completedAt) continue
    const date = new Date(task.completedAt)
    if (Number.isNaN(date.getTime())) continue
    const key = localDateKey(date)
    map.set(key, (map.get(key) ?? 0) + 1)
  }
  return map
}

function countByMonth(tasks: Task[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const task of tasks) {
    if (!task.completed || !task.completedAt) continue
    const date = new Date(task.completedAt)
    if (Number.isNaN(date.getTime())) continue
    const key = localDateKey(date).slice(0, 7)
    map.set(key, (map.get(key) ?? 0) + 1)
  }
  return map
}

function formatDayShort(date: Date): string {
  return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`
}

function formatRange(start: Date, end: Date): string {
  const sameYear = start.getFullYear() === end.getFullYear()
  const sameMonth = sameYear && start.getMonth() === end.getMonth()
  if (sameMonth) return `${start.getDate()} – ${end.getDate()} ${MONTHS_SHORT[end.getMonth()]} ${end.getFullYear()}`
  const startText = sameYear ? `${start.getDate()} ${MONTHS_SHORT[start.getMonth()]}` : `${formatDayShort(start)} ${start.getFullYear()}`
  return `${startText} – ${formatDayShort(end)} ${end.getFullYear()}`
}

function weekStart(date: Date): Date {
  // Weeks start on Monday.
  return addDays(startOfDay(date), -((date.getDay() + 6) % 7))
}

function buildBuckets(
  start: Date,
  length: number,
  keyFor: (start: Date, index: number) => string,
  labelFor: (start: Date, index: number) => string,
  ariaFor: (start: Date, index: number) => string,
  counts: Map<string, number>,
): StatsBucket[] {
  const buckets: StatsBucket[] = []
  for (let i = 0; i < length; i += 1) {
    const key = keyFor(start, i)
    buckets.push({ key, count: counts.get(key) ?? 0, label: labelFor(start, i), ariaLabel: `${ariaFor(start, i)}: ${counts.get(key) ?? 0} completed` })
  }
  return buckets
}

export function buildPeriod(view: StatsView, cursor: Date, tasks: Task[]): StatsPeriod {
  const counts = countByDate(tasks)
  let title = ''
  let buckets: StatsBucket[] = []
  let start: Date
  let endExclusive: Date

  if (view === 'week') {
    start = weekStart(cursor)
    endExclusive = addDays(start, 7)
    title = formatRange(start, addDays(start, 6))
    buckets = buildBuckets(
      start,
      7,
      (base, i) => localDateKey(addDays(base, i)),
      (_, i) => DAYS_SHORT[(start.getDay() + i) % 7],
      (base, i) => {
        const day = addDays(base, i)
        return `${DAYS_SHORT[day.getDay()]}, ${formatDayShort(day)}`
      },
      counts,
    )
  } else if (view === 'month') {
    start = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
    const days = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate()
    endExclusive = new Date(start.getFullYear(), start.getMonth() + 1, 1)
    title = `${MONTHS_LONG[start.getMonth()]} ${start.getFullYear()}`
    buckets = buildBuckets(
      start,
      days,
      (base, i) => localDateKey(addDays(base, i)),
      (base, i) => {
        const day = i + 1
        if (day === 1 || day % 5 === 0) return String(day)
        return base.getMonth() === 0 && day === days ? String(day) : ''
      },
      (base, i) => {
        const day = addDays(base, i)
        return `${DAYS_SHORT[day.getDay()]}, ${formatDayShort(day)}`
      },
      counts,
    )
  } else {
    start = new Date(cursor.getFullYear(), 0, 1)
    endExclusive = new Date(cursor.getFullYear() + 1, 0, 1)
    title = String(start.getFullYear())
    buckets = buildBuckets(
      start,
      12,
      (base, i) => `${base.getFullYear()}-${String(i + 1).padStart(2, '0')}`,
      (_, i) => MONTHS_SHORT[i],
      (_, i) => `${MONTHS_LONG[i]} ${start.getFullYear()}`,
      countByMonth(tasks),
    )
  }

  let total = 0
  let max = 0
  for (const bucket of buckets) {
    total += bucket.count
    if (bucket.count > max) max = bucket.count
  }

  return { title, buckets, total, max, startKey: localDateKey(start), endKey: localDateKey(endExclusive) }
}

export function groupCompletions(tasks: Task[], startKey: string, endKey: string): CompletionGroup[] {
  const groups = new Map<string, { date: Date; items: { item: CompletionItem; at: number }[] }>()
  for (const task of tasks) {
    if (!task.completed || !task.completedAt) continue
    const date = new Date(task.completedAt)
    if (Number.isNaN(date.getTime())) continue
    const key = localDateKey(date)
    if (key < startKey || key >= endKey) continue
    const hours = String(date.getHours()).padStart(2, '0')
    const minutes = String(date.getMinutes()).padStart(2, '0')
    const entry = groups.get(key)
    const item = { id: task.id, title: task.title, time: `${hours}:${minutes}` }
    if (entry) entry.items.push({ item, at: date.getTime() })
    else groups.set(key, { date: startOfDay(date), items: [{ item, at: date.getTime() }] })
  }

  return [...groups.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([dateKey, entry]) => ({
      dateKey,
      dateLabel: `${DAYS_LONG[entry.date.getDay()]}, ${entry.date.getDate()} ${MONTHS_SHORT[entry.date.getMonth()]} ${entry.date.getFullYear()}`,
      items: entry.items.sort((a, b) => b.at - a.at).map(({ item }) => item),
    }))
}
