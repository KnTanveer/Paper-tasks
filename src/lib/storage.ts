import type { AppData, Op } from '../../shared/types'

export interface SessionUser {
  sub: string
  email: string
  name?: string
}

export interface CachedData {
  data: AppData
  revision: number
}

const PREFIX = 'folio.v1.'

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    if (value === null || value === undefined) localStorage.removeItem(PREFIX + key)
    else localStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    // Storage can be full or blocked. The app still works for this session.
  }
}

export function emptyData(): AppData {
  return { tasks: [], goals: [] }
}

export function cloneData(data: AppData): AppData {
  return JSON.parse(JSON.stringify(data)) as AppData
}

export function loadLastUser(): SessionUser | null {
  return readJson<SessionUser | null>('lastUser', null)
}

export function saveLastUser(user: SessionUser): void {
  writeJson('lastUser', user)
}

export function clearLastUser(): void {
  writeJson('lastUser', null)
}

export function loadCache(sub: string): CachedData | null {
  return readJson<CachedData | null>(`data.${sub}`, null)
}

export function saveCache(sub: string, data: AppData, revision: number): void {
  writeJson(`data.${sub}`, { data, revision } satisfies CachedData)
}

export function loadOutbox(sub: string): Op[] {
  const value = readJson<Op[]>(`outbox.${sub}`, [])
  return Array.isArray(value) ? value : []
}

export function saveOutbox(sub: string, ops: Op[]): void {
  writeJson(`outbox.${sub}`, ops)
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

export function nowIso(): string {
  return new Date().toISOString()
}
