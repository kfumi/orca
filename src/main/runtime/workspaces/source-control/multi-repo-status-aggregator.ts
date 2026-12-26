import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { runProcess } from '@orca/process-host'
import { windowsLongPathGitArgs } from '../../../../shared/git/compatibility/windows-long-path-git-args'
import { gitOptionalLocksDisabledEnv } from '../../../git/command-runner/git-environment/git-process-env'
import { readBranchNamedDetached } from '../../../git/source-control/resolve-git-dir'
import type {
  DiscoveredGitRepoRoot,
  MultiRepoFileChange,
  MultiRepoRepositoryStatus,
  MultiRepoWorkspaceStatusSnapshot
} from '../../../../shared/project/source-control/multi-repo-source-control-types'
import {
  isInPlaceSymlinkMember,
  type TaskFolderMemberCheckout
} from '../../../../shared/project/task-folder/task-folder-types'
import { errorMessage } from '../../../../shared/errors/error-message'
import { assertWslUncPathRunning } from '../../../wsl/filesystem/wsl-unc-access-gate'
import { blockedWslDistroForPath } from '../../../wsl/filesystem/wsl-path-blocked-distro'
import { discoverNestedGitRoots, type NestedGitDiscoveryOptions } from './nested-git-root-discovery'
import { parsePorcelainV2Status } from './porcelain-v2-status-parser'

export type CollectMultiRepoStatusOptions = {
  workspaceRoot: string
  explicitMembers?: readonly TaskFolderMemberCheckout[]
  discoveryOptions?: NestedGitDiscoveryOptions
  /** Set false when explicitMembers alone should be inspected without filesystem scanning. */
  discoverNested?: boolean
  /** Members the caller found in a blocked WSL distro, by memberId: reported, never touched. */
  refusedMembers?: ReadonlyMap<string, Error>
}

type StatusCandidate = DiscoveredGitRepoRoot & { refusal?: Error; allowSymlinkRoot?: boolean }

const MAX_STATUS_CONCURRENCY = 4

async function statusToken(
  root: string,
  porcelain: string,
  changes: MultiRepoFileChange[]
): Promise<string> {
  const hash = createHash('sha256').update(root).update('\0').update(porcelain)
  // Porcelain captures HEAD and index blobs but omits content-only edits to already dirty files.
  const unstaged = changes.filter((change) => change.unstaged)
  for (let i = 0; i < unstaged.length; i += 16) {
    const signatures = await Promise.all(
      unstaged.slice(i, i + 16).map(async (change) => {
        try {
          const stat = await fs.lstat(path.join(root, change.path), { bigint: true })
          if (
            stat.isDirectory() &&
            (await fs
              .lstat(path.join(root, change.path, '.git'))
              .catch((error: NodeJS.ErrnoException) => {
                if (error.code === 'ENOENT') {
                  return null
                }
                throw error
              }))
          ) {
            // An already modified gitlink keeps the same porcelain and directory times across commits.
            const head = await runProcess({
              program: 'git',
              args: [...windowsLongPathGitArgs(root), 'rev-parse', '--verify', 'HEAD'],
              cwd: path.join(root, change.path),
              env: { ...process.env, GIT_CEILING_DIRECTORIES: root }
            })
            if (head.code !== 0 || head.stdoutTruncated) {
              throw new Error(`Could not verify the nested checkout at ${change.path}`)
            }
            return head.stdout.trim()
          }
          return [stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':')
        } catch (error) {
          if (
            error instanceof Error &&
            'code' in error &&
            (error.code === 'ENOENT' || error.code === 'ENOTDIR')
          ) {
            return 'missing'
          }
          throw error
        }
      })
    )
    hash.update(signatures.join('\0')).update('\0')
  }
  return hash.digest('hex')
}

function failedRepoStatus(root: DiscoveredGitRepoRoot, error: unknown): MultiRepoRepositoryStatus {
  return {
    rootPath: root.rootPath,
    relativePath: root.relativePath,
    displayName: root.displayName,
    ...(root.memberId ? { memberId: root.memberId } : {}),
    branch: null,
    upstream: null,
    ahead: 0,
    behind: 0,
    changes: [],
    error: errorMessage(error)
  }
}

async function queryRepoStatus(
  root: StatusCandidate,
  ceilingDir?: string
): Promise<MultiRepoRepositoryStatus> {
  try {
    // A status poll is no user act: a member in a stopped WSL distro reports it, untouched.
    await assertWslUncPathRunning(root.rootPath)
    if (root.memberId) {
      const [dir, marker] = await Promise.all([
        fs.lstat(root.rootPath),
        fs.lstat(path.join(root.rootPath, '.git'))
      ])
      const validDir = root.allowSymlinkRoot
        ? dir.isDirectory() ||
          (dir.isSymbolicLink() && (await fs.stat(root.rootPath)).isDirectory())
        : dir.isDirectory()
      if (!validDir || (!marker.isFile() && !marker.isDirectory())) {
        throw new Error('The member checkout is unavailable.')
      }
    }
    const gitCwd = root.allowSymlinkRoot ? await safeRealpath(root.rootPath) : root.rootPath
    const result = await runProcess({
      program: 'git',
      args: [
        ...windowsLongPathGitArgs(gitCwd),
        'status',
        '--porcelain=v2',
        '--branch',
        '-uall',
        '-z'
      ],
      cwd: gitCwd,
      // Read-only polls must not take index.lock while a commit's `git add` runs.
      env: gitOptionalLocksDisabledEnv(
        ceilingDir ? { ...process.env, GIT_CEILING_DIRECTORIES: ceilingDir } : process.env
      )
    })
    if (result.code !== 0) {
      return failedRepoStatus(
        root,
        result.stderr.trim() || `git status exited with code ${result.code}`
      )
    }
    if (result.stdoutTruncated) {
      throw new Error(
        'Git status was truncated. Reduce the change set and refresh before reviewing.'
      )
    }
    const parsed = parsePorcelainV2Status(result.stdout)
    parsed.branch ??= await readBranchNamedDetached(root.rootPath)
    return {
      rootPath: root.rootPath,
      relativePath: root.relativePath,
      displayName: root.displayName,
      ...(root.memberId ? { memberId: root.memberId } : {}),
      statusToken: await statusToken(gitCwd, result.stdout, parsed.changes),
      ...parsed
    }
  } catch (error) {
    return failedRepoStatus(root, error)
  }
}

async function safeRealpath(targetPath: string): Promise<string> {
  // Resolving a path in a stopped WSL distro over 9P would start it.
  if (await blockedWslDistroForPath(targetPath)) {
    return targetPath
  }
  try {
    return await fs.realpath(targetPath)
  } catch {
    return targetPath
  }
}

/** Collect grouped per-repo Git status across explicit TaskFolder members and/or discovered nested repos. */
export async function collectMultiRepoWorkspaceStatus(
  options: CollectMultiRepoStatusOptions
): Promise<MultiRepoWorkspaceStatusSnapshot> {
  const candidates: StatusCandidate[] = []
  const seenRealPaths = new Set<string>()

  for (const member of options.explicitMembers ?? []) {
    if (member.kind !== 'git') {
      continue
    }
    // The caller's verdict holds even if the distro starts mid-poll: a poll never asks twice.
    const refusal = options.refusedMembers?.get(member.memberId)
    const real = refusal ? member.checkoutPath : await safeRealpath(member.checkoutPath)
    if (seenRealPaths.has(real)) {
      continue
    }
    seenRealPaths.add(real)
    const inPlaceSymlink = isInPlaceSymlinkMember(member)
    candidates.push({
      rootPath: member.checkoutPath,
      relativePath: member.relativePath,
      displayName: member.displayName,
      isWorktreeOrSubmodule: !inPlaceSymlink,
      memberId: member.memberId,
      ...(inPlaceSymlink ? { allowSymlinkRoot: true } : {}),
      ...(refusal ? { refusal } : {})
    })
  }

  if (options.discoverNested !== false) {
    const discovered = await discoverNestedGitRoots(options.workspaceRoot, options.discoveryOptions)
    for (const root of discovered) {
      const real = await safeRealpath(root.rootPath)
      if (seenRealPaths.has(real)) {
        continue
      }
      seenRealPaths.add(real)
      candidates.push(root)
    }
  }

  const canonicalWorkspaceRoot = await safeRealpath(options.workspaceRoot)
  const discoveredCeilingDir = path.dirname(canonicalWorkspaceRoot)

  const repositories: MultiRepoRepositoryStatus[] = []
  for (let i = 0; i < candidates.length; i += MAX_STATUS_CONCURRENCY) {
    const batch = candidates.slice(i, i + MAX_STATUS_CONCURRENCY)
    const batchResults = await Promise.all(
      batch.map(async (candidate) => {
        if (candidate.refusal) {
          return failedRepoStatus(candidate, candidate.refusal)
        }
        const ceilingDir = candidate.memberId
          ? path.dirname(await safeRealpath(candidate.rootPath))
          : discoveredCeilingDir
        return queryRepoStatus(candidate, ceilingDir)
      })
    )
    repositories.push(...batchResults)
  }

  const totalChangedFiles = repositories.reduce((sum, repo) => sum + repo.changes.length, 0)
  return {
    workspaceRoot: options.workspaceRoot,
    repositories,
    totalChangedFiles,
    scannedAt: Date.now()
  }
}
