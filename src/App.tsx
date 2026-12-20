import { useEffect, useRef, useState } from 'react'
import type { AppData, Op } from '../shared/types'
import { applyOp } from '../shared/ops'
import { GoalsPage } from './pages/GoalsPage'
import { TasksPage } from './pages/TasksPage'
import { AuthScreen } from './pages/AuthScreen'
import { StatsModal } from './pages/StatsModal'
import {
  fetchState as fetchRemoteState,
  getSessionUser,
  isAuthError,
  isNetworkError,
  pushOps as pushRemoteOps,
  signOutBackend,
} from './lib/backend'
import {
  clearLastUser,
  cloneData,
  emptyData,
  loadCache,
  loadLastUser,
  loadOutbox,
  saveCache,
  saveLastUser,
  saveOutbox,
  type SessionUser,
} from './lib/storage'

type AuthStatus = 'loading' | 'signedOut' | 'signedIn' | 'offline'
type SyncStatus = 'synced' | 'syncing' | 'offline' | 'error'
type Page = 'tasks' | 'goals'

function pageFromHash(): Page {
  return window.location.hash === '#goals' ? 'goals' : 'tasks'
}

function syncLabel(syncStatus: SyncStatus, outboxCount: number): string {
  if (syncStatus === 'offline') return 'Offline'
  if (syncStatus === 'error') return 'Sync paused'
  if (syncStatus === 'syncing' || outboxCount > 0) return 'Syncing…'
  return 'Synced'
}

export default function App() {
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [user, setUser] = useState<SessionUser | null>(null)
  const [data, setData] = useState<AppData>(emptyData)
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('synced')
  const [outboxCount, setOutboxCount] = useState(0)
  const [bootError, setBootError] = useState<string | null>(null)
  const [page, setPage] = useState<Page>(pageFromHash)
  const [statsOpen, setStatsOpen] = useState(false)

  const statusRef = useRef<AuthStatus>('loading')
  const userRef = useRef<SessionUser | null>(null)
  const dataRef = useRef<AppData>({ tasks: [], goals: [] })
  const revisionRef = useRef(0)
  const outboxRef = useRef<Op[]>([])
  const flushingRef = useRef(false)
  const flushAgainRef = useRef(false)

  function setAuth(next: AuthStatus) {
    statusRef.current = next
    setStatus(next)
  }

  function replaceData(next: AppData, revision: number, sub?: string) {
    dataRef.current = next
    revisionRef.current = revision
    setData(next)
    if (sub) saveCache(sub, next, revision)
  }

  function loadLocalFor(sub: string) {
    const cache = loadCache(sub)
    replaceData(cache?.data ?? emptyData(), cache?.revision ?? 0)
    const queued = loadOutbox(sub)
    outboxRef.current = queued
    setOutboxCount(queued.length)
  }

  function expireSession() {
    clearLastUser()
    userRef.current = null
    setUser(null)
    outboxRef.current = []
    setOutboxCount(0)
    setStatsOpen(false)
    replaceData(emptyData(), 0)
    setBootError(null)
    setSyncStatus('synced')
    setAuth('signedOut')
  }

  function acceptUser(sessionUser: SessionUser) {
    const previous = userRef.current
    saveLastUser(sessionUser)
    userRef.current = sessionUser
    setUser(sessionUser)
    if (!previous || previous.sub !== sessionUser.sub) loadLocalFor(sessionUser.sub)
    setBootError(null)
    setAuth('signedIn')
    setSyncStatus(navigator.onLine ? 'syncing' : 'offline')
    if (navigator.onLine) {
      if (outboxRef.current.length > 0) void flush()
      else void pull()
    }
  }

  async function pull() {
    if (statusRef.current !== 'signedIn') return
    const currentUser = userRef.current
    if (!currentUser) return
    if (outboxRef.current.length > 0) {
      void flush()
      return
    }
    if (!navigator.onLine) {
      setSyncStatus('offline')
      return
    }
    const sub = currentUser.sub
    try {
      const body = await fetchRemoteState(sub)
      if (statusRef.current === 'signedIn' && userRef.current?.sub === sub && outboxRef.current.length === 0) {
        replaceData(body.data, body.revision, sub)
        setSyncStatus('synced')
      }
    } catch (error) {
      if (statusRef.current !== 'signedIn') return
      if (isAuthError(error)) {
        expireSession()
        return
      }
      setSyncStatus(isNetworkError(error) ? 'offline' : 'error')
    }
  }

  async function flush() {
    if (flushingRef.current) {
      flushAgainRef.current = true
      return
    }
    if (statusRef.current !== 'signedIn' || outboxRef.current.length === 0) return
    const currentUser = userRef.current
    if (!currentUser) return

    flushingRef.current = true
    try {
      while (
        statusRef.current === 'signedIn' &&
        userRef.current?.sub === currentUser.sub &&
        outboxRef.current.length > 0
      ) {
        setSyncStatus('syncing')
        const batch = [...outboxRef.current]
        let body: { data: AppData; revision: number }
        try {
          body = await pushRemoteOps(currentUser.sub, batch)
        } catch (error) {
          if (statusRef.current !== 'signedIn') return
          if (isAuthError(error)) {
            expireSession()
            return
          }
          setSyncStatus(isNetworkError(error) ? 'offline' : 'error')
          return
        }
        if (statusRef.current !== 'signedIn' || userRef.current?.sub !== currentUser.sub) return

        const remaining = outboxRef.current.slice(batch.length)
        outboxRef.current = remaining
        saveOutbox(currentUser.sub, remaining)
        setOutboxCount(remaining.length)
        if (remaining.length === 0) {
          replaceData(body.data, body.revision, currentUser.sub)
          setSyncStatus(navigator.onLine ? 'synced' : 'offline')
        }
      }
    } finally {
      flushingRef.current = false
      if (flushAgainRef.current) {
        flushAgainRef.current = false
        if (outboxRef.current.length > 0 && statusRef.current === 'signedIn') void flush()
      }
    }
  }

  async function checkSession(showLoading: boolean) {
    if (showLoading) {
      setBootError(null)
      setAuth('loading')
    }

    let sessionOk = false
    let sessionUser: SessionUser | null = null
    // When the device is already offline, show the cached page at once instead
    // of waiting for a network request to time out.
    if (navigator.onLine) {
      try {
        sessionUser = await getSessionUser()
        sessionOk = true
      } catch (error) {
        if (isNetworkError(error)) {
          sessionOk = false
        } else if (isAuthError(error)) {
          expireSession()
          return
        } else {
          sessionOk = false
        }
      }
    }

    if (sessionOk) {
      if (!sessionUser) {
        expireSession()
        return
      }
      acceptUser(sessionUser)
      return
    }

    // The session endpoint could not be reached. Use the cached copy if this
    // device has signed in before, and queue new changes until we reconnect.
    const lastUser = userRef.current ?? loadLastUser()
    if (lastUser) {
      if (!userRef.current) {
        userRef.current = lastUser
        setUser(lastUser)
        loadLocalFor(lastUser.sub)
      }
      setAuth('offline')
      setSyncStatus('offline')
    } else {
      setAuth('signedOut')
      setBootError('You are offline. Connect to the internet to sign in.')
    }
  }

  async function signOut() {
    await signOutBackend()
    expireSession()
  }

  function commitOps(ops: Op[]) {
    const currentUser = userRef.current
    if (!currentUser || ops.length === 0) return
    if (statusRef.current !== 'signedIn' && statusRef.current !== 'offline') return

    const next = cloneData(dataRef.current)
    let changed = false
    for (const op of ops) {
      if (applyOp(next, op)) changed = true
    }
    if (!changed) return

    replaceData(next, revisionRef.current, currentUser.sub)
    outboxRef.current = [...outboxRef.current, ...ops]
    saveOutbox(currentUser.sub, outboxRef.current)
    setOutboxCount(outboxRef.current.length)

    if (statusRef.current === 'signedIn') {
      if (navigator.onLine) void flush()
      else setSyncStatus('offline')
    } else if (navigator.onLine) {
      setSyncStatus('syncing')
      void checkSession(false)
    }
  }

  useEffect(() => {
    void checkSession(true)

    function retry() {
      if (statusRef.current === 'signedIn') {
        if (outboxRef.current.length > 0) void flush()
        else void pull()
      } else if (statusRef.current === 'offline') {
        void checkSession(false)
      }
    }

    function onOnline() {
      if (statusRef.current === 'signedOut') return
      retry()
    }

    function onOffline() {
      if (statusRef.current === 'signedIn') setSyncStatus('offline')
    }

    function onVisibility() {
      if (document.visibilityState === 'visible') retry()
    }

    function onHashChange() {
      setPage(pageFromHash())
    }

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') retry()
    }, 7000)

    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    window.addEventListener('focus', onVisibility)
    window.addEventListener('hashchange', onHashChange)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('focus', onVisibility)
      window.removeEventListener('hashchange', onHashChange)
      document.removeEventListener('visibilitychange', onVisibility)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function go(next: Page) {
    const nextHash = next === 'goals' ? '#goals' : '#tasks'
    if (window.location.hash !== nextHash) window.location.hash = nextHash
    setPage(next)
  }

  if (status === 'loading') {
    return (
      <div className="auth-screen">
        <div className="auth-card auth-card-quiet">
          <div className="auth-brand">Paper</div>
          <p className="auth-loading">Opening your page…</p>
          <span className="loader" aria-hidden="true" />
        </div>
      </div>
    )
  }

  if (status === 'signedOut') {
    return <AuthScreen initialError={bootError} onAuthed={acceptUser} />
  }

  const label = syncLabel(syncStatus, outboxCount)

  return (
    <div className="app">
      <header className="topbar">
        <nav className="nav-pill" aria-label="Sections">
          <button
            type="button"
            className={page === 'tasks' ? 'active' : ''}
            aria-current={page === 'tasks' ? 'page' : undefined}
            onClick={() => go('tasks')}
          >
            Tasks
          </button>
          <button
            type="button"
            className={page === 'goals' ? 'active' : ''}
            aria-current={page === 'goals' ? 'page' : undefined}
            onClick={() => go('goals')}
          >
            Goals
          </button>
        </nav>

        <div className="account">
          <button type="button" className="stats-btn" onClick={() => setStatsOpen(true)}>
            Stats
          </button>
          <span className={`sync-chip sync-${syncStatus}`} title="Sync status" role="status" aria-live="polite">
            <span className="sync-dot" aria-hidden="true" />
            <span className="sync-text">{label}</span>
          </span>
          <button type="button" className="stats-btn" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      </header>

      {syncStatus === 'offline' && (
        <div className="notice" role="status">
          Offline. Changes are saved on this device and will sync when you reconnect.
        </div>
      )}
      {syncStatus === 'error' && (
        <div className="notice notice-warn" role="status">
          Sync is paused. Your changes are safe on this device and will retry automatically.
        </div>
      )}

      <main className="main">
        {page === 'tasks' ? <TasksPage data={data} onOps={commitOps} /> : <GoalsPage data={data} onOps={commitOps} />}
      </main>

      {statsOpen && <StatsModal tasks={data.tasks} onClose={() => setStatsOpen(false)} />}
    </div>
  )
}
