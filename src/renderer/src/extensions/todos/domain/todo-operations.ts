import type {
  TodoCreateInput,
  TodoFilter,
  TodoItem,
  TodoPriority,
  TodoStatus,
  TodoUpdatePatch
} from './types'
import { formatLocalDate, isTodoInTodayFocus, normalizeDueDate } from './todo-dates'
import { createTodoId, normalizeLabels } from './todo-serialization'

export {
  addDaysToLocalDate,
  classifyDueDate,
  formatLocalDate,
  isTodoInTodayFocus,
  normalizeDueDate,
  type DueDateState
} from './todo-dates'
export {
  createTodoId,
  mergeHydratedTodos,
  mergeImportedTodos,
  normalizeLabels,
  normalizeStoredTodo,
  parseLabelInput,
  parseTodoImport,
  serializeTodoExport
} from './todo-serialization'

const DAY_MS = 24 * 60 * 60 * 1000

const PRIORITY_RANK: Record<TodoPriority, number> = {
  high: 0,
  medium: 1,
  low: 2
}

const STATUS_RANK: Record<TodoStatus, number> = {
  in_progress: 0,
  todo: 1,
  done: 2
}

export function createTodoItem(input: TodoCreateInput, now = Date.now()): TodoItem {
  const title = input.title.trim()
  const status = input.status ?? 'todo'
  return {
    id: createTodoId(),
    title,
    description: (input.description ?? '').trim(),
    status,
    priority: input.priority ?? 'medium',
    labels: normalizeLabels(input.labels),
    projectId: input.projectId ?? null,
    workspaceId: input.workspaceId ?? null,
    dueDate: normalizeDueDate(input.dueDate),
    completedAt: status === 'done' ? now : null,
    createdAt: now,
    updatedAt: now
  }
}

export function updateTodoItem(
  items: readonly TodoItem[],
  id: string,
  patch: TodoUpdatePatch,
  now = Date.now()
): TodoItem[] {
  return items.map((item) => {
    if (item.id !== id) {
      return item
    }
    const nextStatus = patch.status ?? item.status
    const completedAt =
      nextStatus === 'done' ? (item.status === 'done' ? (item.completedAt ?? now) : now) : null
    return {
      ...item,
      ...(patch.title !== undefined ? { title: patch.title.trim() || item.title } : {}),
      ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
      status: nextStatus,
      ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
      ...(patch.labels !== undefined ? { labels: normalizeLabels(patch.labels) } : {}),
      ...(patch.projectId !== undefined ? { projectId: patch.projectId } : {}),
      ...(patch.workspaceId !== undefined ? { workspaceId: patch.workspaceId } : {}),
      ...(patch.dueDate !== undefined ? { dueDate: normalizeDueDate(patch.dueDate) } : {}),
      completedAt,
      updatedAt: now
    }
  })
}

export function removeTodoItem(items: readonly TodoItem[], id: string): TodoItem[] {
  return items.filter((item) => item.id !== id)
}

export function clearDoneTodos(items: readonly TodoItem[]): TodoItem[] {
  return items.filter((item) => item.status !== 'done')
}

export function toggleTodoDone(
  items: readonly TodoItem[],
  id: string,
  now = Date.now()
): TodoItem[] {
  const target = items.find((item) => item.id === id)
  if (!target) {
    return [...items]
  }
  const nextStatus: TodoStatus = target.status === 'done' ? 'todo' : 'done'
  return updateTodoItem(items, id, { status: nextStatus }, now)
}

export function isTodoAttentionCandidate(item: Pick<TodoItem, 'status' | 'workspaceId'>): boolean {
  return item.status === 'in_progress' && Boolean(item.workspaceId)
}

export function getTodoAttention<T>(
  item: Pick<TodoItem, 'status' | 'workspaceId'>,
  attentionByWorkspaceId: ReadonlyMap<string, T>
): T | null {
  if (!isTodoAttentionCandidate(item) || !item.workspaceId) {
    return null
  }
  return attentionByWorkspaceId.get(item.workspaceId) ?? null
}

export function filterAndSortTodos(items: readonly TodoItem[], filter: TodoFilter): TodoItem[] {
  const normalizedQuery = filter.query.trim().toLowerCase()
  const todayDate = filter.todayDate ?? formatLocalDate()
  const now = filter.now ?? Date.now()
  const recentDoneCutoff =
    typeof filter.recentDoneDays === 'number' && filter.recentDoneDays > 0
      ? now - filter.recentDoneDays * DAY_MS
      : null

  const attentionWorkspaceIds = filter.attentionWorkspaceIds
  const hasAttention = (item: TodoItem): boolean =>
    isTodoAttentionCandidate(item) &&
    Boolean(item.workspaceId && attentionWorkspaceIds?.has(item.workspaceId))

  const filtered = items.filter((item) => {
    if (filter.status === 'active') {
      if (item.status === 'done') {
        return false
      }
    } else if (filter.status !== 'all' && item.status !== filter.status) {
      return false
    }

    if (filter.todayOnly && !isTodoInTodayFocus(item, todayDate)) {
      return false
    }

    if (filter.attentionOnly && !hasAttention(item)) {
      return false
    }

    if (recentDoneCutoff !== null && item.status === 'done') {
      const doneAt = item.completedAt ?? item.updatedAt
      if (doneAt < recentDoneCutoff) {
        return false
      }
    }

    if (filter.priority !== 'all' && item.priority !== filter.priority) {
      return false
    }

    if (filter.project.kind === 'unassigned') {
      if (item.projectId !== null) {
        return false
      }
    } else if (filter.project.kind === 'project' && item.projectId !== filter.project.projectId) {
      return false
    }

    if (normalizedQuery) {
      const haystack = [item.title, item.description, ...item.labels].join(' ').toLowerCase()
      if (!haystack.includes(normalizedQuery)) {
        return false
      }
    }

    return true
  })

  return filtered.sort((a, b) => {
    const statusDiff = STATUS_RANK[a.status] - STATUS_RANK[b.status]
    if (statusDiff !== 0) {
      return statusDiff
    }
    const attentionDiff = Number(hasAttention(b)) - Number(hasAttention(a))
    if (attentionDiff !== 0) {
      return attentionDiff
    }
    const priorityDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
    if (priorityDiff !== 0) {
      return priorityDiff
    }
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate)
    }
    if (a.dueDate && !b.dueDate) {
      return -1
    }
    if (!a.dueDate && b.dueDate) {
      return 1
    }
    return b.updatedAt - a.updatedAt
  })
}

export function countTodosByStatus(items: readonly TodoItem[]): {
  all: number
  active: number
  todo: number
  in_progress: number
  done: number
} {
  let todo = 0
  let inProgress = 0
  let done = 0
  for (const item of items) {
    if (item.status === 'todo') {
      todo += 1
    } else if (item.status === 'in_progress') {
      inProgress += 1
    } else {
      done += 1
    }
  }
  return {
    all: items.length,
    active: todo + inProgress,
    todo,
    in_progress: inProgress,
    done
  }
}

export function findNewlyCreatedWorkspaceId(
  beforeIds: ReadonlySet<string>,
  afterIds: readonly string[]
): string | null {
  for (const id of afterIds) {
    if (!beforeIds.has(id)) {
      return id
    }
  }
  return null
}

export function buildWorkspaceSeedFromTodo(item: TodoItem): {
  name: string
  prompt: string
} {
  const name = item.title.trim().replace(/\s+/g, ' ').slice(0, 64)
  return {
    name,
    prompt: item.description.trim()
  }
}

export function buildTodoDispatchPrompt(item: TodoItem): string {
  return item.description.trim() || item.title.trim()
}
