import { folderWorkspaceKey, parseWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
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
  buildWorkspaceSeedFromTodo,
  findNewlyCreatedWorkspaceId,
  updateTodoItem
} from '../domain/todo-operations'
import { mutateTodoItems } from './todo-store'

const CANCEL_DISMISS_GRACE_MS = 1_500

let activeDispatchCleanup: (() => void) | null = null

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
