import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { normalizeRuntimePathForComparison } from '../../../../shared/file-access/cross-platform-path'
import {
  isInPlaceSymlinkMember,
  type PlannedTaskFolderMember,
  type TaskFolderMemberCheckout,
  type TaskFolderMemberInput,
  type TaskFolderRecord
} from '../../../../shared/project/task-folder/task-folder-types'
import { REMOVAL_STAT_ARGS } from '../../../git/worktrees/removal/worktree-removal-preflight'
import { planTaskFolderLayout } from '../../../../shared/project/task-folder/task-folder-layout-plan'
import { copyWorktreeIncludedFiles } from './task-folder-include-copy'
import { removeSymlinkOrJunction } from './task-folder-symlink'
import {
  isTaskFolderGitDirty,
  rollbackTaskFolderItems,
  runTaskFolderGit,
  taskFolderBranchExists,
  type TaskFolderRollbackItem
} from './task-folder-git'
import { materializeInPlaceSymlinkGitMember } from './in-place-symlink-member'

export type CreateTaskFolderOptions = {
  id?: string
  projectId: string
  taskRootPath: string
  branchName: string
  members: readonly TaskFolderMemberInput[]
  /** Optional per-memberId list of `worktree.include` relative paths to copy into the new worktree. */
  worktreeIncludeByMember?: Readonly<Record<string, readonly string[]>>
  forceMultiRepoLayout?: boolean
}

async function materializeMember(
  member: PlannedTaskFolderMember,
  branchName: string,
  includePaths: readonly string[] | undefined
): Promise<{
  checkout: TaskFolderMemberCheckout
  rollback: TaskFolderRollbackItem
  extraRoot?: string
}> {
  await fs.mkdir(path.dirname(member.checkoutPath), { recursive: true })

  if (member.kind === 'folder') {
    try {
      const symlinkType = process.platform === 'win32' ? 'junction' : 'dir'
      await fs.symlink(member.sourcePath, member.checkoutPath, symlinkType)
      return {
        checkout: {
          memberId: member.memberId,
          displayName: member.displayName,
          kind: 'folder',
          sourcePath: member.sourcePath,
          checkoutPath: member.checkoutPath,
          relativePath: member.relativePath
        },
        rollback: {
          kind: 'folder',
          sourcePath: member.sourcePath,
          checkoutPath: member.checkoutPath
        },
        extraRoot: member.sourcePath
      }
    } catch {
      // Unprivileged environments where symlinks fail still expose the folder via extraRoots.
      return {
        checkout: {
          memberId: member.memberId,
          displayName: member.displayName,
          kind: 'folder',
          sourcePath: member.sourcePath,
          checkoutPath: member.sourcePath,
          relativePath: member.relativePath
        },
        rollback: {
          kind: 'folder',
          sourcePath: member.sourcePath,
          checkoutPath: ''
        },
        extraRoot: member.sourcePath
      }
    }
  }

  if (isInPlaceSymlinkMember(member)) {
    return materializeInPlaceSymlinkGitMember({
      memberId: member.memberId,
      displayName: member.displayName,
      sourcePath: member.sourcePath,
      checkoutPath: member.checkoutPath,
      relativePath: member.relativePath,
      repoId: member.repoId,
      requestedBaseBranch: member.baseRef,
      branchName,
      allowExistingBranch: true
    })
  }

  const existingBranch = await taskFolderBranchExists(member.sourcePath, branchName)
  const addArgs = existingBranch
    ? ['worktree', 'add', member.checkoutPath, branchName]
    : member.baseRef
      ? ['worktree', 'add', '-b', branchName, member.checkoutPath, member.baseRef]
      : ['worktree', 'add', '-b', branchName, member.checkoutPath]
  await runTaskFolderGit(member.sourcePath, addArgs)

  const rollback: TaskFolderRollbackItem = {
    kind: 'git',
    sourcePath: member.sourcePath,
    checkoutPath: member.checkoutPath,
    ...(!existingBranch ? { createdBranch: branchName } : {})
  }

  await copyWorktreeIncludedFiles(member.sourcePath, member.checkoutPath, includePaths)

  return {
    checkout: {
      memberId: member.memberId,
      displayName: member.displayName,
      kind: 'git',
      sourcePath: member.sourcePath,
      checkoutPath: member.checkoutPath,
      relativePath: member.relativePath,
      ...(member.repoId ? { repoId: member.repoId } : {}),
      branch: branchName
    },
    rollback
  }
}

async function rollbackCreatedItems(
  items: readonly TaskFolderRollbackItem[],
  taskRootPath: string
): Promise<void> {
  await rollbackTaskFolderItems(items, taskRootPath)
  try {
    await fs.rm(taskRootPath, { recursive: true, force: true })
  } catch {
    // Best-effort root directory cleanup.
  }
}

/** Create a multi-repo TaskFolder workspace across selected members with atomic rollback on any failure. */
export async function createTaskFolderWorkspace(
  options: CreateTaskFolderOptions
): Promise<TaskFolderRecord> {
  const plan = planTaskFolderLayout({
    taskRootPath: options.taskRootPath,
    members: options.members,
    forceMultiRepoLayout: options.forceMultiRepoLayout
  })
  if (!plan) {
    throw new Error('TaskFolder creation requires at least two members (or forceMultiRepoLayout)')
  }

  await fs.mkdir(plan.taskRootPath, { recursive: true })
  const createdCheckouts: TaskFolderMemberCheckout[] = []
  const rollbackItems: TaskFolderRollbackItem[] = []
  const extraRoots = new Set<string>(plan.extraRoots)

  try {
    for (const member of plan.members) {
      const includePaths = options.worktreeIncludeByMember?.[member.memberId]
      const result = await materializeMember(member, options.branchName, includePaths)
      createdCheckouts.push(result.checkout)
      rollbackItems.push(result.rollback)
      if (result.extraRoot) {
        extraRoots.add(result.extraRoot)
      }
    }
  } catch (error) {
    await rollbackCreatedItems(rollbackItems, plan.taskRootPath)
    throw error
  }

  const now = Date.now()
  return {
    id: options.id?.trim() || `tf_${crypto.randomUUID()}`,
    projectId: options.projectId,
    taskRootPath: plan.taskRootPath,
    branchName: options.branchName,
    members: createdCheckouts,
    extraRoots: [...extraRoots],
    createdAt: now,
    updatedAt: now
  }
}

/** Dynamically attach an additional (e.g. lazy) member into an existing TaskFolder workspace. */
export async function attachTaskFolderMember(
  record: TaskFolderRecord,
  member: TaskFolderMemberInput,
  includePaths?: readonly string[]
): Promise<TaskFolderRecord> {
  if (record.members.some((entry) => entry.memberId === member.memberId)) {
    throw new Error(`Member already attached to TaskFolder: ${member.memberId}`)
  }
  const existingRelPaths = new Set(record.members.map((entry) => entry.relativePath.toLowerCase()))
  let relPath = (member.relativePath ?? member.displayName)
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
  if (!relPath) {
    relPath = member.memberId
  }
  const relSegments = relPath.split('/').filter(Boolean)
  if (
    relSegments.length === 0 ||
    relSegments.some(
      (seg) => seg === '.' || seg === '..' || seg === '.git' || /^[a-zA-Z]:/.test(seg)
    )
  ) {
    throw new Error(`Invalid relativePath for TaskFolder member: ${relPath}`)
  }
  relPath = relSegments.join('/')
  if (existingRelPaths.has(relPath.toLowerCase())) {
    let suffix = 2
    while (existingRelPaths.has(`${relPath}-${suffix}`.toLowerCase())) {
      suffix++
    }
    relPath = `${relPath}-${suffix}`
  }

  const planned: PlannedTaskFolderMember = {
    memberId: member.memberId,
    displayName: member.displayName,
    kind: member.kind,
    ...(member.checkoutMode ? { checkoutMode: member.checkoutMode } : {}),
    sourcePath: member.sourcePath,
    checkoutPath: path.join(record.taskRootPath, ...relPath.split('/')),
    relativePath: relPath,
    ...(member.repoId ? { repoId: member.repoId } : {}),
    ...(member.baseRef ? { baseRef: member.baseRef } : {})
  }

  const result = await materializeMember(planned, record.branchName, includePaths)
  const extraRoots = result.extraRoot
    ? [...new Set([...record.extraRoots, result.extraRoot])]
    : record.extraRoots

  return {
    ...record,
    members: [...record.members, { ...result.checkout, attachedDynamically: true }],
    extraRoots,
    updatedAt: Date.now()
  }
}

/** Detach a member from a TaskFolder workspace, refusing dirty git checkouts unless `force: true`. */
export async function detachTaskFolderMember(
  record: TaskFolderRecord,
  memberId: string,
  options: { force?: boolean } = {}
): Promise<TaskFolderRecord> {
  const member = record.members.find((entry) => entry.memberId === memberId)
  if (!member) {
    throw new Error(`Member not found in TaskFolder: ${memberId}`)
  }
  if (member.kind === 'git' && !isInPlaceSymlinkMember(member)) {
    if (!options.force && (await isTaskFolderGitDirty(member.checkoutPath))) {
      throw new Error(`Refusing to detach dirty member "${member.displayName}" without force`)
    }
    const removeArgs = options.force
      ? ['worktree', 'remove', '--force', member.checkoutPath]
      : [...REMOVAL_STAT_ARGS, 'worktree', 'remove', member.checkoutPath]
    await runTaskFolderGit(member.sourcePath, removeArgs)
  } else if (
    normalizeRuntimePathForComparison(path.resolve(member.checkoutPath)) !==
    normalizeRuntimePathForComparison(path.resolve(member.sourcePath))
  ) {
    try {
      await removeSymlinkOrJunction(member.checkoutPath)
    } catch {
      // Already removed.
    }
  }

  const remainingMembers = record.members.filter((entry) => entry.memberId !== memberId)
  const remainingExtraRoots = record.extraRoots.filter((root) => root !== member.sourcePath)
  return {
    ...record,
    members: remainingMembers,
    extraRoots: remainingExtraRoots,
    updatedAt: Date.now()
  }
}

/** Remove an entire TaskFolder workspace and all its member checkouts. */
export async function removeTaskFolderWorkspace(
  record: TaskFolderRecord,
  options: { force?: boolean } = {}
): Promise<void> {
  if (!options.force) {
    for (const member of record.members) {
      if (
        member.kind === 'git' &&
        !isInPlaceSymlinkMember(member) &&
        (await isTaskFolderGitDirty(member.checkoutPath))
      ) {
        throw new Error(
          `Refusing to remove TaskFolder: member "${member.displayName}" has uncommitted changes`
        )
      }
    }
  }

  for (const member of record.members) {
    if (member.kind === 'git' && !isInPlaceSymlinkMember(member)) {
      const removeArgs = options.force
        ? ['worktree', 'remove', '--force', member.checkoutPath]
        : [...REMOVAL_STAT_ARGS, 'worktree', 'remove', member.checkoutPath]
      await runTaskFolderGit(member.sourcePath, removeArgs)
    } else if (
      normalizeRuntimePathForComparison(path.resolve(member.checkoutPath)) !==
      normalizeRuntimePathForComparison(path.resolve(member.sourcePath))
    ) {
      try {
        await removeSymlinkOrJunction(member.checkoutPath)
      } catch {
        // Already removed.
      }
    }
  }

  await fs.rm(record.taskRootPath, { recursive: true, force: true })
}
