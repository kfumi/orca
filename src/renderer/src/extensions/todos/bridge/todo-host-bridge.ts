import { createNonSecureContextUuid } from '#shared/identifiers/non-secure-context-uuid'
import { folderWorkspaceKey, parseWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import { selectActivityInboxEnabled } from '@/lib/activity-center-enabled'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import { settleAgentTabLaunch } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab-host-agents'
import { resolveDefaultAgentForWorktreeNewTab } from '@/lib/agent-session/launch/shortcuts/agent-tab-shortcuts'
import { botChatDefaults } from '@/components/terminal/keyboard-shortcuts/agent-tab-shortcut-launch'
import { readNewAgentTabDefault } from '@/components/terminal/keyboard-shortcuts/terminal-agent-tab-shortcut'
import { revealAgentPane } from '@/lib/workspace/activation/reveal-agent-pane'
import { mountCreatedWorktreeStartupTabsInBackground } from '@/lib/workspace/creation/worktree-creation-background-mount'
import { appStoreActions } from '@/store/actions'
import { useAppStore } from '@/store/index'
import { subscribeAppStoreKeys } from '@/store/use-app-store-keys'
import {
  activateAndRevealFolderWorkspace,
  activateAndRevealWorktreeWithOutcome
} from '@/lib/workspace/activation/worktree-activation'
import { workspaceNavigationRequested } from '@/lib/workspace/activation/worktree-activation-outcome'
import type { TodoItem } from '../domain/types'
import {
  buildTodoDispatchPrompt,
  buildWorkspaceSeedFromTodo,
  findNewlyCreatedWorkspaceId,
  updateTodoItem
} from '../domain/todo-operations'
import { mutateTodoItems } from './todo-store'
import type { TodoWorkspaceAttentionTarget } from './use-todo-workspace-agent-status'

const CANCEL_DISMISS_GRACE_MS = 1_500

let activeDispatchCleanup: (() => void) | null = null
const inFlightWorkspaceDispatches = new Set<string>()

function collectCurrentWorkspaceIds(): string[] {
  const state = useAppStore.getState()
  const ids: string[] = []
  for (const worktree of state.allWorktrees()) {
    if (!worktree.isArchived) {
      ids.push(worktree.id)
    }
  }
  for (const folder of state.folderWorkspaces) {
    if (!folder.isArchived) {
      ids.push(folderWorkspaceKey(folder.id))
    }
  }
  return ids
}

function collectPendingCreationIds(): string[] {
  return Object.keys(useAppStore.getState().pendingWorktreeCreations ?? {})
}

function bindCreatedWorkspaceToTodo(todoId: string, workspaceId: string): void {
  mutateTodoItems((existing) => {
    const target = existing.find((item) => item.id === todoId)
    if (!target) {
      return [...existing]
    }
    return updateTodoItem(existing, todoId, {
      workspaceId,
      ...(target.status === 'todo' ? { status: 'in_progress' } : {})
    })
  })
}

function watchCreatedWorkspaceForTodo(
  todoId: string,
  onWorkspaceLinked?: (workspaceId: string) => void
): void {
  activeDispatchCleanup?.()
  const baselineWorkspaceIds = new Set(collectCurrentWorkspaceIds())
  const baselinePendingIds = new Set(collectPendingCreationIds())
  let trackedPendingId: string | null = null
  let cancelTimer: ReturnType<typeof setTimeout> | null = null
  let disposed = false

  const cleanup = (): void => {
    if (disposed) {
      return
    }
    disposed = true
    if (cancelTimer !== null) {
      clearTimeout(cancelTimer)
      cancelTimer = null
    }
    unsubscribe()
    if (activeDispatchCleanup === cleanup) {
      activeDispatchCleanup = null
    }
  }

  const unsubscribe = subscribeAppStoreKeys(
    ['worktreesByRepo', 'folderWorkspaces', 'pendingWorktreeCreations', 'activeModal'],
    () => {
      if (disposed) {
        return
      }
      const createdId = findNewlyCreatedWorkspaceId(
        baselineWorkspaceIds,
        collectCurrentWorkspaceIds()
      )
      if (createdId) {
        bindCreatedWorkspaceToTodo(todoId, createdId)
        onWorkspaceLinked?.(createdId)
        cleanup()
        return
      }

      const currentPendingIds = collectPendingCreationIds()
      if (!trackedPendingId) {
        trackedPendingId = findNewlyCreatedWorkspaceId(baselinePendingIds, currentPendingIds)
        if (trackedPendingId && cancelTimer !== null) {
          clearTimeout(cancelTimer)
          cancelTimer = null
        }
      } else if (!currentPendingIds.includes(trackedPendingId)) {
        // Tracked pending creation finished without a new workspace (failed or cancelled).
        cleanup()
        return
      }

      if (
        !trackedPendingId &&
        useAppStore.getState().activeModal !== 'new-workspace-composer' &&
        cancelTimer === null
      ) {
        // Short window catches synchronous folder creation while avoiding binding unrelated later creates after cancel.
        cancelTimer = setTimeout(cleanup, CANCEL_DISMISS_GRACE_MS)
      }
    }
  )

  activeDispatchCleanup = cleanup
}

export function launchWorkspaceForTodo(
  item: TodoItem,
  onWorkspaceLinked?: (workspaceId: string) => void
): void {
  const seed = buildWorkspaceSeedFromTodo(item)
  watchCreatedWorkspaceForTodo(item.id, onWorkspaceLinked)
  appStoreActions.openModal('new-workspace-composer', {
    prefilledName: seed.name,
    ...(item.projectId ? { initialRepoId: item.projectId } : {}),
    ...(seed.prompt ? { initialPrompt: seed.prompt } : {}),
    telemetrySource: 'sidebar'
  })
}

export function openLinkedWorkspace(workspaceId: string): boolean {
  const parsed = parseWorkspaceKey(workspaceId)
  if (parsed?.type === 'folder') {
    const result = activateAndRevealFolderWorkspace(parsed.folderWorkspaceId, {
      navigationIntent: 'user-open'
    })
    return result !== false
  }
  const result = activateAndRevealWorktreeWithOutcome(workspaceId, {
    navigationIntent: 'user-open'
  })
  return workspaceNavigationRequested(result)
}

export function openTodoAttentionPane(target: TodoWorkspaceAttentionTarget): boolean {
  const revealed = revealAgentPane(
    {
      worktreeId: target.worktreeId,
      tabId: target.tabId,
      leafId: target.leafId,
      executionHostId: target.executionHostId
    },
    { showWorkspaceList: selectActivityInboxEnabled(useAppStore.getState()) }
  )
  return revealed || openLinkedWorkspace(target.worktreeId)
}

function isLiveWorkspaceId(workspaceId: string): boolean {
  return collectCurrentWorkspaceIds().includes(workspaceId)
}

export type TodoExistingWorkspaceDispatchResult =
  | { ok: true }
  | {
      ok: false
      reason: 'empty-prompt' | 'no-agent' | 'workspace-missing' | 'failed' | 'in-flight'
      notified?: boolean
    }

export async function dispatchTodoToExistingWorkspace(
  item: TodoItem,
  workspaceId: string
): Promise<TodoExistingWorkspaceDispatchResult> {
  const prompt = buildTodoDispatchPrompt(item)
  if (!prompt) {
    return { ok: false, reason: 'empty-prompt' }
  }
  if (inFlightWorkspaceDispatches.has(item.id)) {
    return { ok: false, reason: 'in-flight' }
  }
  inFlightWorkspaceDispatches.add(item.id)
  try {
    const state = useAppStore.getState()
    const agent =
      readNewAgentTabDefault(state, workspaceId) ??
      (await resolveDefaultAgentForWorktreeNewTab(useAppStore.getState, workspaceId))
    if (!agent) {
      return { ok: false, reason: 'no-agent' }
    }
    if (!isLiveWorkspaceId(workspaceId)) {
      return { ok: false, reason: 'workspace-missing' }
    }
    const latestState = useAppStore.getState()
    const groupId =
      latestState.activeGroupIdByWorktree[workspaceId] ??
      latestState.groupsByWorktree[workspaceId]?.[0]?.id
    const outcome = launchAgentInNewTabWithOutcome({
      requestId: createNonSecureContextUuid(),
      agent,
      worktreeId: workspaceId,
      groupId,
      prompt,
      promptDelivery: 'submit-after-ready',
      activate: false,
      chatSessionOptions: botChatDefaults(workspaceId, agent),
      launchSource: 'tab_bar_quick_launch'
    })
    if (!outcome) {
      return { ok: false, reason: 'failed', notified: false }
    }
    if ('refused' in outcome) {
      return { ok: false, reason: 'failed', notified: outcome.refused.failureNotified }
    }
    if (outcome.surface.kind === 'local-terminal') {
      // Hidden workspaces do not mount renderer terminals unless explicitly requested in the background.
      mountCreatedWorktreeStartupTabsInBackground(workspaceId)
    }
    const settled = await settleAgentTabLaunch(outcome)
    if (settled.kind === 'cancelled' || settled.kind === 'failed') {
      return {
        ok: false,
        reason: 'failed',
        notified: 'notified' in settled && settled.notified === true
      }
    }
    if (outcome.promptDeliveryResult) {
      const delivery = await outcome.promptDeliveryResult
      if (!delivery.delivered) {
        return { ok: false, reason: 'failed', notified: delivery.failureNotified }
      }
    }
    return { ok: true }
  } catch {
    return { ok: false, reason: 'failed', notified: false }
  } finally {
    inFlightWorkspaceDispatches.delete(item.id)
  }
}
