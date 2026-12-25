import fs from 'node:fs/promises'
import path from 'node:path'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { normalizeRuntimePathForComparison } from '../../../../shared/file-access/cross-platform-path'
import { errorMessage } from '../../../../shared/errors/error-message'
import {
  isInPlaceSymlinkMember,
  type TaskFolderMemberCheckout,
  type TaskFolderRecord
} from '../../../../shared/project/task-folder/task-folder-types'
import { readAllWorktreeMetaForHost } from '../../../persistence/host-qualified-worktree-meta'
import { assertTaskFolderGitMembersShareRootFilesystem } from './task-folder-wsl-member-placement'
import type {
  ProjectMultiMemberWorktreePlan,
  ResolvedWorktreeMember
} from './project-worktree-companion-members'
import {
  assertSafeGitArg,
  captureGitCheckoutIdentity,
  persistMemberBranchTracking,
  resolveMemberStartPoint,
  rollbackTaskFolderItems,
  runTaskFolderGit,
  taskFolderBranchExists,
  type InPlacePreviousRef,
  type TaskFolderMemberBaseOptions,
  type TaskFolderRollbackItem
} from './task-folder-git'

export type InPlaceConflictMetaEntry = {
  hostId?: ExecutionHostId
  displayName?: string
  taskFolderRoot?: string
  taskFolderMembers?: TaskFolderMemberCheckout[]
}

export type InPlaceConflictStore = {
  getAllWorktreeMeta?: () => Record<string, InPlaceConflictMetaEntry>
  getAllWorktreeMetaForHost?: (
    executionHostId: ExecutionHostId,
    repoId?: string
  ) => Record<string, InPlaceConflictMetaEntry>
}

export async function isTaskFolderGitTrackedDirty(repoPath: string): Promise<boolean> {
  const status = await runTaskFolderGit(repoPath, [
    'status',
    '--porcelain',
    '--untracked-files=no',
    '--no-renames'
  ])
  return status.length > 0
}

async function readCurrentInPlaceRef(repoPath: string): Promise<InPlacePreviousRef | null> {
  const branch = await runTaskFolderGit(repoPath, [
    'symbolic-ref',
    '--quiet',
    '--short',
    'HEAD'
  ]).catch(() => '')
  if (branch) {
    return { kind: 'branch', ref: branch }
  }
  const headOid = await runTaskFolderGit(repoPath, ['rev-parse', '--verify', 'HEAD']).catch(
    () => ''
  )
  return headOid ? { kind: 'detached', ref: headOid } : null
}

/** Checks out a new or existing branch directly inside `args.repoPath` for an in-place-symlink TaskFolder member. */
export async function checkoutInPlaceTaskFolderGitMember(
  args: TaskFolderMemberBaseOptions & {
    branchName: string
    allowExistingBranch?: boolean
  }
): Promise<{
  baseRef: string | undefined
  previousRef: InPlacePreviousRef | null
  createdBranch: boolean
}> {
  const branch = assertSafeGitArg(args.branchName, 'branch')
  const exists = await taskFolderBranchExists(args.repoPath, branch)
  if (exists && !args.allowExistingBranch) {
    throw new Error(
      `Branch "${branch}" already exists in "${args.memberDisplayName}". Choose a different branch name.`
    )
  }
  if (await isTaskFolderGitTrackedDirty(args.repoPath)) {
    throw new Error(
      `Repository "${args.memberDisplayName}" has uncommitted changes at ${args.repoPath}. Commit or stash them before creating an in-place workspace.`
    )
  }
  const previousRef = await readCurrentInPlaceRef(args.repoPath)
  if (exists) {
    if (previousRef?.kind !== 'branch' || previousRef.ref !== branch) {
      await runTaskFolderGit(args.repoPath, ['checkout', branch])
    }
    return { baseRef: undefined, previousRef, createdBranch: false }
  }
  const { base, upstream, startPoint } = await resolveMemberStartPoint(args)
  await runTaskFolderGit(args.repoPath, [
    'checkout',
    '--no-track',
    '-b',
    branch,
    ...(startPoint ? [startPoint] : [])
  ])
  await persistMemberBranchTracking(args.repoPath, args.repoPath, branch, base, upstream)
  return { baseRef: base, previousRef, createdBranch: true }
}

/** Rejects creating a workspace when an existing live workspace already holds an in-place-symlink checkout for the same repository. */
export async function assertInPlaceMembersAvailable(
  store: InPlaceConflictStore,
  plan: ProjectMultiMemberWorktreePlan | null
): Promise<void> {
  if (!plan || !store.getAllWorktreeMeta) {
    return
  }
  const inPlaceCompanions = plan.companions.filter((member) => isInPlaceSymlinkMember(member))
  if (inPlaceCompanions.length === 0) {
    return
  }
  const requestedByPath = new Map<string, ResolvedWorktreeMember>()
  for (const companion of inPlaceCompanions) {
    const key = normalizeRuntimePathForComparison(companion.sourcePath)
    if (requestedByPath.has(key)) {
      throw new Error(
        `Repository "${companion.displayName}" is configured multiple times for in-place checkout in the same workspace.`
      )
    }
    requestedByPath.set(key, companion)
  }

  const allMeta = readAllWorktreeMetaForHost(
    {
      getAllWorktreeMeta: () => store.getAllWorktreeMeta!(),
      ...(store.getAllWorktreeMetaForHost
        ? {
            getAllWorktreeMetaForHost: (hostId, repoId) =>
              store.getAllWorktreeMetaForHost!(hostId, repoId)
          }
        : {})
    },
    LOCAL_EXECUTION_HOST_ID
  )
  for (const [worktreeId, meta] of Object.entries(allMeta)) {
    if (!meta.taskFolderMembers?.length) {
      continue
    }
    for (const existing of meta.taskFolderMembers) {
      if (!isInPlaceSymlinkMember(existing)) {
        continue
      }
      const key = normalizeRuntimePathForComparison(existing.sourcePath)
      const conflicting = requestedByPath.get(key)
      if (!conflicting) {
        continue
      }
      const livePath = meta.taskFolderRoot || existing.checkoutPath
      const stillExists = (await fs.lstat(livePath).catch(() => null)) !== null
      if (!stillExists) {
        continue
      }
      const ownerLabel =
        meta.displayName || (meta.taskFolderRoot ? path.basename(meta.taskFolderRoot) : worktreeId)
      throw new Error(
        `Repository "${conflicting.displayName}" is already checked out in place by workspace "${ownerLabel}". Remove that workspace or switch this member to Worktree mode first.`
      )
    }
  }
}

export async function assertTaskFolderMembersReadyForCreate(
  store: InPlaceConflictStore,
  plan: ProjectMultiMemberWorktreePlan | null,
  getWorkspaceRoot: () => string,
  wslDistro?: string
): Promise<void> {
  assertTaskFolderGitMembersShareRootFilesystem(plan, getWorkspaceRoot, wslDistro)
  await assertInPlaceMembersAvailable(store, plan)
}

export async function materializeFolderMember(
  member: Pick<ResolvedWorktreeMember, 'memberId' | 'displayName' | 'sourcePath'>,
  checkoutPath: string,
  relativePath: string
): Promise<{
  checkout: TaskFolderMemberCheckout
  rollback: TaskFolderRollbackItem | null
  extraRoot: string
}> {
  const linked = await fs
    .symlink(member.sourcePath, checkoutPath, process.platform === 'win32' ? 'junction' : 'dir')
    .then(() => true)
    .catch(() => false)
  return {
    checkout: {
      memberId: member.memberId,
      displayName: member.displayName,
      kind: 'folder',
      sourcePath: member.sourcePath,
      checkoutPath: linked ? checkoutPath : member.sourcePath,
      relativePath
    },
    rollback: linked ? { kind: 'folder', sourcePath: member.sourcePath, checkoutPath } : null,
    extraRoot: member.sourcePath
  }
}

export async function writeTaskFolderManifest(
  args: Omit<TaskFolderRecord, 'createdAt' | 'updatedAt'>,
  options: { exclusive?: boolean } = {}
): Promise<void> {
  const now = Date.now()
  const record: TaskFolderRecord = { ...args, createdAt: now, updatedAt: now }
  const content = `${JSON.stringify(record, null, 2)}\n`
  await fs.writeFile(
    path.join(args.taskRootPath, '.orca-task-folder.json'),
    content,
    options.exclusive ? { encoding: 'utf8', flag: 'wx' } : 'utf8'
  )
}

export type MaterializeInPlaceSymlinkGitMemberArgs = {
  memberId: string
  displayName: string
  sourcePath: string
  checkoutPath: string
  relativePath: string
  repoId?: string
  branchName: string
  memberOverrideBase?: string
  requestedBaseBranch?: string
  memberDefaultBase?: string
  memberDefaultRemote?: string
  refreshRemoteBase?: boolean
  allowExistingBranch?: boolean
  onWarning?: (warning: string) => void
}

/** Atomically checks out the branch in `sourcePath`, links it into `checkoutPath`, and captures Git identity. */
export async function materializeInPlaceSymlinkGitMember(
  args: MaterializeInPlaceSymlinkGitMemberArgs
): Promise<{
  checkout: TaskFolderMemberCheckout
  rollback: TaskFolderRollbackItem
  extraRoot: string
}> {
  const { baseRef, previousRef, createdBranch } = await checkoutInPlaceTaskFolderGitMember({
    repoPath: args.sourcePath,
    memberDisplayName: args.displayName,
    memberOverrideBase: args.memberOverrideBase,
    requestedBaseBranch: args.requestedBaseBranch,
    memberDefaultBase: args.memberDefaultBase,
    memberDefaultRemote: args.memberDefaultRemote,
    refreshRemoteBase: args.refreshRemoteBase,
    allowExistingBranch: args.allowExistingBranch,
    onWarning: args.onWarning,
    branchName: args.branchName
  })

  const rollbackBase: TaskFolderRollbackItem = {
    kind: 'git',
    checkoutMode: 'in-place-symlink',
    sourcePath: args.sourcePath,
    checkoutPath: args.sourcePath,
    ...(createdBranch ? { createdBranch: args.branchName } : {}),
    previousRef
  }

  try {
    const symlinkType = process.platform === 'win32' ? 'junction' : 'dir'
    await fs.symlink(args.sourcePath, args.checkoutPath, symlinkType)
  } catch (error) {
    await rollbackTaskFolderItems([rollbackBase])
    throw new Error(
      `Failed to link in-place repository "${args.displayName}" into ${args.checkoutPath}: ${errorMessage(error)}`,
      { cause: error }
    )
  }

  const rollback: TaskFolderRollbackItem = {
    ...rollbackBase,
    checkoutPath: args.checkoutPath
  }
  const { gitdirPath, gitMarkerInode } = await captureGitCheckoutIdentity(args.sourcePath)

  return {
    checkout: {
      memberId: args.memberId,
      displayName: args.displayName,
      kind: 'git',
      checkoutMode: 'in-place-symlink',
      sourcePath: args.sourcePath,
      checkoutPath: args.checkoutPath,
      relativePath: args.relativePath,
      ...(args.repoId ? { repoId: args.repoId } : {}),
      branch: args.branchName,
      ...(baseRef ? { baseRef } : {}),
      ...(gitdirPath ? { gitdirPath } : {}),
      ...(gitMarkerInode ? { gitMarkerInode, gitMarkerIdentityOrigin: 'creation' as const } : {}),
      ...(createdBranch ? { branchCreatedByOrca: true } : {})
    },
    rollback,
    extraRoot: args.sourcePath
  }
}
