export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly'

export interface Task {
  id: string
  title: string
  completed: boolean
  starred: boolean
  repeat: Repeat
  dueDate: string | null
  position: number
  createdAt: string
  updatedAt: string
  completedAt: string | null
  /** Hidden from the task list, but kept so completed stats stay intact. */
  archived?: boolean
}

export interface Milestone {
  id: string
  goalId: string
  title: string
  completed: boolean
  position: number
  createdAt: string
  updatedAt: string
}

export interface Goal {
  id: string
  title: string
  position: number
  createdAt: string
  updatedAt: string
  milestones: Milestone[]
}

export interface AppData {
  tasks: Task[]
  goals: Goal[]
}

export type Op =
  | { kind: 'task.create'; opId: string; at: string; taskId: string; title: string; repeat?: Repeat }
  | { kind: 'task.update'; opId: string; at: string; taskId: string; title?: string; repeat?: Repeat }
  | { kind: 'task.complete'; opId: string; at: string; taskId: string; completed: boolean; today: string }
  | { kind: 'task.star'; opId: string; at: string; taskId: string; starred: boolean }
  | { kind: 'task.delete'; opId: string; at: string; taskId: string }
  | { kind: 'goal.create'; opId: string; at: string; goalId: string; title: string }
  | { kind: 'goal.update'; opId: string; at: string; goalId: string; title: string }
  | { kind: 'goal.delete'; opId: string; at: string; goalId: string }
  | { kind: 'milestone.create'; opId: string; at: string; goalId: string; milestoneId: string; title: string }
  | { kind: 'milestone.update'; opId: string; at: string; goalId: string; milestoneId: string; title: string }
  | { kind: 'milestone.complete'; opId: string; at: string; goalId: string; milestoneId: string; completed: boolean }
  | { kind: 'milestone.delete'; opId: string; at: string; goalId: string; milestoneId: string }

export const REPEATS: Repeat[] = ['none', 'daily', 'weekly', 'monthly']

export const REPEAT_LABELS: Record<Repeat, string> = {
  none: 'Does not repeat',
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
}
