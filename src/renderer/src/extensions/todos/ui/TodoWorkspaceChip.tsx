import React from 'react'
import { ArrowUpRight, Check, Folder, GitBranch } from 'lucide-react'
import { cn } from '@/lib/class-names'
import type { TodoWorkspaceOption } from '../domain/types'
import {
  useTodoWorkspaceAgentState,
  type TodoWorkspaceAgentState
} from '../bridge/use-todo-workspace-agent-status'

const AGENT_STATE_META: Record<
  Exclude<TodoWorkspaceAgentState, null>,
  { label: string; dotClass: string; textClass: string }
> = {
  working: {
    label: '运行中',
    dotClass: 'bg-foreground animate-pulse motion-reduce:animate-none',
    textClass: 'text-foreground'
  },
  waiting: {
    label: '等待输入',
    dotClass: 'bg-status-warning',
    textClass: 'text-status-warning-text'
  },
  failed: {
    label: '已中断',
    dotClass: 'bg-destructive',
    textClass: 'text-destructive'
  },
  done: {
    label: '已完成',
    dotClass: 'bg-status-success',
    textClass: 'text-status-success'
  }
}

type TodoWorkspaceChipProps = {
  workspaceId: string | null
  workspace: TodoWorkspaceOption | null
  isDone: boolean
  onOpen: () => void
  onMarkDone: () => void
}

export function TodoWorkspaceChip({
  workspaceId,
  workspace,
  isDone,
  onOpen,
  onMarkDone
}: TodoWorkspaceChipProps): React.JSX.Element | null {
  const agentState = useTodoWorkspaceAgentState(workspace ? workspaceId : null)

  if (!workspaceId) {
    return null
  }

  const showQuickComplete = !isDone && (!workspace || agentState === 'done')

  if (!workspace) {
    return (
      <span className="inline-flex items-center gap-1">
        <span className="inline-flex items-center gap-1 rounded-md border border-dashed border-border/60 bg-muted/20 px-1.5 py-0.5 text-2xs italic text-muted-foreground/75">
          <GitBranch className="size-3 shrink-0" />
          <span>工作区已归档/移除</span>
        </span>
        {showQuickComplete ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              onMarkDone()
            }}
            className="inline-flex items-center gap-0.5 rounded-md border border-border/70 bg-background px-1.5 py-0.5 text-2xs font-medium text-foreground transition-colors hover:bg-accent"
          >
            <Check className="size-3" />
            <span>标为完成</span>
          </button>
        ) : null}
      </span>
    )
  }

  const Icon = workspace.kind === 'folder' ? Folder : GitBranch
  const stateMeta = agentState ? AGENT_STATE_META[agentState] : null

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation()
          onOpen()
        }}
        className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-secondary/70 px-1.5 py-0.5 text-2xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {stateMeta ? (
          <span className={cn('size-1.5 shrink-0 rounded-full', stateMeta.dotClass)} aria-hidden />
        ) : (
          <Icon className="size-3 shrink-0 text-muted-foreground" />
        )}
        <span className="max-w-32 truncate">{workspace.label}</span>
        {stateMeta ? (
          <span className={cn('shrink-0 font-normal', stateMeta.textClass)}>
            · {stateMeta.label}
          </span>
        ) : null}
        <ArrowUpRight className="size-3 shrink-0 text-muted-foreground" />
      </button>

      {showQuickComplete ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onMarkDone()
          }}
          className="inline-flex items-center gap-0.5 rounded-md border border-status-success-border bg-status-success-background px-1.5 py-0.5 text-2xs font-medium text-status-success transition-colors hover:opacity-90"
        >
          <Check className="size-3" />
          <span>标为完成</span>
        </button>
      ) : null}
    </span>
  )
}
