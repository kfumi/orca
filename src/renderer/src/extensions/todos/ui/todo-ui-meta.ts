import type React from 'react'
import { CheckCircle2, Circle, CircleDot } from 'lucide-react'
import type { TodoPriority, TodoStatus } from '../domain/types'

export const TODO_STATUS_ORDER: readonly TodoStatus[] = ['todo', 'in_progress', 'done']

export const PRIORITY_LABEL: Record<TodoPriority, string> = {
  high: '高优先级',
  medium: '中',
  low: '低优先级'
}

export const STATUS_META: Record<
  TodoStatus,
  { label: string; Icon: React.ComponentType<{ className?: string }>; className: string }
> = {
  todo: {
    label: '待办',
    Icon: Circle,
    className: 'border-border/70 bg-background text-muted-foreground hover:text-foreground'
  },
  in_progress: {
    label: '进行中',
    Icon: CircleDot,
    className: 'border-foreground/20 bg-secondary text-foreground hover:bg-secondary/80'
  },
  done: {
    label: '已完成',
    Icon: CheckCircle2,
    className: 'border-border/60 bg-muted/50 text-muted-foreground hover:text-foreground'
  }
}

export function isModEnterKeyDown(event: React.KeyboardEvent): boolean {
  if (event.key !== 'Enter') {
    return false
  }
  const isMod = navigator.userAgent.includes('Mac') ? event.metaKey : event.ctrlKey
  return isMod
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000))
  if (diffSec < 60) {
    return '刚刚'
  }
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) {
    return `${diffMin} 分钟前`
  }
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) {
    return `${diffHour} 小时前`
  }
  const diffDay = Math.floor(diffHour / 24)
  if (diffDay < 30) {
    return `${diffDay} 天前`
  }
  return new Date(timestamp).toLocaleDateString()
}
