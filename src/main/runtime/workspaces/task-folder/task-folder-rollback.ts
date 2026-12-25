import fs from 'node:fs/promises'
import path from 'node:path'
import { normalizeRuntimePathForComparison } from '../../../../shared/file-access/cross-platform-path'
import type { ProjectMemberCheckoutMode } from '../../../../shared/project/project-config-types'
import { isInPlaceSymlinkMember } from '../../../../shared/project/task-folder/task-folder-types'
import { removeSymlinkOrJunction } from './task-folder-symlink'
import { runTaskFolderGit } from './task-folder-git'

export type InPlacePreviousRef = { kind: 'branch'; ref: string } | { kind: 'detached'; ref: string }

export type TaskFolderRollbackItem = {
  kind: 'git' | 'folder'
  checkoutMode?: ProjectMemberCheckoutMode
  sourcePath: string
  checkoutPath: string
  createdBranch?: string
  previousRef?: InPlacePreviousRef | null
}

export async function rollbackTaskFolderItems(
  items: readonly TaskFolderRollbackItem[],
  taskRootPath?: string
): Promise<void> {
  const normalizedRoot = taskRootPath ? path.resolve(taskRootPath) : null
  for (const item of items.toReversed()) {
    try {
      if (item.kind === 'folder') {
        await removeSymlinkOrJunction(item.checkoutPath)
      } else if (isInPlaceSymlinkMember(item)) {
        if (
          item.checkoutPath &&
          normalizeRuntimePathForComparison(path.resolve(item.checkoutPath)) !==
            normalizeRuntimePathForComparison(path.resolve(item.sourcePath))
        ) {
          await removeSymlinkOrJunction(item.checkoutPath).catch(() => undefined)
        }
        if (item.previousRef) {
          const checkoutArgs =
            item.previousRef.kind === 'branch'
              ? ['checkout', item.previousRef.ref]
              : ['checkout', '--detach', item.previousRef.ref]
          await runTaskFolderGit(item.sourcePath, checkoutArgs).catch(() => undefined)
          if (item.createdBranch && !item.createdBranch.startsWith('-')) {
            await runTaskFolderGit(item.sourcePath, [
              'branch',
              '-D',
              '--',
              item.createdBranch
            ]).catch(() => undefined)
          }
        }
      } else {
        await runTaskFolderGit(item.sourcePath, [
          'worktree',
          'remove',
          '--force',
          '--',
          item.checkoutPath
        ])
        if (item.createdBranch && !item.createdBranch.startsWith('-')) {
          await runTaskFolderGit(item.sourcePath, ['branch', '-D', '--', item.createdBranch]).catch(
            () => undefined
          )
        }
      }
      if (normalizedRoot) {
        let dir = path.dirname(path.resolve(item.checkoutPath))
        while (dir !== normalizedRoot && dir.startsWith(`${normalizedRoot}${path.sep}`)) {
          await fs.rmdir(dir).catch(() => undefined)
          dir = path.dirname(dir)
        }
      }
    } catch {
      // Best-effort rollback for partial failures.
    }
  }
}
