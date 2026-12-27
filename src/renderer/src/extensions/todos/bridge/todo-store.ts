import { useEffect, useSyncExternalStore } from 'react'
import type { TodoItem } from '../domain/types'
import { mergeHydratedTodos, parseTodoImport, serializeTodoExport } from '../domain/todo-operations'

const TODOS_STORAGE_KEY = 'orca.extensions.todos.items.v1'
const FILE_WRITE_DEBOUNCE_MS = 180

const listeners = new Set<() => void>()
let itemsSnapshot: TodoItem[] = loadLocalStorageFallback()
let hydrationPromise: Promise<void> | null = null
let hydratedFromFile = !window.api?.app?.todos
let writeTimer: ReturnType<typeof setTimeout> | null = null
const preHydrationTouchedIds = new Set<string>()
const preHydrationRemovedIds = new Set<string>()

function loadLocalStorageFallback(): TodoItem[] {
  try {
    const raw = window.localStorage.getItem(TODOS_STORAGE_KEY)
    if (!raw) {
      return []
    }
    return parseTodoImport(JSON.parse(raw)) ?? []
  } catch {
    return []
  }
}

function saveLocalStorageFallback(items: readonly TodoItem[]): void {
  try {
    window.localStorage.setItem(TODOS_STORAGE_KEY, JSON.stringify(items))
  } catch {
    // Ignore storage quota or privacy-mode failures.
  }
}

function scheduleFileWrite(items: readonly TodoItem[]): void {
  const todosApi = window.api?.app?.todos
  if (!todosApi || !hydratedFromFile) {
    return
  }
  if (writeTimer !== null) {
    clearTimeout(writeTimer)
  }
  const serialized = serializeTodoExport(items)
  writeTimer = setTimeout(() => {
    writeTimer = null
    void todosApi.write(serialized).catch(() => {
      // Keep localStorage copy if disk write fails transiently.
    })
  }, FILE_WRITE_DEBOUNCE_MS)
}

function emitChange(): void {
  for (const listener of listeners) {
    listener()
  }
}

function recordPreHydrationDelta(prev: readonly TodoItem[], next: readonly TodoItem[]): void {
  const prevById = new Map(prev.map((item) => [item.id, item]))
  const nextIds = new Set(next.map((item) => item.id))
  for (const item of next) {
    const prior = prevById.get(item.id)
    if (!prior || prior.updatedAt !== item.updatedAt) {
      preHydrationTouchedIds.add(item.id)
      preHydrationRemovedIds.delete(item.id)
    }
  }
  for (const prior of prev) {
    if (!nextIds.has(prior.id)) {
      preHydrationRemovedIds.add(prior.id)
      preHydrationTouchedIds.delete(prior.id)
    }
  }
}

export function getTodoItemsSnapshot(): TodoItem[] {
  return itemsSnapshot
}

export function setTodoItemsSnapshot(next: TodoItem[]): void {
  if (!hydratedFromFile) {
    recordPreHydrationDelta(itemsSnapshot, next)
    void ensureTodosHydratedFromFile()
  }
  itemsSnapshot = next
  saveLocalStorageFallback(next)
  scheduleFileWrite(next)
  emitChange()
}

export function mutateTodoItems(updater: (prev: readonly TodoItem[]) => TodoItem[]): void {
  setTodoItemsSnapshot(updater(itemsSnapshot))
}

export function ensureTodosHydratedFromFile(): Promise<void> {
  if (hydrationPromise) {
    return hydrationPromise
  }
  const todosApi = window.api?.app?.todos
  if (!todosApi) {
    hydratedFromFile = true
    hydrationPromise = Promise.resolve()
    return hydrationPromise
  }
  hydrationPromise = (async () => {
    try {
      const raw = await todosApi.read()
      hydratedFromFile = true
      if (raw === null) {
        if (itemsSnapshot.length > 0) {
          await todosApi.write(serializeTodoExport(itemsSnapshot))
        }
        return
      }
      const parsed = parseTodoImport(JSON.parse(raw))
      if (!parsed) {
        return
      }
      const hasPreHydrationEdits =
        preHydrationTouchedIds.size > 0 || preHydrationRemovedIds.size > 0
      const resolved = hasPreHydrationEdits
        ? mergeHydratedTodos(parsed, itemsSnapshot, preHydrationTouchedIds, preHydrationRemovedIds)
        : parsed
      preHydrationTouchedIds.clear()
      preHydrationRemovedIds.clear()
      itemsSnapshot = resolved
      saveLocalStorageFallback(resolved)
      if (hasPreHydrationEdits) {
        scheduleFileWrite(resolved)
      }
      emitChange()
    } catch {
      hydratedFromFile = true
    }
  })()
  return hydrationPromise
}

export async function getTodosStorageFilePath(): Promise<string | null> {
  const todosApi = window.api?.app?.todos
  if (!todosApi) {
    return null
  }
  try {
    return await todosApi.getPath()
  } catch {
    return null
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useTodoItems(): TodoItem[] {
  useEffect(() => {
    void ensureTodosHydratedFromFile()
  }, [])
  return useSyncExternalStore(subscribe, getTodoItemsSnapshot, getTodoItemsSnapshot)
}
