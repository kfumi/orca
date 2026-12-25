import fs from 'node:fs/promises'
import path from 'node:path'
import type { AgentSessionRecord } from '../../../shared/agent-session/lifecycle/agent-session-record'
import { LOCAL_EXECUTION_HOST_ID } from '../../../shared/execution-host/execution-host'
import {
  isPathInsideOrEqual,
  normalizeRuntimePathForComparison
} from '../../../shared/file-access/cross-platform-path'
import {
  findProjectForRepoHost,
  resolveHostProjectMembers
} from '../../../shared/project/default-workspace-project-members'
import type { ProjectMemberKind } from '../../../shared/project/project-config-types'
import type { Repo } from '../../../shared/repository/repo-types'
import { isFloatingWorkspaceId } from '../../../shared/workspace/identity/floating-workspace-worktree'
import { splitWorktreeIdForFilesystem } from '../../../shared/worktree/id'
import { blockedWslDistroForPath } from '../../wsl/filesystem/wsl-path-blocked-distro'
import type { RuntimeStore } from '../construction/runtime-store-contract'

export type ResolvedProjectMemberDirectory = {
  memberId: string
  displayName: string
  kind: ProjectMemberKind
  path: string
  defaultBaseBranch?: string
}

export type ProjectMemberDirectoryStore = Pick<
  RuntimeStore,
  'getProjects' | 'getProjectHostSetups' | 'getRepo' | 'getWorktreeMeta'
> &
  Partial<Pick<RuntimeStore, 'getRepos' | 'getRepoForHost' | 'peekWorktreeMetaForHost'>>

function collectMemberRepos(
  store: ProjectMemberDirectoryStore,
  repoIds: readonly string[],
  hostId: typeof LOCAL_EXECUTION_HOST_ID
): Repo[] {
  if (store.getRepos) {
    return store.getRepos()
  }
  const repos: Repo[] = []
  for (const repoId of repoIds) {
    const repo = store.getRepoForHost?.(repoId, hostId) ?? store.getRepo(repoId)
    if (repo) {
      repos.push(repo)
    }
  }
  return repos
}

/**
 * Resolves external project member directories for a non-TaskFolder default workspace chat.
 * TaskFolder workspaces already mount selected members under `taskFolderRoot`, so they return empty
 * here to avoid pointing agents at the original source repos instead of their isolated worktrees.
 */
export async function resolveProjectAdditionalMemberDirectories(args: {
  store: ProjectMemberDirectoryStore | undefined
  record: Pick<AgentSessionRecord, 'location'>
  cwd: string
}): Promise<ResolvedProjectMemberDirectory[]> {
  const { store, record, cwd } = args
  const { location } = record
  if (
    !store ||
    !cwd ||
    location.executionHostId !== LOCAL_EXECUTION_HOST_ID ||
    isFloatingWorkspaceId(location.workspaceId)
  ) {
    return []
  }

  const parsed = splitWorktreeIdForFilesystem(location.workspaceId)
  if (!parsed?.repoId) {
    return []
  }
  const hostId = location.executionHostId
  const meta = store.peekWorktreeMetaForHost
    ? store.peekWorktreeMetaForHost(location.workspaceId, hostId)
    : store.getWorktreeMeta(location.workspaceId)
  if (meta?.taskFolderRoot || (meta?.botOwner && !meta.botOwner.released)) {
    return []
  }

  const match = findProjectForRepoHost(
    { projects: store.getProjects(), projectHostSetups: store.getProjectHostSetups() },
    parsed.repoId,
    hostId
  )
  if (!match?.project.members?.length) {
    return []
  }
  if (
    match.setup.path &&
    normalizeRuntimePathForComparison(path.resolve(parsed.worktreePath)) !==
      normalizeRuntimePathForComparison(path.resolve(match.setup.path))
  ) {
    return []
  }

  const memberRepoIds = match.project.members
    .map((member) => member.repoId)
    .filter((id): id is string => Boolean(id))
  const candidates = resolveHostProjectMembers({
    project: match.project,
    hostId,
    repos: collectMemberRepos(store, memberRepoIds, hostId)
  })

  const resolvedCwd = path.resolve(cwd)
  const seen = new Set<string>([normalizeRuntimePathForComparison(resolvedCwd)])
  const results: ResolvedProjectMemberDirectory[] = []

  for (const candidate of candidates) {
    if (!path.isAbsolute(candidate.path)) {
      continue
    }
    const candidatePath = path.resolve(candidate.path)
    const key = normalizeRuntimePathForComparison(candidatePath)
    if (seen.has(key) || isPathInsideOrEqual(resolvedCwd, candidatePath)) {
      continue
    }
    // Never wake a stopped WSL distro during session launch resolution (E9).
    if (await blockedWslDistroForPath(candidatePath)) {
      continue
    }
    const stat = await fs.stat(candidatePath).catch(() => null)
    if (!stat?.isDirectory()) {
      continue
    }
    seen.add(key)
    results.push({
      memberId: candidate.memberId,
      displayName: candidate.displayName,
      kind: candidate.kind,
      path: candidatePath,
      ...(candidate.defaultBaseBranch ? { defaultBaseBranch: candidate.defaultBaseBranch } : {})
    })
  }

  return results
}

export function formatProjectMemberDirsInstruction(
  members: readonly ResolvedProjectMemberDirectory[]
): string | null {
  if (members.length === 0) {
    return null
  }
  const lines = members.map((member) => {
    const branchNote = member.defaultBaseBranch
      ? `, default base: \`${member.defaultBaseBranch}\``
      : ''
    return `- **${member.displayName}** (${member.kind}${branchNote}): \`${member.path}\``
  })
  return [
    '## Additional Project Directories',
    'This workspace belongs to a multi-directory Orca project. The following linked repositories and folders are also accessible in this session (use their full paths when reading, editing, or referencing files in them):',
    ...lines
  ].join('\n')
}

export function appendInstructionSection(
  base: string | null,
  extra: string | null | undefined
): string | null {
  if (!extra) {
    return base
  }
  return base ? `${base}\n\n${extra}` : extra
}
