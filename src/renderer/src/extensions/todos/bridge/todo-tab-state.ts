import { useSyncExternalStore } from 'react'

const STORAGE_KEY = 'orca.extensions.todos.tabActive.v2'

let active = readInitialActive()
const listeners = new Set<() => void>()

function readInitialActive(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== '0'
  } catch {
    return true
  }
}

export function getTodoTabActive(): boolean {
  return active
}

export function setTodoTabActive(next: boolean): void {
  if (active === next) {
    return
  }
  active = next
  try {
    window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0')
  } catch {
    // Ignore storage quota or privacy-mode failures.
  }
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useTodoTabActive(): boolean {
  return useSyncExternalStore(subscribe, getTodoTabActive, getTodoTabActive)
}

const VIEW_MODE_STORAGE_KEY = 'orca.extensions.todos.viewMode'
const RECENT_DONE_STORAGE_KEY = 'orca.extensions.todos.recentDoneOnly'

export function readTodoViewMode(): 'board' | 'list' {
  try {
    return window.localStorage.getItem(VIEW_MODE_STORAGE_KEY) === 'list' ? 'list' : 'board'
  } catch {
    return 'board'
  }
}

export function writeTodoViewMode(mode: 'board' | 'list'): void {
  try {
    window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode)
  } catch {
    // Ignore storage failures.
  }
}

export function readRecentDoneOnly(): boolean {
  try {
    return window.localStorage.getItem(RECENT_DONE_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function writeRecentDoneOnly(enabled: boolean): void {
  try {
    window.localStorage.setItem(RECENT_DONE_STORAGE_KEY, enabled ? '1' : '0')
  } catch {
    // Ignore storage failures.
  }
}
