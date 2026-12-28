import { useMemo } from 'react'
import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import { useAllWorktrees } from '@/store/slices/worktrees/listing/use-worktree-catalog'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { TodoWorkspaceOption } from '../domain/types'

export function useTodoWorkspaces(): readonly TodoWorkspaceOption[] {
  const worktrees = useAllWorktrees()
  const folderWorkspaces = useAppStoreKey('folderWorkspaces')

  return useMemo(() => {
    const result: TodoWorkspaceOption[] = []
    for (const worktree of worktrees) {
      if (worktree.isArchived) {
        continue
      }
      result.push({
        id: worktree.id,
        kind: 'worktree',
        label: worktree.displayName || worktree.branch || worktree.id,
        branch: worktree.branch || null,
        repoId: worktree.repoId,
        executionHostId: worktree.hostId ?? null
      })
    }
    for (const folder of folderWorkspaces) {
      if (folder.isArchived) {
        continue
      }
      result.push({
        id: folderWorkspaceKey(folder.id),
        kind: 'folder',
        label: folder.name,
        branch: null,
        repoId: folder.projectId ?? null,
        executionHostId: folder.executionHostId ?? null
      })
    }
    return result
  }, [worktrees, folderWorkspaces])
}
