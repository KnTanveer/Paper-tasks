import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import { applyOps } from '../../shared/ops'
import type { AppData, Goal, Milestone, Op, Repeat, Task } from '../../shared/types'
import type { SessionUser } from './storage'

const SUPABASE_URL = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '').trim()
const SUPABASE_ANON_KEY = ((import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '').trim()

export const backendConfigured = SUPABASE_URL.length > 0 && SUPABASE_ANON_KEY.length > 0

export const supabase: SupabaseClient | null = backendConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null

export class BackendError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BackendError'
  }
}

function client(): SupabaseClient {
  if (!supabase) {
    throw new BackendError('Supabase is not set up. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.')
  }
  return supabase
}

function withTimeout<T>(promise: PromiseLike<T>, timeoutMs = 8000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new BackendError('Request timed out.')), timeoutMs)
    Promise.resolve(promise).then(
      (value) => {
        window.clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        window.clearTimeout(timer)
        reject(error)
      },
    )
  })
}

function errorText(error: unknown): string {
  if (!error) return ''
  if (typeof error === 'string') return error
  if (error instanceof Error) return error.message
  if (typeof error === 'object' && 'message' in error) {
    return String((error as { message: unknown }).message)
  }
  return ''
}

export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  const message = errorText(error)
  return /failed to fetch|networkerror|load failed|fetch failed|timed out|timeout/i.test(message)
}

export function isAuthError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const item = error as { status?: number; code?: string; message?: string }
  if (item.status === 401) return true
  const code = item.code ?? ''
  if (code === 'PGRST301' || code === 'PGRST302' || code === 'PGRST303') return true
  return /jwt|refresh token|not authenticated|auth session missing|invalid claim/i.test(errorText(error))
}

function translateAuthError(error: unknown, fallback: string): string {
  if (isNetworkError(error)) return 'You are offline. Connect to the internet to sign in.'
  const lower = errorText(error).toLowerCase()
  if (lower.includes('invalid login credentials')) return 'Email or password is not correct.'
  if (lower.includes('email not confirmed')) {
    return 'Confirm your email first. Check your inbox for the link, then sign in.'
  }
  if (
    lower.includes('already registered') ||
    lower.includes('already been registered') ||
    lower.includes('user already exists')
  ) {
    return 'An account with this email already exists. Sign in instead.'
  }
  if (
    lower.includes('password should be at least') ||
    lower.includes('password is too short') ||
    lower.includes('weak password')
  ) {
    return 'Use at least 6 characters for the password.'
  }
  if (lower.includes('rate limit') || lower.includes('too many')) {
    return 'Too many attempts. Wait a moment and try again.'
  }
  if (lower.includes('invalid email') || lower.includes('unable to validate email')) {
    return 'Enter a valid email address.'
  }
  return fallback
}

function toSessionUser(user: User): SessionUser {
  const email = user.email ?? ''
  const metaName = typeof user.user_metadata?.name === 'string' ? user.user_metadata.name.trim() : ''
  return { sub: user.id, email, name: metaName || email.split('@')[0] }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const db = client()
  const { data, error } = await withTimeout(db.auth.getSession())
  if (error) throw error
  return data.session?.user ? toSessionUser(data.session.user) : null
}

export async function signInWithEmail(email: string, password: string): Promise<SessionUser> {
  const db = client()
  const { data, error } = await withTimeout(
    db.auth.signInWithPassword({ email: email.trim().toLowerCase(), password }),
  )
  if (error) throw new BackendError(translateAuthError(error, 'Could not sign in. Please try again.'))
  if (!data.session || !data.user) throw new BackendError('Could not sign in. Please try again.')
  return toSessionUser(data.user)
}

export interface SignUpResult {
  user: SessionUser | null
  needsConfirmation: boolean
}

export async function signUpWithEmail(email: string, password: string): Promise<SignUpResult> {
  const db = client()
  const { data, error } = await withTimeout(
    db.auth.signUp({ email: email.trim().toLowerCase(), password }),
  )
  if (error) throw new BackendError(translateAuthError(error, 'Could not create the account. Please try again.'))
  if (!data.session || !data.user) return { user: null, needsConfirmation: true }
  return { user: toSessionUser(data.user), needsConfirmation: false }
}

export async function signOutBackend(): Promise<void> {
  if (!supabase) return
  try {
    await supabase.auth.signOut({ scope: 'local' })
  } catch {
    // The local session is cleared even if the network call fails.
  }
}

/* ---------- App state ---------- */

interface TaskRow {
  user_id: string
  id: string
  title: string
  completed: boolean
  starred: boolean
  repeat: string
  due_date: string | null
  position: number
  created_at: string
  updated_at: string
  completed_at: string | null
  archived: boolean
}

interface GoalRow {
  user_id: string
  id: string
  title: string
  position: number
  created_at: string
  updated_at: string
}

interface MilestoneRow {
  user_id: string
  id: string
  goal_id: string
  title: string
  completed: boolean
  position: number
  created_at: string
  updated_at: string
}

function rowRepeat(value: string): Repeat {
  return value === 'daily' || value === 'weekly' || value === 'monthly' ? value : 'none'
}

function iso(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toISOString()
}

function isoOrNull(value: string | null): string | null {
  return value ? iso(value) : null
}

function toTask(row: TaskRow): Task {
  return {
    id: row.id,
    title: row.title,
    completed: Boolean(row.completed),
    starred: Boolean(row.starred),
    repeat: rowRepeat(row.repeat),
    dueDate: row.due_date,
    position: Number(row.position),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    completedAt: isoOrNull(row.completed_at),
    archived: Boolean(row.archived),
  }
}

function toTaskRow(userId: string, task: Task): TaskRow {
  return {
    user_id: userId,
    id: task.id,
    title: task.title,
    completed: task.completed,
    starred: task.starred,
    repeat: task.repeat,
    due_date: task.dueDate,
    position: task.position,
    created_at: task.createdAt,
    updated_at: task.updatedAt,
    completed_at: task.completedAt,
    archived: Boolean(task.archived),
  }
}

function toGoalRow(userId: string, goal: Goal): GoalRow {
  return {
    user_id: userId,
    id: goal.id,
    title: goal.title,
    position: goal.position,
    created_at: goal.createdAt,
    updated_at: goal.updatedAt,
  }
}

function toMilestoneRow(userId: string, goalId: string, item: Milestone): MilestoneRow {
  return {
    user_id: userId,
    id: item.id,
    goal_id: goalId,
    title: item.title,
    completed: item.completed,
    position: item.position,
    created_at: item.createdAt,
    updated_at: item.updatedAt,
  }
}

function snapshot(data: AppData): Map<string, string> {
  const map = new Map<string, string>()
  for (const task of data.tasks) map.set(`t:${task.id}`, JSON.stringify(task))
  for (const goal of data.goals) {
    const { milestones, ...rest } = goal
    map.set(`g:${goal.id}`, JSON.stringify(rest))
    for (const item of milestones) map.set(`m:${item.id}`, JSON.stringify(item))
  }
  return map
}

export async function fetchState(userId: string): Promise<{ data: AppData; revision: number }> {
  const db = client()
  const [tasksRes, goalsRes, milestonesRes, revisionRes] = await withTimeout(
    Promise.all([
      db.from('tasks').select('*').eq('user_id', userId),
      db.from('goals').select('*').eq('user_id', userId),
      db.from('milestones').select('*').eq('user_id', userId),
      db.from('user_state').select('revision').eq('user_id', userId).maybeSingle(),
    ]),
  )
  if (tasksRes.error) throw tasksRes.error
  if (goalsRes.error) throw goalsRes.error
  if (milestonesRes.error) throw milestonesRes.error
  if (revisionRes.error) throw revisionRes.error

  const tasks = ((tasksRes.data ?? []) as TaskRow[]).map(toTask)

  const milestonesByGoal = new Map<string, Milestone[]>()
  for (const row of (milestonesRes.data ?? []) as MilestoneRow[]) {
    const item: Milestone = {
      id: row.id,
      goalId: row.goal_id,
      title: row.title,
      completed: Boolean(row.completed),
      position: Number(row.position),
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
    }
    const list = milestonesByGoal.get(row.goal_id)
    if (list) list.push(item)
    else milestonesByGoal.set(row.goal_id, [item])
  }

  const goals = ((goalsRes.data ?? []) as GoalRow[]).map((row) => ({
    id: row.id,
    title: row.title,
    position: Number(row.position),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    milestones: milestonesByGoal.get(row.id) ?? [],
  }))

  const revisionValue = (revisionRes.data as { revision?: number | string } | null)?.revision
  return { data: { tasks, goals }, revision: revisionValue === undefined ? 0 : Number(revisionValue) }
}

export async function pushOps(userId: string, ops: Op[]): Promise<{ data: AppData; revision: number }> {
  const db = client()
  const current = await fetchState(userId)
  const before = snapshot(current.data)
  const changed = applyOps(current.data, ops)
  if (!changed) return current

  const after = snapshot(current.data)
  const tasks = current.data.tasks.filter((task) => before.get(`t:${task.id}`) !== after.get(`t:${task.id}`))
  const goals = current.data.goals.filter((goal) => before.get(`g:${goal.id}`) !== after.get(`g:${goal.id}`))
  const milestones: { goalId: string; item: Milestone }[] = []
  for (const goal of current.data.goals) {
    for (const item of goal.milestones) {
      if (before.get(`m:${item.id}`) !== after.get(`m:${item.id}`)) milestones.push({ goalId: goal.id, item })
    }
  }

  const deletedTasks: string[] = []
  const deletedGoals: string[] = []
  const deletedMilestones: string[] = []
  for (const key of before.keys()) {
    if (after.has(key)) continue
    const type = key.slice(0, 1)
    const id = key.slice(2)
    if (type === 't') deletedTasks.push(id)
    else if (type === 'g') deletedGoals.push(id)
    else if (type === 'm') deletedMilestones.push(id)
  }

  if (goals.length > 0) {
    const { error } = await db.from('goals').upsert(goals.map((goal) => toGoalRow(userId, goal)), { onConflict: 'user_id,id' })
    if (error) throw error
  }
  if (tasks.length > 0) {
    const { error } = await db.from('tasks').upsert(tasks.map((task) => toTaskRow(userId, task)), { onConflict: 'user_id,id' })
    if (error) throw error
  }
  if (milestones.length > 0) {
    const { error } = await db
      .from('milestones')
      .upsert(milestones.map(({ goalId, item }) => toMilestoneRow(userId, goalId, item)), { onConflict: 'user_id,id' })
    if (error) throw error
  }
  if (deletedMilestones.length > 0) {
    const { error } = await db.from('milestones').delete().eq('user_id', userId).in('id', deletedMilestones)
    if (error) throw error
  }
  if (deletedGoals.length > 0) {
    const { error } = await db.from('goals').delete().eq('user_id', userId).in('id', deletedGoals)
    if (error) throw error
  }
  if (deletedTasks.length > 0) {
    const { error } = await db.from('tasks').delete().eq('user_id', userId).in('id', deletedTasks)
    if (error) throw error
  }

  const nextRevision = current.revision + 1
  const { error: revisionError } = await db
    .from('user_state')
    .upsert({ user_id: userId, revision: nextRevision, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
  if (revisionError) throw revisionError
  return { data: current.data, revision: nextRevision }
}
