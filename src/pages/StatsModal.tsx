import { useState } from 'react'
import type { Task } from '../../shared/types'
import { buildPeriod, groupCompletions, type StatsView } from '../lib/stats'
import { Modal } from '../components/Modal'
import { ChevronIcon } from '../components/Icons'

interface StatsModalProps {
  tasks: Task[]
  onClose: () => void
}

const VIEWS: { key: StatsView; label: string }[] = [
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
  { key: 'year', label: 'Year' },
]

export function StatsModal({ tasks, onClose }: StatsModalProps) {
  const [view, setView] = useState<StatsView>('week')
  const [cursor, setCursor] = useState(() => new Date())

  const period = buildPeriod(view, cursor, tasks)
  const currentStart = buildPeriod(view, new Date(), []).startKey
  const groups = groupCompletions(tasks, period.startKey, period.endKey)

  function changeView(next: StatsView) {
    setView(next)
    setCursor(new Date())
  }

  function shift(direction: -1 | 1) {
    setCursor((previous) => {
      let next: Date
      if (view === 'week') next = new Date(previous.getFullYear(), previous.getMonth(), previous.getDate() + 7 * direction)
      else if (view === 'month') next = new Date(previous.getFullYear(), previous.getMonth() + direction, 1)
      else next = new Date(previous.getFullYear() + direction, 0, 1)
      const nextStart = buildPeriod(view, next, []).startKey
      const nowStart = buildPeriod(view, new Date(), []).startKey
      if (direction === 1 && nextStart > nowStart) return previous
      return next
    })
  }

  const atCurrent = period.startKey >= currentStart
  const viewName = view === 'week' ? 'week' : view === 'month' ? 'month' : 'year'

  return (
    <Modal title="Stats" onClose={onClose} wide>
      <div className="stats">
        <div className="stats-controls">
          <div className="stats-views" role="tablist" aria-label="Stats range">
            {VIEWS.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={view === item.key}
                className={`chip ${view === item.key ? 'active' : ''}`}
                onClick={() => changeView(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="stats-nav">
            <button
              type="button"
              className="icon-btn boxed"
              onClick={() => shift(-1)}
              aria-label={`Previous ${viewName}`}
              title={`Previous ${viewName}`}
            >
              <span className="nav-arrow" aria-hidden="true">
                <ChevronIcon size={17} />
              </span>
            </button>
            <button
              type="button"
              className="icon-btn boxed"
              onClick={() => shift(1)}
              aria-label={`Next ${viewName}`}
              title={`Next ${viewName}`}
              disabled={atCurrent}
            >
              <span className="nav-arrow nav-arrow-next" aria-hidden="true">
                <ChevronIcon size={17} />
              </span>
            </button>
          </div>
        </div>

        <div className="stats-head">
          <h3>{period.title}</h3>
          <span className="stats-total">
            {period.total} completed
          </span>
        </div>

        <div
          className={`stats-chart stats-chart-${view}`}
          role="img"
          aria-label={`Completed tasks chart for ${period.title}: ${period.total} total`}
        >
          {period.buckets.map((bucket) => {
            const height = bucket.count > 0 && period.max > 0 ? Math.max(6, Math.round((bucket.count / period.max) * 100)) : 0
            return (
              <div className="bar-col" key={bucket.key} title={bucket.ariaLabel}>
                <span className="bar-count">{bucket.count > 0 ? bucket.count : ''}</span>
                <span className="bar-track">
                  <span className="bar-fill" style={{ height: `${height}%` }} />
                </span>
                <span className="bar-label">{bucket.label}</span>
              </div>
            )
          })}
        </div>

        <h3 className="stats-sub">Completed log</h3>
        {groups.length === 0 ? (
          <p className="detail-empty">No tasks completed in this {viewName}.</p>
        ) : (
          <div className="stats-log">
            {groups.map((group) => (
              <section key={group.dateKey} className="log-group">
                <h4>{group.dateLabel}</h4>
                <ul>
                  {group.items.map((item) => (
                    <li key={item.id}>
                      <span className="log-title">{item.title}</span>
                      <span className="log-time">{item.time}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}
