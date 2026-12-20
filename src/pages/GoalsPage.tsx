import { useState, type FormEvent } from 'react'
import type { AppData, Goal, Milestone, Op } from '../../shared/types'
import { goalProgress, sortGoals, sortMilestones } from '../../shared/selectors'
import { Modal } from '../components/Modal'
import { ChevronIcon, PencilIcon, PlusIcon, TrashIcon } from '../components/Icons'
import { nowIso, uid } from '../lib/storage'

interface GoalsPageProps {
  data: AppData
  onOps: (ops: Op[]) => void
}

function milestoneWord(count: number): string {
  return count === 1 ? 'milestone' : 'milestones'
}

export function GoalsPage({ data, onOps }: GoalsPageProps) {
  const [creating, setCreating] = useState(false)
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null)
  const [viewingGoalId, setViewingGoalId] = useState<string | null>(null)
  const [showCompleted, setShowCompleted] = useState(true)

  const goals = sortGoals(data.goals)
  const activeGoals = goals.filter((goal) => !goalProgress(goal).complete)
  const completedGoals = goals.filter((goal) => goalProgress(goal).complete)
  const editingGoal = editingGoalId ? data.goals.find((goal) => goal.id === editingGoalId) ?? null : null
  const viewingGoal = viewingGoalId ? data.goals.find((goal) => goal.id === viewingGoalId) ?? null : null

  function deleteGoal(goal: Goal) {
    if (!window.confirm(`Delete "${goal.title}" and its milestones?`)) return
    onOps([{ kind: 'goal.delete', opId: `op_${uid()}`, at: nowIso(), goalId: goal.id }])
  }

  function completeMilestone(goal: Goal, milestone: Milestone, completed: boolean) {
    onOps([
      {
        kind: 'milestone.complete',
        opId: `op_${uid()}`,
        at: nowIso(),
        goalId: goal.id,
        milestoneId: milestone.id,
        completed,
      },
    ])
  }

  return (
    <section className="goals-page" aria-label="Goals">
      <div className="goals-head">
        <div>
          <p className="eyebrow">The long view</p>
          <h1 className="page-title goals-title">Goals</h1>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
          <PlusIcon size={16} />
          <span>New goal</span>
        </button>
      </div>

      {goals.length === 0 ? (
        <div className="paper goals-empty">
          <div className="empty-mark" aria-hidden="true">
            <svg width="46" height="46" viewBox="0 0 46 46" fill="none">
              <circle cx="23" cy="23" r="21" stroke="currentColor" strokeWidth="1.4" strokeDasharray="3 5" />
              <path d="M23 31V15M16.5 21.5L23 15l6.5 6.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <h3>No goals yet</h3>
          <p>Give a goal a name, then break it into small milestones you can tick off one at a time.</p>
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            <PlusIcon size={16} />
            <span>Add your first goal</span>
          </button>
        </div>
      ) : (
        <>
          {activeGoals.length > 0 ? (
            <div className="goals-grid">
              {activeGoals.map((goal) => (
                <GoalCard
                  key={goal.id}
                  goal={goal}
                  onView={setViewingGoalId}
                  onEdit={setEditingGoalId}
                  onDelete={deleteGoal}
                  onCompleteMilestone={completeMilestone}
                />
              ))}
            </div>
          ) : (
            <p className="all-complete-note">Every goal is complete. Add a new goal when you are ready for the next one.</p>
          )}

          {completedGoals.length > 0 && (
            <div className="completed-goals">
              <div className="filter-divider completed-divider">
                <span className="rule" aria-hidden="true" />
                <button
                  type="button"
                  className="divider-pill"
                  onClick={() => setShowCompleted((value) => !value)}
                  aria-expanded={showCompleted}
                >
                  Completed goals ({completedGoals.length})
                  <ChevronIcon up={showCompleted} size={15} />
                </button>
                <span className="rule" aria-hidden="true" />
              </div>
              {showCompleted && (
                <div className="goals-grid">
                  {completedGoals.map((goal) => (
                    <GoalCard
                      key={goal.id}
                      goal={goal}
                      onView={setViewingGoalId}
                      onEdit={setEditingGoalId}
                      onDelete={deleteGoal}
                      onCompleteMilestone={completeMilestone}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {creating && <CreateGoalModal onClose={() => setCreating(false)} onOps={onOps} />}
      {editingGoal && (
        <EditGoalModal
          key={editingGoal.id}
          goal={editingGoal}
          onClose={() => setEditingGoalId(null)}
          onOps={onOps}
        />
      )}
      {viewingGoal && (
        <GoalDetailModal
          key={viewingGoal.id}
          goal={viewingGoal}
          onClose={() => setViewingGoalId(null)}
          onOps={onOps}
        />
      )}
    </section>
  )
}

interface GoalCardProps {
  goal: Goal
  onView: (goalId: string) => void
  onEdit: (goalId: string) => void
  onDelete: (goal: Goal) => void
  onCompleteMilestone: (goal: Goal, milestone: Milestone, completed: boolean) => void
}

function GoalCard({ goal, onView, onEdit, onDelete, onCompleteMilestone }: GoalCardProps) {
  const progress = goalProgress(goal)

  return (
    <article className={`goal-card ${progress.complete ? 'is-complete' : ''}`}>
      <div className="goal-card-head">
        <h3 className="goal-title">{goal.title}</h3>
      </div>

      <div className="goal-progress-line">
        <span>
          {progress.done} of {progress.total} {milestoneWord(progress.total)}
        </span>
        <strong>{progress.percent}%</strong>
      </div>
      <div
        className="progress-track"
        role="progressbar"
        aria-label={`${goal.title} progress`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
      >
        <span
          className={`progress-fill ${progress.complete ? 'is-complete' : ''}`}
          style={{ width: `${progress.percent}%` }}
        />
      </div>

      {progress.complete && <p className="goal-status is-complete">Completed</p>}

      {progress.total === 0 ? (
        <p className="goal-next-empty">No milestones yet. Add the first step.</p>
      ) : progress.next ? (
        <div className="goal-next">
          <span className="goal-next-label">Next milestone</span>
          <div className="goal-next-row">
            <button
              type="button"
              role="checkbox"
              aria-checked={false}
              className="check-btn"
              onClick={() => onCompleteMilestone(goal, progress.next as Milestone, true)}
              aria-label={`Complete milestone: ${progress.next.title}`}
              title="Mark this milestone complete"
            >
              <span className="check-box" aria-hidden="true" />
            </button>
            <span className="goal-next-title">{progress.next.title}</span>
          </div>
        </div>
      ) : (
        <p className="goal-all-done">All milestones complete</p>
      )}

      <div className="goal-foot">
        {progress.total === 0 ? (
          <button type="button" className="btn btn-outline" onClick={() => onView(goal.id)}>
            Add milestones
          </button>
        ) : (
          <button type="button" className="btn btn-outline" onClick={() => onView(goal.id)}>
            View all {progress.total} {milestoneWord(progress.total)}
          </button>
        )}
        <div className="goal-actions">
          <button
            type="button"
            className="icon-btn boxed"
            onClick={() => onEdit(goal.id)}
            aria-label={`Edit goal ${goal.title}`}
            title="Edit goal name"
          >
            <PencilIcon size={17} />
          </button>
          <button
            type="button"
            className="icon-btn boxed"
            onClick={() => onDelete(goal)}
            aria-label={`Delete goal ${goal.title}`}
            title="Delete goal"
          >
            <TrashIcon size={17} />
          </button>
        </div>
      </div>
    </article>
  )
}

interface CreateGoalModalProps {
  onClose: () => void
  onOps: (ops: Op[]) => void
}

function CreateGoalModal({ onClose, onOps }: CreateGoalModalProps) {
  const [title, setTitle] = useState('')
  const [milestones, setMilestones] = useState<{ key: string; title: string }[]>([{ key: uid(), title: '' }])

  function updateMilestone(key: string, value: string) {
    setMilestones((rows) => rows.map((row) => (row.key === key ? { ...row, title: value } : row)))
  }

  function addRow() {
    setMilestones((rows) => [...rows, { key: uid(), title: '' }])
  }

  function removeRow(key: string) {
    setMilestones((rows) => (rows.length === 1 ? [{ key: uid(), title: '' }] : rows.filter((row) => row.key !== key)))
  }

  function create(event: FormEvent) {
    event.preventDefault()
    const cleanTitle = title.replace(/\s+/g, ' ').trim()
    if (!cleanTitle) return
    const at = nowIso()
    const goalId = `g_${uid()}`
    const ops: Op[] = [
      { kind: 'goal.create', opId: `op_${uid()}`, at, goalId, title: cleanTitle },
    ]
    for (const row of milestones) {
      const text = row.title.replace(/\s+/g, ' ').trim()
      if (!text) continue
      ops.push({
        kind: 'milestone.create',
        opId: `op_${uid()}`,
        at,
        goalId,
        milestoneId: `m_${uid()}`,
        title: text,
      })
    }
    onOps(ops)
    onClose()
  }

  return (
    <Modal title="New goal" onClose={onClose}>
      <form className="form" onSubmit={create}>
        <label className="field">
          <span className="field-label">Goal name</span>
          <input
            className="text-input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="What do you want to finish?"
            maxLength={300}
            autoFocus
            autoComplete="off"
            enterKeyHint="next"
          />
        </label>

        <div className="field">
          <div className="field-row">
            <span className="field-label">Milestones (optional)</span>
            <span className="field-count">{milestones.length}</span>
          </div>
          <div className="milestone-inputs">
            {milestones.map((row, index) => (
              <div className="milestone-input-row" key={row.key}>
                <span className="milestone-num" aria-hidden="true">
                  {index + 1}
                </span>
                <input
                  className="text-input"
                  value={row.title}
                  onChange={(event) => updateMilestone(row.key, event.target.value)}
                  placeholder={index === 0 ? 'First milestone' : 'Another milestone'}
                  maxLength={300}
                  autoComplete="off"
                  aria-label={`Milestone ${index + 1}`}
                />
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => removeRow(row.key)}
                  aria-label={`Remove milestone ${index + 1}`}
                  title="Remove row"
                >
                  <TrashIcon size={16} />
                </button>
              </div>
            ))}
          </div>
          <button type="button" className="link-btn" onClick={addRow}>
            <PlusIcon size={15} />
            <span>Add another milestone</span>
          </button>
          <p className="field-hint">You can add, rename, or remove milestones later.</p>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={!title.trim()}>
            Create goal
          </button>
        </div>
      </form>
    </Modal>
  )
}

interface EditGoalModalProps {
  goal: Goal
  onClose: () => void
  onOps: (ops: Op[]) => void
}

function EditGoalModal({ goal, onClose, onOps }: EditGoalModalProps) {
  const [title, setTitle] = useState(goal.title)

  function save(event: FormEvent) {
    event.preventDefault()
    const clean = title.replace(/\s+/g, ' ').trim()
    if (!clean) return
    onOps([{ kind: 'goal.update', opId: `op_${uid()}`, at: nowIso(), goalId: goal.id, title: clean }])
    onClose()
  }

  return (
    <Modal title="Edit goal" onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label className="field">
          <span className="field-label">Goal name</span>
          <input
            className="text-input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={300}
            autoFocus
            autoComplete="off"
            enterKeyHint="done"
          />
        </label>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={!title.trim()}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  )
}

interface GoalDetailModalProps {
  goal: Goal
  onClose: () => void
  onOps: (ops: Op[]) => void
}

function GoalDetailModal({ goal, onClose, onOps }: GoalDetailModalProps) {
  const [newTitle, setNewTitle] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingTitle, setEditingTitle] = useState('')

  const progress = goalProgress(goal)
  const milestones = sortMilestones(goal)

  function toggle(milestone: Milestone) {
    onOps([
      {
        kind: 'milestone.complete',
        opId: `op_${uid()}`,
        at: nowIso(),
        goalId: goal.id,
        milestoneId: milestone.id,
        completed: !milestone.completed,
      },
    ])
  }

  function addMilestone(event: FormEvent) {
    event.preventDefault()
    const clean = newTitle.replace(/\s+/g, ' ').trim()
    if (!clean) return
    onOps([
      {
        kind: 'milestone.create',
        opId: `op_${uid()}`,
        at: nowIso(),
        goalId: goal.id,
        milestoneId: `m_${uid()}`,
        title: clean,
      },
    ])
    setNewTitle('')
  }

  function startEdit(milestone: Milestone) {
    setEditingId(milestone.id)
    setEditingTitle(milestone.title)
  }

  function saveEdit(event: FormEvent, milestone: Milestone) {
    event.preventDefault()
    const clean = editingTitle.replace(/\s+/g, ' ').trim()
    if (!clean) return
    onOps([
      {
        kind: 'milestone.update',
        opId: `op_${uid()}`,
        at: nowIso(),
        goalId: goal.id,
        milestoneId: milestone.id,
        title: clean,
      },
    ])
    setEditingId(null)
    setEditingTitle('')
  }

  function removeMilestone(milestone: Milestone) {
    if (!window.confirm(`Delete milestone "${milestone.title}"?`)) return
    onOps([
      {
        kind: 'milestone.delete',
        opId: `op_${uid()}`,
        at: nowIso(),
        goalId: goal.id,
        milestoneId: milestone.id,
      },
    ])
  }

  return (
    <Modal title={goal.title} onClose={onClose} wide>
      <div className="detail-progress">
        <div className="goal-progress-line">
          <span>
            {progress.done} of {progress.total} {milestoneWord(progress.total)} complete
          </span>
          <strong>{progress.percent}%</strong>
        </div>
        <div
          className="progress-track"
          role="progressbar"
          aria-label={`${goal.title} progress`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress.percent}
        >
          <span
            className={`progress-fill ${progress.complete ? 'is-complete' : ''}`}
            style={{ width: `${progress.percent}%` }}
          />
        </div>
        {progress.complete && <p className="detail-complete-note">All milestones complete. Well done.</p>}
      </div>

      {milestones.length === 0 ? (
        <p className="detail-empty">No milestones yet. Add the first step below.</p>
      ) : (
        <ul className="milestone-list">
          {milestones.map((milestone, index) => (
            <li key={milestone.id} className={`milestone-row ${milestone.completed ? 'is-done' : ''}`}>
              {editingId === milestone.id ? (
                <form className="milestone-edit-form" onSubmit={(event) => saveEdit(event, milestone)}>
                  <input
                    className="text-input"
                    value={editingTitle}
                    onChange={(event) => setEditingTitle(event.target.value)}
                    maxLength={300}
                    autoFocus
                    aria-label="Milestone name"
                    autoComplete="off"
                  />
                  <button type="submit" className="btn btn-primary btn-small" disabled={!editingTitle.trim()}>
                    Save
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    onClick={() => {
                      setEditingId(null)
                      setEditingTitle('')
                    }}
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={milestone.completed}
                    className="check-btn"
                    onClick={() => toggle(milestone)}
                    aria-label={`${milestone.completed ? 'Reopen' : 'Complete'} milestone: ${milestone.title}`}
                  >
                    <span className={`check-box ${milestone.completed ? 'is-checked' : ''}`} aria-hidden="true" />
                  </button>
                  <span className="milestone-num" aria-hidden="true">
                    {index + 1}
                  </span>
                  <span className="milestone-title">{milestone.title}</span>
                  <span className="milestone-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => startEdit(milestone)}
                      aria-label={`Edit milestone: ${milestone.title}`}
                      title="Edit milestone"
                    >
                      <PencilIcon size={15} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn danger-hover"
                      onClick={() => removeMilestone(milestone)}
                      aria-label={`Delete milestone: ${milestone.title}`}
                      title="Delete milestone"
                    >
                      <TrashIcon size={15} />
                    </button>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <form className="detail-add" onSubmit={addMilestone}>
        <input
          className="text-input"
          value={newTitle}
          onChange={(event) => setNewTitle(event.target.value)}
          placeholder="Add a milestone..."
          maxLength={300}
          aria-label="New milestone"
          autoComplete="off"
          enterKeyHint="done"
        />
        <button type="submit" className="btn btn-primary" disabled={!newTitle.trim()}>
          <PlusIcon size={16} />
          <span>Add</span>
        </button>
      </form>
    </Modal>
  )
}
