import {
  getRepoExecutionHostId,
  getRepoSshConnectionId,
  type ExecutionHostId
} from '../execution-host/execution-host'
import { normalizeRuntimePathForComparison } from '../file-access/cross-platform-path'
import type { Project, ProjectHostSetup } from './project-types'
import { isFolderRepo } from '../repository/repo-kind'
import type { Repo } from '../repository/repo-types'

export type ResolvedHostProjectMember = {
  memberId: string
  displayName: string
  kind: 'git' | 'folder'
  path: string
  repoId?: string
  linkedRepo?: Repo
  defaultBaseBranch?: string
  isAnchor: boolean
}

export type HostProjectMemberCatalog = {
  projects: readonly Project[]
  projectHostSetups: readonly ProjectHostSetup[]
  repos: readonly Repo[]
}

/**
 * Resolves a project's members bound strictly to `hostId` (and matching `sshConnectionId` when provided).
 * Never falls back across hosts so remote SSH/WSL member paths cannot leak into local workspaces.
 */
export function resolveHostProjectMembers(args: {
  project: Project
  hostId: ExecutionHostId
  sshConnectionId?: string | null
  anchorRepo?: Repo | null
  repos: readonly Repo[]
  includeAnchor?: boolean
}): ResolvedHostProjectMember[] {
  const { project, hostId, sshConnectionId, anchorRepo, repos, includeAnchor = false } = args
  if (!project.members?.length) {
    return []
  }
  const anchorPathKey = anchorRepo ? normalizeRuntimePathForComparison(anchorRepo.path) : null
  const seen = new Set<string>()
  const resolved: ResolvedHostProjectMember[] = []

  for (const member of project.members) {
    const linkedRepo = member.repoId
      ? repos.find(
          (repo) =>
            repo.id === member.repoId &&
            getRepoExecutionHostId(repo) === hostId &&
            (sshConnectionId === undefined || getRepoSshConnectionId(repo) === sshConnectionId)
        )
      : undefined
    if (member.repoId && !linkedRepo) {
      continue
    }
    const memberPath = linkedRepo
      ? linkedRepo.path
      : !member.sourceHostId || member.sourceHostId === hostId
        ? member.sourcePath
        : undefined
    if (!memberPath) {
      continue
    }
    const key = normalizeRuntimePathForComparison(memberPath)
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    const isAnchor = Boolean(
      anchorRepo && (member.repoId === anchorRepo.id || key === anchorPathKey)
    )
    resolved.push({
      memberId: member.id,
      displayName: member.displayName,
      kind: member.kind,
      path: memberPath,
      ...(linkedRepo
        ? { repoId: linkedRepo.id, linkedRepo }
        : member.repoId
          ? { repoId: member.repoId }
          : {}),
      ...(member.defaultBaseBranch ? { defaultBaseBranch: member.defaultBaseBranch } : {}),
      isAnchor
    })
  }

  if (includeAnchor && anchorRepo && anchorPathKey && !seen.has(anchorPathKey)) {
    resolved.unshift({
      memberId: anchorRepo.id,
      displayName: anchorRepo.displayName,
      kind: isFolderRepo(anchorRepo) ? 'folder' : 'git',
      path: anchorRepo.path,
      repoId: anchorRepo.id,
      linkedRepo: anchorRepo,
      isAnchor: true
    })
  } else if (anchorRepo) {
    resolved.sort((a, b) => Number(b.isAnchor) - Number(a.isAnchor))
  }

  return resolved
}

export function findProjectForRepoHost(
  catalog: Pick<HostProjectMemberCatalog, 'projects' | 'projectHostSetups'>,
  repoId: string,
  hostId: ExecutionHostId
): { project: Project; setup: ProjectHostSetup } | null {
  const setup = catalog.projectHostSetups.find(
    (entry) => entry.repoId === repoId && (!entry.hostId || entry.hostId === hostId)
  )
  if (!setup?.projectId) {
    return null
  }
  const project = catalog.projects.find((entry) => entry.id === setup.projectId)
  return project ? { project, setup } : null
}
