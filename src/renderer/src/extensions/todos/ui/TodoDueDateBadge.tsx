import React from 'react'
import { Calendar } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { classifyDueDate } from '../domain/todo-operations'

type TodoDueDateBadgeProps = {
  dueDate: string | null
  isDone: boolean
}

export function TodoDueDateBadge({
  dueDate,
  isDone
}: TodoDueDateBadgeProps): React.JSX.Element | null {
  if (!dueDate) {
    return null
  }
  const state = isDone ? null : classifyDueDate(dueDate)
  const shortDate = dueDate.slice(5)
  const label = state === 'today' ? '今天' : state === 'overdue' ? `已逾期 ${shortDate}` : shortDate

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-2xs tabular-nums',
        state === 'overdue'
          ? 'border-destructive/35 bg-destructive/10 font-medium text-destructive'
          : state === 'today'
            ? 'border-foreground/25 bg-secondary font-medium text-foreground'
            : 'border-border/60 bg-muted/40 text-muted-foreground'
      )}
      title={`截止日期：${dueDate}`}
    >
      <Calendar className="size-3 shrink-0" />
      <span>{label}</span>
    </span>
  )
}
