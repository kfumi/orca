import type { ExecutionHostId } from '#shared/execution-host/execution-host'

export type TodoStatus = 'todo' | 'in_progress' | 'done'

export type TodoPriority = 'low' | 'medium' | 'high'

export type TodoItem = {
  id: string
  title: string
  description: string
  status: TodoStatus
  priority: TodoPriority
  labels: string[]
  projectId: string | null
  workspaceId: string | null
  /** Optional YYYY-MM-DD local due date. */
  dueDate: string | null
  completedAt: number | null
  createdAt: number
  updatedAt: number
}

export type TodoStatusFilter = 'all' | 'active' | TodoStatus

export type TodoProjectFilter =
  | { kind: 'all' }
  | { kind: 'unassigned' }
  | { kind: 'project'; projectId: string }

export type TodoFilter = {
  status: TodoStatusFilter
  priority: 'all' | TodoPriority
  project: TodoProjectFilter
  query: string
  todayOnly?: boolean
  attentionOnly?: boolean
  attentionWorkspaceIds?: ReadonlySet<string>
  recentDoneDays?: number | null
  todayDate?: string
  now?: number
}

export type TodoCreateInput = {
  title: string
  description?: string
  status?: TodoStatus
  priority?: TodoPriority
  labels?: string[]
  projectId?: string | null
  workspaceId?: string | null
  dueDate?: string | null
}

export type TodoUpdatePatch = Partial<
  Pick<
    TodoItem,
    | 'title'
    | 'description'
    | 'status'
    | 'priority'
    | 'labels'
    | 'projectId'
    | 'workspaceId'
    | 'dueDate'
  >
>

export type TodoProjectOption = {
  id: string
  name: string
}

export type TodoWorkspaceOption = {
  id: string
  kind: 'worktree' | 'folder'
  label: string
  branch: string | null
  repoId: string | null
  executionHostId?: ExecutionHostId | null
}

export type TodoExportPayload = {
  version: 1
  exportedAt: number
  items: TodoItem[]
}
