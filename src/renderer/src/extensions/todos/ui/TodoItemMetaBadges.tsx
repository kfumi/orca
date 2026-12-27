import React from 'react'
import { FolderGit2 } from 'lucide-react'
import { cn } from '@/lib/class-names'
import type { TodoItem, TodoWorkspaceOption } from '../domain/types'
import { PRIORITY_LABEL } from './todo-ui-meta'
import { TodoWorkspaceChip } from './TodoWorkspaceChip'
import { TodoDueDateBadge } from './TodoDueDateBadge'

type TodoItemMetaBadgesProps = {
  item: TodoItem
  projectName: string | null
  linkedWorkspace: TodoWorkspaceOption | null
  showPriority?: boolean
  compact?: boolean
  onOpenWorkspace: () => void
  onMarkDone: () => void
}

export function TodoItemMetaBadges({
  item,
  projectName,
  linkedWorkspace,
  showPriority = false,
  compact = false,
  onOpenWorkspace,
  onMarkDone
}: TodoItemMetaBadgesProps): React.JSX.Element | null {
  const isDone = item.status === 'done'
  const showPriorityBadge = showPriority && item.priority !== 'medium'
  const hasContent = Boolean(
    item.workspaceId || item.dueDate || showPriorityBadge || projectName || item.labels.length > 0
  )

  if (!hasContent) {
    return null
  }

  return (
    <div className={cn('flex min-w-0 flex-wrap items-center', compact ? 'gap-1' : 'gap-1.5')}>
      <TodoWorkspaceChip
        workspaceId={item.workspaceId}
        workspace={linkedWorkspace}
        isDone={isDone}
        onOpen={onOpenWorkspace}
        onMarkDone={onMarkDone}
      />
      <TodoDueDateBadge dueDate={item.dueDate} isDone={isDone} />
      {showPriorityBadge ? (
        <span
          className={cn(
            'inline-flex items-center rounded-full border px-1.5 py-0.5 text-2xs font-medium',
            item.priority === 'high'
              ? 'border-destructive/35 bg-destructive/10 text-destructive'
              : 'border-border/60 bg-muted/40 text-muted-foreground'
          )}
        >
          {PRIORITY_LABEL[item.priority]}
        </span>
      ) : null}
      {projectName ? (
        <span className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-muted/40 px-1.5 py-0.5 text-2xs text-muted-foreground">
          <FolderGit2 className="size-3 shrink-0" />
          <span className={cn('truncate', compact ? 'max-w-28' : 'max-w-44')}>{projectName}</span>
        </span>
      ) : null}
      {item.labels.map((label) => (
        <span
          key={label}
          className="rounded-md border border-border/50 bg-muted/50 px-1.5 py-0.5 text-2xs text-muted-foreground"
        >
          #{label}
        </span>
      ))}
    </div>
  )
}
