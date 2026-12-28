import { useCallback, useMemo, useRef } from 'react'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'
import {
  interactivePromptLabel,
  programReportedApproval
} from '#shared/native-chat/input/native-chat-interactive-prompt'
import { parsePaneKey } from '#shared/workspace-layout/stable-pane-id'
import { sayNativeChatApprovalTranslated } from '@/components/native-chat/prompts/native-chat-interactive-prompt'
import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { useAppStoreKeyWhen } from '@/store/use-app-store-keys'
import { selectWorktreeAgentActivitySummary } from '@/store/slices/agent-status/projection/worktree-agent-activity-summary'

export type TodoWorkspaceAgentState = 'waiting' | 'working' | 'failed' | 'done' | null

export type TodoWorkspaceAttentionTarget = {
  worktreeId: string
  tabId: string
  leafId: string | null
  executionHostId: ExecutionHostId | null
  summary: string
  count: number
}

export type TodoWatchedWorkspace = {
  id: string
  executionHostId: ExecutionHostId | null
}

const EMPTY_ATTENTION_MAP: ReadonlyMap<string, TodoWorkspaceAttentionTarget> = new Map()

function readWorkspaceAttentionTarget(
  agentStatusByPaneKey: AppState['agentStatusByPaneKey'],
  workspaceId: string,
  executionHostId: ExecutionHostId | null
): TodoWorkspaceAttentionTarget | null {
  const rows = agentStatusByPaneKey.projection.list(workspaceId)
  if (rows.length === 0) {
    return null
  }
  const attentionRows = rows.filter((row) => row.state === 'blocked' || row.state === 'waiting')
  if (attentionRows.length === 0) {
    return null
  }
  const primaryRow = attentionRows.find((row) => row.rowSource !== 'subagent') ?? attentionRows[0]
  const routingPaneKey = primaryRow.activationPaneKey ?? primaryRow.paneKey
  const parsed = parsePaneKey(routingPaneKey)
  const label =
    interactivePromptLabel(
      primaryRow.entry.interactivePrompt,
      primaryRow.entry.toolName,
      primaryRow.agentType,
      sayNativeChatApprovalTranslated
    ) ||
    programReportedApproval(primaryRow.entry)?.trim() ||
    ''
  return {
    worktreeId: workspaceId,
    tabId: parsed?.tabId ?? primaryRow.tab.id,
    leafId: parsed?.leafId ?? null,
    executionHostId,
    summary: label || (primaryRow.state === 'blocked' ? '需要权限审批' : '等待确认或输入'),
    count: attentionRows.length
  }
}

function sameAttentionTarget(
  a: TodoWorkspaceAttentionTarget | undefined,
  b: TodoWorkspaceAttentionTarget | undefined
): boolean {
  if (a === b) {
    return true
  }
  if (!a || !b) {
    return false
  }
  return (
    a.worktreeId === b.worktreeId &&
    a.tabId === b.tabId &&
    a.leafId === b.leafId &&
    a.executionHostId === b.executionHostId &&
    a.summary === b.summary &&
    a.count === b.count
  )
}

function sameAttentionMap(
  a: ReadonlyMap<string, TodoWorkspaceAttentionTarget>,
  b: ReadonlyMap<string, TodoWorkspaceAttentionTarget>
): boolean {
  if (a.size !== b.size) {
    return false
  }
  for (const [key, value] of a) {
    if (!sameAttentionTarget(value, b.get(key))) {
      return false
    }
  }
  return true
}

function readWatchedRevisionKey(
  agentStatusByPaneKey: AppState['agentStatusByPaneKey'],
  watchedWorkspaces: readonly TodoWatchedWorkspace[]
): string {
  let key = ''
  for (let i = 0; i < watchedWorkspaces.length; i += 1) {
    const rev = agentStatusByPaneKey.projection.revision(watchedWorkspaces[i].id)
    key = i === 0 ? `${rev}` : `${key},${rev}`
  }
  return key
}

export function useTodoWorkspaceAttentionMap(
  watchedWorkspaces: readonly TodoWatchedWorkspace[]
): ReadonlyMap<string, TodoWorkspaceAttentionTarget> {
  const prevMapRef = useRef<ReadonlyMap<string, TodoWorkspaceAttentionTarget>>(EMPTY_ATTENTION_MAP)
  const revisionSelector = useCallback(
    (agentStatusByPaneKey: AppState['agentStatusByPaneKey']) =>
      readWatchedRevisionKey(agentStatusByPaneKey, watchedWorkspaces),
    [watchedWorkspaces]
  )
  const revisionKey = useAppStoreKeyWhen(
    watchedWorkspaces.length > 0,
    'agentStatusByPaneKey',
    revisionSelector,
    ''
  )

  return useMemo(() => {
    if (watchedWorkspaces.length === 0 || !revisionKey) {
      prevMapRef.current = EMPTY_ATTENTION_MAP
      return EMPTY_ATTENTION_MAP
    }
    const agentStatusByPaneKey = useAppStore.getState().agentStatusByPaneKey
    const nextMap = new Map<string, TodoWorkspaceAttentionTarget>()
    for (const workspace of watchedWorkspaces) {
      const target = readWorkspaceAttentionTarget(
        agentStatusByPaneKey,
        workspace.id,
        workspace.executionHostId
      )
      if (target) {
        nextMap.set(workspace.id, target)
      }
    }
    const stableMap =
      nextMap.size === 0
        ? EMPTY_ATTENTION_MAP
        : sameAttentionMap(prevMapRef.current, nextMap)
          ? prevMapRef.current
          : nextMap
    prevMapRef.current = stableMap
    return stableMap
  }, [watchedWorkspaces, revisionKey])
}

export function useTodoWorkspaceAgentState(workspaceId: string | null): TodoWorkspaceAgentState {
  return useAppStoreKeyWhen(
    Boolean(workspaceId),
    'agentStatusByPaneKey',
    (agentStatusByPaneKey) => {
      if (!workspaceId) {
        return null
      }
      const summary = selectWorktreeAgentActivitySummary({ agentStatusByPaneKey }, workspaceId)
      if (
        summary.hasPermission ||
        agentStatusByPaneKey.projection
          .list(workspaceId)
          .some((row) => row.state === 'blocked' || row.state === 'waiting')
      ) {
        return 'waiting'
      }
      if (summary.hasLiveWorking || summary.hasLiveMonitoring) {
        return 'working'
      }
      if (summary.hasFailed || summary.hasInterrupted) {
        return 'failed'
      }
      if (summary.hasLiveDone) {
        return 'done'
      }
      return null
    },
    null
  )
}
