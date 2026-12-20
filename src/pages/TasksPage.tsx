import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react'
import type { AppData, Op, Repeat, Task } from '../../shared/types'
import { REPEAT_LABELS, REPEATS } from '../../shared/types'
import { sortActiveTasks, sortCompletedTasks, todayStamp } from '../../shared/selectors'
import { Modal } from '../components/Modal'
import { PencilIcon, RepeatIcon, StarIcon, TrashIcon } from '../components/Icons'
import { nowIso, uid } from '../lib/storage'

interface TasksPageProps {
  data: AppData
  onOps: (ops: Op[]) => void
}

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function headerDate(date = new Date()): { day: string; weekday: string } {
  return {
    day: `${date.getDate()} ${MONTH_SHORT[date.getMonth()]}`,
    weekday: DAY_SHORT[date.getDay()],
  }
}

export function TasksPage({ data, onOps }: TasksPageProps) {
  const [draft, setDraft] = useState('')
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [starredOnly, setStarredOnly] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const today = todayStamp()
  // A repeating task's next copy stays hidden until its due date arrives.
  const activeTasks = sortActiveTasks(data.tasks).filter((task) => !task.dueDate || task.dueDate <= today)
  // Only show completed tasks from today's local date in the main list.
  const completedTasks = sortCompletedTasks(data.tasks).filter((task) => {
    if (!task.completedAt) return false
    const doneAt = new Date(task.completedAt)
    return !Number.isNaN(doneAt.getTime()) && todayStamp(doneAt) === today
  })
  const visibleTasks = [...activeTasks, ...completedTasks].filter((task) => !starredOnly || task.starred)
  const { day, weekday } = headerDate()

  function focusInput() {
    const input = inputRef.current
    if (input && document.activeElement !== input) input.focus()
  }

  function addTask(event: FormEvent) {
    event.preventDefault()
    const title = draft.replace(/\s+/g, ' ').trim()
    if (!title) return
    onOps([
      {
        kind: 'task.create',
        opId: `op_${uid()}`,
        at: nowIso(),
        taskId: `t_${uid()}`,
        title,
        repeat: 'none',
      },
    ])
    setDraft('')
    // On touch screens, close the keyboard after adding so the caret does not
    // stay in a box that moves down as the list grows. On desktop, keep the
    // caret in the box for fast entry without moving focus.
    if (window.matchMedia?.('(pointer: coarse)').matches) inputRef.current?.blur()
  }

  function toggleComplete(task: Task) {
    onOps([
      {
        kind: 'task.complete',
        opId: `op_${uid()}`,
        at: nowIso(),
        taskId: task.id,
        completed: !task.completed,
        today: todayStamp(),
      },
    ])
  }

  function toggleStar(task: Task) {
    // Completed tasks cannot be starred. The rule is enforced again in the shared reducer.
    if (task.completed) return
    onOps([
      {
        kind: 'task.star',
        opId: `op_${uid()}`,
        at: nowIso(),
        taskId: task.id,
        starred: !task.starred,
      },
    ])
  }

  const editingFresh = editingTask ? data.tasks.find((task) => task.id === editingTask.id && !task.archived) ?? null : null

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key !== 'q' && event.key !== 'Q') return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return
      }
      if (editingFresh) return
      event.preventDefault()
      focusInput()
      inputRef.current?.scrollIntoView({ block: 'nearest' })
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [editingFresh])

  return (
    <section className="sheet" aria-label="Tasks">
      <div className="sheet-date">
        <h1>{day}</h1>
        <span>{weekday}</span>
      </div>
      <div className="sheet-rule-row">
        <div className="sheet-rule" aria-hidden="true" />
        <button
          type="button"
          className={`week-star ${starredOnly ? 'is-on' : ''}`}
          onClick={() => setStarredOnly((value) => !value)}
          aria-label={starredOnly ? 'Show all tasks' : 'Show starred tasks only'}
          aria-pressed={starredOnly}
          title={starredOnly ? 'Show all tasks' : 'Show starred tasks only'}
        >
          <StarIcon filled={starredOnly} size={26} />
        </button>
      </div>

      {visibleTasks.length > 0 && (
        <ul className="task-list">
          {visibleTasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              onToggle={toggleComplete}
              onStar={toggleStar}
              onEdit={setEditingTask}
            />
          ))}
        </ul>
      )}

      <form className="add-line" onSubmit={addTask}>
        <input
          ref={inputRef}
          className="add-line-input"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          aria-label="New task"
          maxLength={300}
          autoComplete="off"
          autoCapitalize="sentences"
          enterKeyHint="done"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setDraft('')
              inputRef.current?.blur()
            }
          }}
        />
      </form>

      <div className="empty-lines" aria-hidden="true" onClick={focusInput} />

      {editingFresh && (
        <EditTaskModal
          key={editingFresh.id}
          task={editingFresh}
          onClose={() => setEditingTask(null)}
          onOps={onOps}
        />
      )}
    </section>
  )
}

interface TaskRowProps {
  task: Task
  onToggle: (task: Task) => void
  onStar: (task: Task) => void
  onEdit: (task: Task) => void
}

function TaskRow({ task, onToggle, onStar, onEdit }: TaskRowProps) {
  const timerRef = useRef<number | null>(null)
  const startRef = useRef<{ x: number; y: number } | null>(null)
  const firedRef = useRef(false)
  const resetTimerRef = useRef<number | null>(null)
  const [pressing, setPressing] = useState(false)

  function clearTimer() {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setPressing(false)
  }

  function onPointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    firedRef.current = false
    startRef.current = { x: event.clientX, y: event.clientY }
    setPressing(true)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      firedRef.current = true
      setPressing(false)
      if (navigator.vibrate) navigator.vibrate(8)
      onEdit(task)
      resetTimerRef.current = window.setTimeout(() => {
        firedRef.current = false
      }, 700)
    }, 550)
  }

  function onPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!startRef.current || timerRef.current === null) return
    const dx = event.clientX - startRef.current.x
    const dy = event.clientY - startRef.current.y
    if (Math.hypot(dx, dy) > 10) clearTimer()
  }

  function onPointerEnd() {
    if (timerRef.current !== null) clearTimer()
    startRef.current = null
  }

  function onClick() {
    if (firedRef.current) {
      firedRef.current = false
      if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current)
      return
    }
    onToggle(task)
  }

  return (
    <li className={`task-row ${task.completed ? 'is-done' : ''} ${task.starred ? 'is-starred' : ''}`}>
      <button
        type="button"
        className={`task-hit ${pressing ? 'is-pressing' : ''}`}
        onClick={onClick}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onContextMenu={(event) => event.preventDefault()}
        aria-pressed={task.completed}
        aria-label={`${task.title}. ${task.completed ? 'Completed. Tap to reopen.' : 'Tap to complete. Hold to edit.'}`}
      >
        <span className="task-title">{task.title}</span>
        {task.repeat !== 'none' && (
          <span className="repeat-mark" role="img" aria-label={`Repeats ${task.repeat}`} title={`Repeats ${task.repeat}`}>
            <RepeatIcon size={16} />
          </span>
        )}
      </button>
      <button
        type="button"
        className="edit-btn"
        onClick={() => onEdit(task)}
        aria-label={`Edit ${task.title}`}
        title="Edit task"
      >
        <PencilIcon size={19} />
      </button>
      {!task.completed && (
        <button
          type="button"
          className={`star-btn ${task.starred ? 'is-on' : ''}`}
          onClick={() => onStar(task)}
          aria-label={task.starred ? `Remove star from ${task.title}` : `Star ${task.title}`}
          aria-pressed={task.starred}
          title={task.starred ? 'Remove star' : 'Star and move to top'}
        >
          <StarIcon filled={task.starred} size={20} />
        </button>
      )}
    </li>
  )
}

interface EditTaskModalProps {
  task: Task
  onClose: () => void
  onOps: (ops: Op[]) => void
}

function EditTaskModal({ task, onClose, onOps }: EditTaskModalProps) {
  const [title, setTitle] = useState(task.title)
  const [repeat, setRepeat] = useState<Repeat>(task.repeat)

  function save(event: FormEvent) {
    event.preventDefault()
    const clean = title.replace(/\s+/g, ' ').trim()
    if (!clean) return
    onOps([
      {
        kind: 'task.update',
        opId: `op_${uid()}`,
        at: nowIso(),
        taskId: task.id,
        title: clean,
        repeat,
      },
    ])
    onClose()
  }

  function remove() {
    if (!window.confirm(`Delete "${task.title}"?`)) return
    onOps([{ kind: 'task.delete', opId: `op_${uid()}`, at: nowIso(), taskId: task.id }])
    onClose()
  }

  return (
    <Modal title="Edit task" onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label className="field">
          <span className="field-label">Task name</span>
          <input
            className="text-input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={300}
            autoComplete="off"
            enterKeyHint="done"
          />
        </label>

        <div className="field">
          <span className="field-label">Repeat</span>
          <div className="chip-row" role="group" aria-label="Repeat">
            {REPEATS.map((option) => (
              <button
                key={option}
                type="button"
                className={`chip ${repeat === option ? 'active' : ''}`}
                aria-pressed={repeat === option}
                onClick={() => setRepeat(option)}
              >
                {option === 'none' ? 'Never' : REPEAT_LABELS[option]}
              </button>
            ))}
          </div>
          <p className="field-hint">When you complete a repeating task, a fresh copy appears for the next date.</p>
        </div>

        {task.starred && (
          <p className="field-note">Completing this starred task will remove its star automatically.</p>
        )}

        <div className="modal-actions modal-actions-split">
          <button type="button" className="btn btn-danger-ghost" onClick={remove}>
            <TrashIcon size={16} />
            <span>Delete</span>
          </button>
          <div className="modal-actions-right">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={!title.trim()}>
              Save
            </button>
          </div>
        </div>
      </form>
    </Modal>
  )
}
