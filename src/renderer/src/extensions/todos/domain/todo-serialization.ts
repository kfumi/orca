import type { TodoExportPayload, TodoItem, TodoPriority, TodoStatus } from './types'
import { normalizeDueDate } from './todo-dates'

const VALID_STATUSES = new Set<TodoStatus>(['todo', 'in_progress', 'done'])
const VALID_PRIORITIES = new Set<TodoPriority>(['low', 'medium', 'high'])

export function createTodoId(): string {
  const randomPart = Math.random().toString(36).slice(2, 10)
  return `todo-${Date.now().toString(36)}-${randomPart}`
}

export function normalizeLabels(labels: readonly string[] | undefined): string[] {
  if (!labels) {
    return []
  }
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of labels) {
    const label = raw.trim()
    if (!label) {
      continue
    }
    const key = label.toLowerCase()
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    result.push(label)
  }
  return result
}

export function parseLabelInput(value: string): string[] {
  return normalizeLabels(value.split(/[,，]/))
}

export function serializeTodoExport(items: readonly TodoItem[], now = Date.now()): string {
  const payload: TodoExportPayload = {
    version: 1,
    exportedAt: now,
    items: [...items]
  }
  return JSON.stringify(payload, null, 2)
}

export function parseTodoImport(raw: unknown): TodoItem[] | null {
  let candidateList: unknown = raw
  if (raw && typeof raw === 'object' && 'items' in raw) {
    candidateList = (raw as { items: unknown }).items
  }
  if (!Array.isArray(candidateList)) {
    return null
  }
  const parsed: TodoItem[] = []
  const seenIds = new Set<string>()
  const now = Date.now()
  for (const entry of candidateList) {
    const normalized = normalizeStoredTodo(entry, now)
    if (!normalized || seenIds.has(normalized.id)) {
      continue
    }
    seenIds.add(normalized.id)
    parsed.push(normalized)
  }
  return parsed
}

export function mergeImportedTodos(
  existing: readonly TodoItem[],
  incoming: readonly TodoItem[]
): { items: TodoItem[]; addedCount: number; skippedCount: number } {
  const existingIds = new Set(existing.map((item) => item.id))
  const seenIncoming = new Set<string>()
  const added: TodoItem[] = []
  let skippedCount = 0

  for (const item of incoming) {
    if (existingIds.has(item.id) || seenIncoming.has(item.id)) {
      skippedCount += 1
      continue
    }
    seenIncoming.add(item.id)
    added.push(item)
  }

  return {
    items: [...added, ...existing],
    addedCount: added.length,
    skippedCount
  }
}

/** Merge disk data loaded asynchronously with any in-memory edits made before hydration finished. */
export function mergeHydratedTodos(
  diskItems: readonly TodoItem[],
  memoryItems: readonly TodoItem[],
  preHydrationAddedOrEditedIds: ReadonlySet<string>,
  preHydrationRemovedIds: ReadonlySet<string>
): TodoItem[] {
  const memoryById = new Map(memoryItems.map((item) => [item.id, item]))
  const merged: TodoItem[] = []
  const includedIds = new Set<string>()

  // Preserve newly created or edited in-memory items first.
  for (const item of memoryItems) {
    if (preHydrationAddedOrEditedIds.has(item.id)) {
      merged.push(item)
      includedIds.add(item.id)
    }
  }

  // Retain all disk items not explicitly overwritten or deleted before hydration.
  for (const diskItem of diskItems) {
    if (includedIds.has(diskItem.id) || preHydrationRemovedIds.has(diskItem.id)) {
      continue
    }
    const localOverride = memoryById.get(diskItem.id)
    if (localOverride && localOverride.updatedAt > diskItem.updatedAt) {
      merged.push(localOverride)
    } else {
      merged.push(diskItem)
    }
    includedIds.add(diskItem.id)
  }

  return merged
}

export function normalizeStoredTodo(entry: unknown, fallbackTime = Date.now()): TodoItem | null {
  if (!entry || typeof entry !== 'object') {
    return null
  }
  const raw = entry as Record<string, unknown>
  const title = typeof raw.title === 'string' ? raw.title.trim() : ''
  if (!title) {
    return null
  }
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : createTodoId()
  const status: TodoStatus = VALID_STATUSES.has(raw.status as TodoStatus)
    ? (raw.status as TodoStatus)
    : 'todo'
  const priority: TodoPriority = VALID_PRIORITIES.has(raw.priority as TodoPriority)
    ? (raw.priority as TodoPriority)
    : 'medium'
  const description = typeof raw.description === 'string' ? raw.description.trim() : ''
  const labels = Array.isArray(raw.labels)
    ? normalizeLabels(raw.labels.filter((item): item is string => typeof item === 'string'))
    : []
  const projectId =
    typeof raw.projectId === 'string' && raw.projectId.trim() ? raw.projectId.trim() : null
  const workspaceId =
    typeof raw.workspaceId === 'string' && raw.workspaceId.trim() ? raw.workspaceId.trim() : null
  const dueDate = normalizeDueDate(raw.dueDate)
  const createdAt =
    typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
      ? raw.createdAt
      : fallbackTime
  const updatedAt =
    typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : createdAt
  const completedAt =
    status === 'done'
      ? typeof raw.completedAt === 'number' && Number.isFinite(raw.completedAt)
        ? raw.completedAt
        : updatedAt
      : null

  return {
    id,
    title,
    description,
    status,
    priority,
    labels,
    projectId,
    workspaceId,
    dueDate,
    completedAt,
    createdAt,
    updatedAt
  }
}
