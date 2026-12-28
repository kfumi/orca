import React from 'react'
import { ArrowUpRight, Pencil, Play, Trash2 } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/class-names'
import type { TodoItem, TodoWorkspaceOption } from '../domain/types'
import type { TodoWorkspaceAttentionTarget } from '../bridge/use-todo-workspace-agent-status'
import { formatRelativeTime, PRIORITY_LABEL, STATUS_META } from './todo-ui-meta'
import { TodoAttentionBanner } from './TodoAttentionBanner'
import { TodoItemMetaBadges } from './TodoItemMetaBadges'

type TodoItemRowProps = {
  item: TodoItem
  projectName: string | null
  linkedWorkspace: TodoWorkspaceOption | null
  attention: TodoWorkspaceAttentionTarget | null
  onToggleDone: (id: string) => void
  onMarkDone: (id: string) => void
  onCycleStatus: (item: TodoItem) => void
  onLaunchAgent: (item: TodoItem) => void
  onOpenWorkspace: (item: TodoItem) => void
  onOpenAttention: (target: TodoWorkspaceAttentionTarget) => void
  onEdit: (item: TodoItem) => void
  onRequestDelete: (item: TodoItem) => void
}

export function TodoItemRow({
  item,
  projectName,
  linkedWorkspace,
  attention,
  onToggleDone,
  onMarkDone,
  onCycleStatus,
  onLaunchAgent,
  onOpenWorkspace,
  onOpenAttention,
  onEdit,
  onRequestDelete
}: TodoItemRowProps): React.JSX.Element {
  const isDone = item.status === 'done'
  const statusMeta = STATUS_META[item.status]
  const StatusIcon = statusMeta.Icon

  return (
    <div
      data-todo-row={item.id}
      className={cn(
        'group flex items-start gap-3 border-b border-border/60 py-3 px-(--rail-page-gutter) transition-colors',
        attention ? 'bg-agent-question/[0.05] hover:bg-agent-question/10' : 'hover:bg-accent/55',
        isDone && 'opacity-65'
      )}
    >
      <div className="pt-0.5">
        <Checkbox
          checked={isDone}
          onCheckedChange={() => onToggleDone(item.id)}
          aria-label={`标记「${item.title}」为${isDone ? '未完成' : '已完成'}`}
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => onEdit(item)}
            className={cn(
              'min-w-0 truncate text-left text-[13px] font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              isDone && 'line-through text-muted-foreground'
            )}
          >
            {item.title}
          </button>

          <button
            type="button"
            onClick={() => onCycleStatus(item)}
            className={cn(
              'inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-2xs font-medium transition-colors',
              statusMeta.className
            )}
          >
            <StatusIcon className="size-3 shrink-0" />
            <span>{statusMeta.label}</span>
          </button>

          {item.priority !== 'medium' ? (
            <span
              className={cn(
                'inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-2xs font-medium',
                item.priority === 'high'
                  ? 'border-destructive/35 bg-destructive/10 text-destructive'
                  : 'border-border/60 bg-muted/40 text-muted-foreground'
              )}
            >
              {PRIORITY_LABEL[item.priority]}
            </span>
          ) : null}
        </div>

        {item.description ? (
          <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
            {item.description}
          </p>
        ) : null}

        {attention ? (
          <TodoAttentionBanner
            attention={attention}
            className="max-w-xl"
            onOpen={() => onOpenAttention(attention)}
          />
        ) : null}

        <TodoItemMetaBadges
          item={item}
          projectName={projectName}
          linkedWorkspace={linkedWorkspace}
          onOpenWorkspace={() => onOpenWorkspace(item)}
          onMarkDone={() => onMarkDone(item.id)}
        />
      </div>

      <div className="relative flex h-7 w-40 shrink-0 items-center justify-end self-center">
        <span className="pointer-events-none text-2xs tabular-nums text-muted-foreground/80 transition-opacity group-hover:opacity-0 group-focus-within:opacity-0">
          {formatRelativeTime(item.updatedAt)}
        </span>

        <div className="pointer-events-none absolute inset-0 flex items-center justify-end gap-1 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100">
          {linkedWorkspace ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => onOpenWorkspace(item)}
              className="h-7 gap-1 px-2 text-xs"
            >
              <ArrowUpRight className="size-3" />
              <span>打开工作区</span>
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => onLaunchAgent(item)}
              className="h-7 gap-1 px-2 text-xs"
            >
              <Play className="size-3" />
              <span>派发 Agent</span>
            </Button>
          )}

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-toolbar"
                onClick={() => onEdit(item)}
                aria-label="编辑待办"
              >
                <Pencil className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={4}>
              编辑
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-toolbar"
                onClick={() => onRequestDelete(item)}
                aria-label="删除待办"
                className="text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={4}>
              删除
            </TooltipContent>
          </Tooltip>
        </div>
      </div>
    </div>
  )
}
