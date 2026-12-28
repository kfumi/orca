import React, { useMemo, useState } from 'react'
import { ArrowUpRight, Loader2, Pencil, Play, Plus, Trash2 } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/class-names'
import type { TodoItem, TodoStatus, TodoWorkspaceOption } from '../domain/types'
import { getTodoAttention } from '../domain/todo-operations'
import type { TodoWorkspaceAttentionTarget } from '../bridge/use-todo-workspace-agent-status'
import { formatRelativeTime, STATUS_META } from './todo-ui-meta'
import { TodoAttentionBanner } from './TodoAttentionBanner'
import { TodoItemMetaBadges } from './TodoItemMetaBadges'

type TodoBoardViewProps = {
  items: readonly TodoItem[]
  columns: readonly TodoStatus[]
  projectNameById: ReadonlyMap<string, string>
  workspaceById: ReadonlyMap<string, TodoWorkspaceOption>
  attentionByWorkspaceId: ReadonlyMap<string, TodoWorkspaceAttentionTarget>
  dispatchingIds: ReadonlySet<string>
  visibleDispatchingIds: ReadonlySet<string>
  onMoveStatus: (id: string, status: TodoStatus) => void
  onToggleDone: (id: string) => void
  onMarkDone: (id: string) => void
  onLaunchAgent: (item: TodoItem) => void
  onOpenWorkspace: (item: TodoItem) => void
  onOpenAttention: (target: TodoWorkspaceAttentionTarget) => void
  onEdit: (item: TodoItem) => void
  onRequestDelete: (item: TodoItem) => void
  onRequestClearDone: () => void
  onCreateInColumn: (status: TodoStatus) => void
}

export function TodoBoardView({
  items,
  columns,
  projectNameById,
  workspaceById,
  attentionByWorkspaceId,
  dispatchingIds,
  visibleDispatchingIds,
  onMoveStatus,
  onToggleDone,
  onMarkDone,
  onLaunchAgent,
  onOpenWorkspace,
  onOpenAttention,
  onEdit,
  onRequestDelete,
  onRequestClearDone,
  onCreateInColumn
}: TodoBoardViewProps): React.JSX.Element {
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dragOverStatus, setDragOverStatus] = useState<TodoStatus | null>(null)

  const itemsByStatus = useMemo(() => {
    const grouped: Record<TodoStatus, TodoItem[]> = {
      todo: [],
      in_progress: [],
      done: []
    }
    for (const item of items) {
      grouped[item.status].push(item)
    }
    return grouped
  }, [items])

  const handleDragStart = (item: TodoItem, event: React.DragEvent<HTMLDivElement>): void => {
    setDraggingId(item.id)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', item.id)
  }

  const handleDragOver = (status: TodoStatus, event: React.DragEvent<HTMLElement>): void => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    if (dragOverStatus !== status) {
      setDragOverStatus(status)
    }
  }

  const handleDrop = (status: TodoStatus, event: React.DragEvent<HTMLElement>): void => {
    event.preventDefault()
    const droppedId = draggingId ?? event.dataTransfer.getData('text/plain')
    setDraggingId(null)
    setDragOverStatus(null)
    if (!droppedId) {
      return
    }
    const target = items.find((item) => item.id === droppedId)
    if (target && target.status !== status) {
      onMoveStatus(droppedId, status)
    }
  }

  return (
    <div
      className={cn(
        'grid min-h-full min-w-0 gap-3 py-3 px-(--rail-page-gutter)',
        columns.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-2 xl:grid-cols-3'
      )}
    >
      {columns.map((status) => {
        const meta = STATUS_META[status]
        const StatusIcon = meta.Icon
        const columnItems = itemsByStatus[status]
        const isDropTarget = dragOverStatus === status

        return (
          <section
            key={status}
            data-todo-board-column={status}
            onDragOver={(event) => handleDragOver(status, event)}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setDragOverStatus((current) => (current === status ? null : current))
              }
            }}
            onDrop={(event) => handleDrop(status, event)}
            className={cn(
              'flex min-h-60 min-w-0 flex-col rounded-md border border-border/50 bg-muted/20 transition-[border-color,box-shadow]',
              isDropTarget && 'border-ring/70 ring-1 ring-ring/70'
            )}
          >
            <div className="flex h-9 shrink-0 items-center justify-between border-b border-border/50 px-3">
              <div className="flex min-w-0 items-center gap-1.5">
                <StatusIcon className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate text-xs font-medium text-foreground">{meta.label}</span>
                <span className="text-2xs tabular-nums text-muted-foreground">
                  {columnItems.length}
                </span>
              </div>
              <div className="flex items-center gap-0.5">
                {status === 'done' && columnItems.length > 0 ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-toolbar"
                        onClick={onRequestClearDone}
                        aria-label="清空已完成待办"
                        className="size-6 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-3" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top" sideOffset={4}>
                      清空已完成待办
                    </TooltipContent>
                  </Tooltip>
                ) : null}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-toolbar"
                      onClick={() => onCreateInColumn(status)}
                      aria-label={`在「${meta.label}」列新建待办`}
                      className="size-6"
                    >
                      <Plus className="size-3.5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="top" sideOffset={4}>
                    在此列新建待办
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>

            <div className="flex flex-1 flex-col gap-2 p-2">
              {columnItems.length === 0 ? (
                <div className="flex flex-1 items-center justify-center rounded-md border border-dashed border-border/50 px-3 py-8 text-center text-2xs text-muted-foreground/75">
                  拖拽任务到此列，或点击右上角 + 添加
                </div>
              ) : (
                columnItems.map((item) => {
                  const isDone = item.status === 'done'
                  const projectName = item.projectId
                    ? (projectNameById.get(item.projectId) ?? null)
                    : null
                  const linkedWorkspace = item.workspaceId
                    ? (workspaceById.get(item.workspaceId) ?? null)
                    : null
                  const attention = linkedWorkspace
                    ? getTodoAttention(item, attentionByWorkspaceId)
                    : null
                  const isDispatching = dispatchingIds.has(item.id)
                  const showDispatchingSpinner = visibleDispatchingIds.has(item.id)
                  const dragging = draggingId === item.id

                  return (
                    <div
                      key={item.id}
                      data-todo-card={item.id}
                      aria-busy={isDispatching || undefined}
                      draggable={!isDispatching}
                      onDragStart={(event) => {
                        if (isDispatching) {
                          event.preventDefault()
                          return
                        }
                        handleDragStart(item, event)
                      }}
                      onDragEnd={() => {
                        setDraggingId(null)
                        setDragOverStatus(null)
                      }}
                      className={cn(
                        'group flex flex-col gap-2 rounded-md border px-3 py-2.5 text-left transition',
                        isDispatching
                          ? 'cursor-wait opacity-80'
                          : 'cursor-grab active:cursor-grabbing',
                        attention
                          ? 'border-agent-question/45 bg-agent-question/[0.06] hover:border-agent-question/65 hover:bg-agent-question/10'
                          : 'border-border/50 bg-background hover:bg-accent/55',
                        isDone && 'opacity-70',
                        dragging && 'opacity-45'
                      )}
                    >
                      <div className="flex items-start gap-2">
                        <div className="pt-0.5">
                          <Checkbox
                            checked={isDone}
                            onCheckedChange={() => onToggleDone(item.id)}
                            aria-label={`标记「${item.title}」为${isDone ? '未完成' : '已完成'}`}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => onEdit(item)}
                          className={cn(
                            'min-w-0 flex-1 text-left text-[13px] font-medium leading-snug text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            isDone && 'line-through text-muted-foreground'
                          )}
                        >
                          {item.title}
                        </button>
                      </div>

                      {item.description ? (
                        <p className="line-clamp-2 pl-6 text-xs leading-relaxed text-muted-foreground">
                          {item.description}
                        </p>
                      ) : null}

                      {showDispatchingSpinner ? (
                        <div className="flex items-center gap-1.5 pl-6 text-2xs text-muted-foreground">
                          <Loader2 className="size-3 animate-spin" aria-hidden />
                          <span>正在向工作区派发…</span>
                        </div>
                      ) : null}

                      {attention ? (
                        <div className="pl-6">
                          <TodoAttentionBanner
                            attention={attention}
                            onOpen={() => onOpenAttention(attention)}
                          />
                        </div>
                      ) : null}

                      <div className="flex min-h-6 flex-wrap items-center justify-between gap-1.5 pl-6">
                        <TodoItemMetaBadges
                          item={item}
                          projectName={projectName}
                          linkedWorkspace={linkedWorkspace}
                          showPriority
                          compact
                          onOpenWorkspace={() => onOpenWorkspace(item)}
                          onMarkDone={() => onMarkDone(item.id)}
                        />

                        <div className="relative ml-auto flex h-6 w-20 shrink-0 items-center justify-end">
                          <span className="pointer-events-none text-2xs tabular-nums text-muted-foreground/75 transition-opacity group-hover:opacity-0 group-focus-within:opacity-0">
                            {formatRelativeTime(item.updatedAt)}
                          </span>
                          <div className="pointer-events-none absolute inset-0 flex items-center justify-end gap-0.5 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100">
                            {linkedWorkspace ? (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-toolbar"
                                    onClick={() => onOpenWorkspace(item)}
                                    aria-label="打开关联工作区"
                                    className="size-6"
                                  >
                                    <ArrowUpRight className="size-3" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent side="top" sideOffset={4}>
                                  打开工作区
                                </TooltipContent>
                              </Tooltip>
                            ) : (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-toolbar"
                                    onClick={() => onLaunchAgent(item)}
                                    aria-label="派发给 Agent"
                                    className="size-6"
                                  >
                                    <Play className="size-3" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent side="top" sideOffset={4}>
                                  派发给 Agent
                                </TooltipContent>
                              </Tooltip>
                            )}
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-toolbar"
                                  onClick={() => onEdit(item)}
                                  aria-label="编辑待办"
                                  className="size-6"
                                >
                                  <Pencil className="size-3" />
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
                                  className="size-6 text-muted-foreground hover:text-destructive"
                                >
                                  <Trash2 className="size-3" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent side="top" sideOffset={4}>
                                删除
                              </TooltipContent>
                            </Tooltip>
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}
