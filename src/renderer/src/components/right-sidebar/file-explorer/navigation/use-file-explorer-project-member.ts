import { useCallback, useMemo, useState } from 'react'
import { BoundedMap } from '../../../../../../shared/collections/bounded-map'
import { getRepoExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import { normalizeRuntimePathForComparison } from '../../../../../../shared/file-access/cross-platform-path'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import { getRepoMainWorktreeId } from '../../../../../../shared/worktree/id'
import type { Worktree } from '../../../../../../shared/worktree/types'
import { useRepoById } from '@/store/repos/use-repository-catalog'
import {
  worktreeHostMatchOptions,
  worktreeMatchesHost
} from '@/store/slices/worktrees/listing/worktree-host-ownership'
import { useAppStoreEntry, useAppStoreKey, useAppStoreKeyWhen } from '@/store/use-app-store-keys'
import { useActiveWorktree } from '@/store/workspaces/selection/use-selected-worktree'
import {
  useDefaultWorkspaceProjectMembers,
  type DefaultWorkspaceProjectMember
} from '../../project-members/default-workspace-project-members'

const selectedExplorerMemberByWorkspace = new BoundedMap<string, string>({ maxEntries: 128 })
const EMPTY_REPOS: readonly Repo[] = []

export function useFileExplorerProjectMemberSelection() {
  const activeWorktree = useActiveWorktree()
  const activeRepo = useRepoById(activeWorktree?.repoId ?? null)
  const defaultWorkspaceProject = useDefaultWorkspaceProjectMembers(activeRepo, activeWorktree)
  const projectMembers =
    defaultWorkspaceProject && defaultWorkspaceProject.members.length > 1
      ? defaultWorkspaceProject.members
      : null
  const workspaceKey = `${activeWorktree?.hostId ?? ''}:${activeWorktree?.id ?? ''}`
  const [selectionState, setSelectionState] = useState<{ key: string; path: string | null }>(
    () => ({
      key: workspaceKey,
      path: selectedExplorerMemberByWorkspace.get(workspaceKey) ?? null
    })
  )
  const pickedPath =
    selectionState.key === workspaceKey
      ? selectionState.path
      : (selectedExplorerMemberByWorkspace.get(workspaceKey) ?? null)
  const selectedMember = projectMembers
    ? (projectMembers.find((member) => member.path === pickedPath) ??
      projectMembers.find((member) => member.isAnchor) ??
      projectMembers[0])
    : null
  const handleSelectMember = useCallback(
    (memberPath: string) => {
      selectedExplorerMemberByWorkspace.set(workspaceKey, memberPath)
      setSelectionState({ key: workspaceKey, path: memberPath })
    },
    [workspaceKey]
  )
  return {
    projectMembers,
    selectedMember,
    nonAnchorMember: selectedMember && !selectedMember.isAnchor ? selectedMember : null,
    handleSelectMember
  }
}

export function useFileExplorerEffectiveTarget(
  selectedMember: DefaultWorkspaceProjectMember | null | undefined
) {
  const storeActiveWorktreeId = useAppStoreKey('activeWorktreeId')
  const storeActiveWorktree = useActiveWorktree()
  const storeActiveRepo = useRepoById(storeActiveWorktree?.repoId ?? null)

  const linkedRepo = selectedMember?.linkedRepo ?? null
  const linkedRepoId = linkedRepo?.id ?? null
  const visibleRows = useAppStoreEntry('worktreesByRepo', linkedRepoId)
  const detectedRows = useAppStoreEntry(
    'detectedWorktreesByRepo',
    linkedRepoId,
    (listing) => listing?.worktrees
  )
  const repos = useAppStoreKeyWhen(Boolean(linkedRepo), 'repos', (value) => value, EMPTY_REPOS)

  const resolvedMemberWorktree = useMemo((): Worktree | null => {
    if (!linkedRepo) {
      return null
    }
    const hostId = storeActiveWorktree?.hostId ?? getRepoExecutionHostId(linkedRepo)
    const options = worktreeHostMatchOptions({ repos }, linkedRepo.id, hostId)
    const mainId = getRepoMainWorktreeId(linkedRepo)
    const targetPathKey = normalizeRuntimePathForComparison(linkedRepo.path)
    const matches = (row: Worktree): boolean =>
      row.repoId === linkedRepo.id &&
      worktreeMatchesHost(row, hostId, options) &&
      (row.id === mainId || normalizeRuntimePathForComparison(row.path) === targetPathKey)
    return visibleRows?.find(matches) ?? detectedRows?.find(matches) ?? null
  }, [detectedRows, linkedRepo, repos, storeActiveWorktree?.hostId, visibleRows])

  const isSyntheticMemberRoot = Boolean(selectedMember && !resolvedMemberWorktree)
  const activeWorktreeId = resolvedMemberWorktree
    ? resolvedMemberWorktree.id
    : storeActiveWorktreeId
  const explorerStateKey =
    isSyntheticMemberRoot && storeActiveWorktreeId && selectedMember
      ? `${storeActiveWorktreeId}::member:${selectedMember.path}`
      : activeWorktreeId

  return {
    activeWorktreeId,
    explorerStateKey,
    isSyntheticMemberRoot,
    activeWorktree: resolvedMemberWorktree ?? storeActiveWorktree,
    activeRepo: selectedMember ? linkedRepo : storeActiveRepo
  }
}
