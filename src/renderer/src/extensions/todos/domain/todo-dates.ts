import type { TodoItem } from './types'

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export type DueDateState = 'overdue' | 'today' | 'upcoming' | null

export function formatLocalDate(date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function addDaysToLocalDate(days: number, base = new Date()): string {
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days)
  return formatLocalDate(next)
}

export function normalizeDueDate(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return ISO_DATE_PATTERN.test(trimmed) ? trimmed : null
}

export function classifyDueDate(
  dueDate: string | null | undefined,
  todayDate = formatLocalDate()
): DueDateState {
  if (!dueDate || !ISO_DATE_PATTERN.test(dueDate)) {
    return null
  }
  if (dueDate < todayDate) {
    return 'overdue'
  }
  if (dueDate === todayDate) {
    return 'today'
  }
  return 'upcoming'
}

export function isTodoInTodayFocus(item: TodoItem, todayDate = formatLocalDate()): boolean {
  if (item.status === 'done') {
    return false
  }
  const dueState = classifyDueDate(item.dueDate, todayDate)
  return dueState === 'overdue' || dueState === 'today' || item.priority === 'high'
}
