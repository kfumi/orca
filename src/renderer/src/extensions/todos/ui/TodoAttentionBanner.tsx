import React from 'react'
import { ArrowRight } from 'lucide-react'
import { AgentQuestionIcon } from '@/components/agent/status/AgentQuestionIcon'
import { cn } from '@/lib/class-names'
import type { TodoWorkspaceAttentionTarget } from '../bridge/use-todo-workspace-agent-status'

type TodoAttentionBannerProps = {
  attention: TodoWorkspaceAttentionTarget
  className?: string
  onOpen: () => void
}

export function TodoAttentionBanner({
  attention,
  className,
  onOpen
}: TodoAttentionBannerProps): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation()
        onOpen()
      }}
      className={cn(
        'flex w-full items-center gap-1.5 rounded-md border border-agent-question/25 bg-agent-question/15 px-2 py-1 text-left text-2xs text-agent-question-text transition-colors hover:bg-agent-question/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className
      )}
    >
      <AgentQuestionIcon className="size-3 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{attention.summary}</span>
      {attention.count > 1 ? (
        <span className="shrink-0 tabular-nums opacity-80">+{attention.count - 1}</span>
      ) : null}
      <span className="inline-flex shrink-0 items-center gap-0.5 font-medium">
        <span>去处理</span>
        <ArrowRight className="size-3" aria-hidden />
      </span>
    </button>
  )
}
