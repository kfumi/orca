import React from 'react'
import { CalendarCheck, Columns3, List, Search, X } from 'lucide-react'
import { AgentQuestionIcon } from '@/components/agent/status/AgentQuestionIcon'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { cn } from '@/lib/class-names'
import type { TodoPriority, TodoProjectFilter, TodoProjectOption } from '../domain/types'

export type TodoViewMode = 'board' | 'list'

const SELECT_ALL_PROJECTS = '__all__'
const SELECT_UNASSIGNED_PROJECT = '__unassigned__'

function encodeProjectFilter(filter: TodoProjectFilter): string {
  if (filter.kind === 'all') {
    return SELECT_ALL_PROJECTS
  }
  if (filter.kind === 'unassigned') {
    return SELECT_UNASSIGNED_PROJECT
  }
  return filter.projectId
}

function decodeProjectFilter(value: string): TodoProjectFilter {
  if (value === SELECT_ALL_PROJECTS) {
    return { kind: 'all' }
  }
  if (value === SELECT_UNASSIGNED_PROJECT) {
    return { kind: 'unassigned' }
  }
  return { kind: 'project', projectId: value }
}

type TodoToolbarControlsProps = {
  viewMode: TodoViewMode
  onViewModeChange: (mode: TodoViewMode) => void
  todayOnly: boolean
  onTodayOnlyChange: (next: boolean) => void
  attentionCount: number
  attentionOnly: boolean
  onAttentionOnlyChange: (next: boolean) => void
  projectFilter: TodoProjectFilter
  onProjectFilterChange: (value: TodoProjectFilter) => void
  priorityFilter: 'all' | TodoPriority
  onPriorityFilterChange: (value: 'all' | TodoPriority) => void
  query: string
  onQueryChange: (value: string) => void
  projects: readonly TodoProjectOption[]
}

function TodoFilterToggleButton({
  active,
  tone = 'default',
  onClick,
  children
}: {
  active: boolean
  tone?: 'default' | 'attention'
  onClick: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <Button
      type="button"
      variant="outline"
      size="xs"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'h-7 gap-1.5 px-2.5 text-xs font-medium shadow-xs',
        active
          ? 'border-border/50 bg-foreground/90 text-background hover:bg-foreground/85 hover:text-background'
          : tone === 'attention'
            ? 'border-agent-question/40 bg-agent-question/15 text-agent-question-text hover:bg-agent-question/25 hover:text-agent-question-text'
            : 'border-border/60 bg-background text-foreground hover:bg-muted/60'
      )}
    >
      {children}
    </Button>
  )
}

export function TodoToolbarControls({
  viewMode,
  onViewModeChange,
  todayOnly,
  onTodayOnlyChange,
  attentionCount,
  attentionOnly,
  onAttentionOnlyChange,
  projectFilter,
  onProjectFilterChange,
  priorityFilter,
  onPriorityFilterChange,
  query,
  onQueryChange,
  projects
}: TodoToolbarControlsProps): React.JSX.Element {
  return (
    <div className="flex items-center gap-1.5">
      {attentionCount > 0 || attentionOnly ? (
        <TodoFilterToggleButton
          active={attentionOnly}
          tone="attention"
          onClick={() => onAttentionOnlyChange(!attentionOnly)}
        >
          <AgentQuestionIcon className={cn('size-3.5', attentionOnly && 'text-background')} />
          <span>待我处理</span>
          <span className="tabular-nums opacity-85">{attentionCount}</span>
        </TodoFilterToggleButton>
      ) : null}

      <TodoFilterToggleButton active={todayOnly} onClick={() => onTodayOnlyChange(!todayOnly)}>
        <CalendarCheck className="size-3.5" />
        <span>今日聚焦</span>
      </TodoFilterToggleButton>

      <div
        role="group"
        aria-label="视图切换"
        className="flex items-center rounded-md border border-border p-0.5"
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label="看板视图"
              aria-pressed={viewMode === 'board'}
              onClick={() => onViewModeChange('board')}
              className={cn(
                'flex size-6 items-center justify-center rounded-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                viewMode === 'board'
                  ? 'bg-muted text-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              )}
            >
              <Columns3 className="size-3.5" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={4}>
            看板视图
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label="列表视图"
              aria-pressed={viewMode === 'list'}
              onClick={() => onViewModeChange('list')}
              className={cn(
                'flex size-6 items-center justify-center rounded-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                viewMode === 'list'
                  ? 'bg-muted text-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              )}
            >
              <List className="size-3.5" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={4}>
            列表视图
          </TooltipContent>
        </Tooltip>
      </div>

      <Select
        value={encodeProjectFilter(projectFilter)}
        onValueChange={(value) => onProjectFilterChange(decodeProjectFilter(value))}
      >
        <SelectTrigger size="xs" className="h-7 max-w-44 min-w-28" aria-label="按项目筛选">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={SELECT_ALL_PROJECTS}>全部项目</SelectItem>
          <SelectItem value={SELECT_UNASSIGNED_PROJECT}>未关联项目</SelectItem>
          {projects.map((project) => (
            <SelectItem key={project.id} value={project.id}>
              {project.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={priorityFilter}
        onValueChange={(value) => onPriorityFilterChange(value as 'all' | TodoPriority)}
      >
        <SelectTrigger size="xs" className="h-7 w-25" aria-label="按优先级筛选">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">全部优先级</SelectItem>
          <SelectItem value="high">高优先级</SelectItem>
          <SelectItem value="medium">中优先级</SelectItem>
          <SelectItem value="low">低优先级</SelectItem>
        </SelectContent>
      </Select>

      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-2 size-3.5 text-muted-foreground" />
        <Input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="搜索待办…"
          className="h-7 w-40 pl-7 pr-6 text-xs"
        />
        {query ? (
          <button
            type="button"
            onClick={() => onQueryChange('')}
            aria-label="清空搜索"
            className="absolute right-1.5 text-muted-foreground hover:text-foreground"
          >
            <X className="size-3" />
          </button>
        ) : null}
      </div>
    </div>
  )
}
