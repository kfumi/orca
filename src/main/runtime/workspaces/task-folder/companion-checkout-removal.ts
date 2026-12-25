import fs from 'node:fs/promises'
import path from 'node:path'
import { normalizeRuntimePathForComparison } from '../../../../shared/file-access/cross-platform-path'
import { parseWslUncPath } from '../../../../shared/file-access/wsl-paths'
import {
  isInPlaceSymlinkMember,
  type TaskFolderMemberCheckout
} from '../../../../shared/project/task-folder/task-folder-types'
import { rethrowWslBridgeOfflineRefusal } from '../../../../shared/remote-runtime/wsl-hosts/wsl-distro-not-running-refusal'
import {
  preserveDetachedHeadBeforeWorktreeRemoval,
  readDetachedHeadBeforeRemoval
} from '../../../git/worktrees/removal/detached-worktree-head-preservation'
import { runTaskFolderGit } from './task-folder-git'
import { removeSymlinkOrJunction } from './task-folder-symlink'

/** Saves detached commits before removing, so a refused save keeps the checkout for a retry. */
export async function removeCompanionCheckout(
  member: TaskFolderMemberCheckout,
  checkedOutBranch: string | null,
  { force }: { force?: boolean }
): Promise<void> {
  const { sourcePath, checkoutPath } = member
  if (isInPlaceSymlinkMember(member)) {
    if (
      normalizeRuntimePathForComparison(path.resolve(checkoutPath)) !==
      normalizeRuntimePathForComparison(path.resolve(sourcePath))
    ) {
      const stat = await fs.lstat(checkoutPath).catch(() => null)
      if (stat?.isSymbolicLink()) {
        await removeSymlinkOrJunction(checkoutPath)
      }
    }
    return
  }
  if (!checkedOutBranch) {
    await saveDetachedCommits(sourcePath, checkoutPath, force)
  }
  const forceArgs = force ? ['--force'] : []
  await runTaskFolderGit(sourcePath, ['worktree', 'remove', ...forceArgs, '--', checkoutPath])
}

async function saveDetachedCommits(
  sourcePath: string,
  checkoutPath: string,
  force?: boolean
): Promise<void> {
  const head = await runTaskFolderGit(checkoutPath, [
    'rev-parse',
    '--verify',
    'HEAD^{commit}'
  ]).catch((error: unknown) => {
    rethrowWslBridgeOfflineRefusal(error)
    if (!force) {
      throw error
    }
    // An unreadable HEAD names no commit to save and must not block a forced delete.
    return ''
  })
  if (!head) {
    return
  }
  const wslDistro = parseWslUncPath(sourcePath)?.distro
  const gitOptions = wslDistro ? { wslDistro } : {}
  const detached = await readDetachedHeadBeforeRemoval(checkoutPath, head, gitOptions)
  await preserveDetachedHeadBeforeWorktreeRemoval(sourcePath, checkoutPath, detached, gitOptions)
}
