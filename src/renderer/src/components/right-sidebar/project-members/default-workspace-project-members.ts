import { useMemo } from 'react'
import {
  getRepoExecutionHostId,
  getRepoSshConnectionId
} from '../../../../../shared/execution-host/execution-host'
import {
  findProjectForRepoHost,
  resolveHostProjectMembers,
  type HostProjectMemberCatalog,
  type ResolvedHostProjectMember
} from '../../../../../shared/project/default-workspace-project-members'
import type { Project, ProjectHostSetup } from '../../../../../shared/project/project-types'
import type { TaskFolderMemberCheckout } from '../../../../../shared/project/task-folder/task-folder-types'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../../shared/worktree/types'
import { useAppStoreKeyWhen } from '@/store/use-app-store-keys'

export type DefaultWorkspaceProjectMember = ResolvedHostProjectMember
export type DefaultWorkspaceProjectCatalog = HostProjectMemberCatalog

/** Resolves project members on the active workspace's host for a non-TaskFolder default workspace. */
export function resolveDefaultWorkspaceProjectMembers(
  catalog: DefaultWorkspaceProjectCatalog,
  activeRepo: Repo | null | undefined,
  activeWorktree: Worktree | null | undefined
): { project: Project; members: DefaultWorkspaceProjectMember[] } | null {
  if (
    !activeRepo ||
    !activeWorktree ||
    !activeWorktree.isMainWorktree ||
    activeWorktree.taskFolderRoot
  ) {
    return null
  }
  const hostId = activeWorktree.hostId ?? getRepoExecutionHostId(activeRepo)
  const match = findProjectForRepoHost(catalog, activeRepo.id, hostId)
  if (!match?.project.members?.length) {
    return null
  }
  const members = resolveHostProjectMembers({
    project: match.project,
    hostId,
    sshConnectionId: getRepoSshConnectionId(activeRepo),
    anchorRepo: activeRepo,
    repos: catalog.repos,
    includeAnchor: true
  })
  return { project: match.project, members }
}

export function hasMultiRepoGitMembersForWorkspace(
  activeWorktree: Worktree | null | undefined,
  defaultWorkspaceProject: { members: readonly DefaultWorkspaceProjectMember[] } | null
): boolean {
  return (
    (Boolean(activeWorktree?.taskFolderRoot) &&
      (activeWorktree?.taskFolderMembers?.some((member) => member.kind === 'git') ?? false)) ||
    (defaultWorkspaceProject?.members.some((member) => member.kind === 'git') ?? false)
  )
}

export function toDefaultWorkspaceGitMemberCheckouts(
  members: readonly DefaultWorkspaceProjectMember[]
): TaskFolderMemberCheckout[] {
  return members
    .filter((member) => member.kind === 'git')
    .map((member) => ({
      memberId: member.memberId,
      displayName: member.displayName,
      kind: 'git',
      checkoutMode: 'in-place-symlink',
      sourcePath: member.path,
      checkoutPath: member.path,
      relativePath: member.displayName,
      ...(member.repoId ? { repoId: member.repoId } : {})
    }))
}

const EMPTY_PROJECTS: readonly Project[] = []
const EMPTY_SETUPS: readonly ProjectHostSetup[] = []
const EMPTY_REPOS: readonly Repo[] = []

export function useDefaultWorkspaceProjectMembers(
  activeRepo: Repo | null | undefined,
  activeWorktree: Worktree | null | undefined
): { project: Project; members: DefaultWorkspaceProjectMember[] } | null {
  const eligible = Boolean(
    activeRepo && activeWorktree?.isMainWorktree && !activeWorktree.taskFolderRoot
  )
  const projects = useAppStoreKeyWhen(eligible, 'projects', (value) => value, EMPTY_PROJECTS)
  const projectHostSetups = useAppStoreKeyWhen(
    eligible,
    'projectHostSetups',
    (value) => value,
    EMPTY_SETUPS
  )
  const repos = useAppStoreKeyWhen(eligible, 'repos', (value) => value, EMPTY_REPOS)
  return useMemo(
    () =>
      eligible
        ? resolveDefaultWorkspaceProjectMembers(
            { projects, projectHostSetups, repos },
            activeRepo,
            activeWorktree
          )
        : null,
    [eligible, projects, projectHostSetups, repos, activeRepo, activeWorktree]
  )
}
