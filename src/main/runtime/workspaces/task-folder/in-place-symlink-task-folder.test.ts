import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  assertCompanionMembersCleanForRemoval,
  cleanupCompanionMembersForWorktree
} from './project-worktree-companion-cleanup'
import { removeCompanionCheckout } from './companion-checkout-removal'
import { materializeInPlaceSymlinkGitMember } from './in-place-symlink-member'
import {
  assertInPlaceMembersAvailable,
  resolveProjectPrimaryMembersForWorktree
} from './project-worktree-companion-members'
import { materializePlainFolderTaskFolder } from './plain-folder-task-folder'
import { assertMemberIdentity, resolveMemberGitCwd } from './reviewed-member-action'

const tempDirs: string[] = []

async function createTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

function initGitRepo(repoPath: string): void {
  execFileSync('git', ['init', '-b', 'main'], { cwd: repoPath, stdio: 'ignore' })
  execFileSync('git', ['config', 'user.email', 'test@orca.local'], {
    cwd: repoPath,
    stdio: 'ignore'
  })
  execFileSync('git', ['config', 'user.name', 'Orca Test'], { cwd: repoPath, stdio: 'ignore' })
  execFileSync('git', ['commit', '--allow-empty', '-m', 'init'], { cwd: repoPath, stdio: 'ignore' })
}

function currentBranch(repoPath: string): string {
  return execFileSync('git', ['symbolic-ref', '--short', 'HEAD'], {
    cwd: repoPath,
    encoding: 'utf8'
  }).trim()
}

function branchExists(repoPath: string, branch: string): boolean {
  try {
    execFileSync('git', ['show-ref', '--verify', '--quiet', `refs/heads/${branch}`], {
      cwd: repoPath,
      stdio: 'ignore'
    })
    return true
  } catch {
    return false
  }
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined)
    }
  }
})

describe('in-place-symlink TaskFolder Git members', () => {
  it('checks out branch in sourcePath, mounts via symlink, verifies identity, and tears down without harming source repo', async () => {
    const parentRoot = await createTempDir('orca-inplace-parent-')
    const taskRoot = path.join(await createTempDir('orca-inplace-task-'), 'feat-inplace')
    const apiPath = path.join(parentRoot, 'api')
    await fs.mkdir(apiPath, { recursive: true })
    initGitRepo(apiPath)
    await fs.writeFile(path.join(apiPath, 'app.ts'), 'export const v = 1\n', 'utf8')
    execFileSync('git', ['add', 'app.ts'], { cwd: apiPath, stdio: 'ignore' })
    execFileSync('git', ['commit', '-m', 'add app'], { cwd: apiPath, stdio: 'ignore' })

    const materialized = await materializePlainFolderTaskFolder({
      plan: {
        projectId: 'proj-inplace',
        anchor: {
          memberId: 'member-anchor',
          displayName: 'parent',
          kind: 'folder',
          sourcePath: parentRoot,
          segment: 'parent'
        },
        companions: [
          {
            memberId: 'member-api',
            displayName: 'api',
            kind: 'git',
            checkoutMode: 'in-place-symlink',
            sourcePath: apiPath,
            segment: 'api'
          }
        ]
      },
      taskRootPath: taskRoot,
      branchName: 'feat/in-place'
    })

    const apiMember = materialized.members.find((entry) => entry.memberId === 'member-api')
    expect(apiMember).toBeDefined()
    expect(apiMember?.checkoutMode).toBe('in-place-symlink')
    expect(currentBranch(apiPath)).toBe('feat/in-place')

    const linkStat = await fs.lstat(apiMember!.checkoutPath)
    expect(linkStat.isSymbolicLink()).toBe(true)
    expect(await fs.realpath(apiMember!.checkoutPath)).toBe(await fs.realpath(apiPath))

    // No extra git worktree should have been created; only the primary checkout exists.
    const worktreeList = execFileSync('git', ['worktree', 'list', '--porcelain'], {
      cwd: apiPath,
      encoding: 'utf8'
    })
    expect(worktreeList.match(/^worktree /gm)).toHaveLength(1)

    // Source Control identity verification passes for the symlinked checkout and resolves realpath cwd.
    await expect(assertMemberIdentity(apiMember!)).resolves.toBeUndefined()
    expect(await resolveMemberGitCwd(apiMember!)).toBe(await fs.realpath(apiPath))

    // Editing through the symlink modifies the source repo and must NOT block workspace deletion.
    await fs.writeFile(path.join(apiMember!.checkoutPath, 'app.ts'), 'export const v = 2\n', 'utf8')
    await expect(
      assertCompanionMembersCleanForRemoval({
        members: materialized.members,
        anchorCheckoutPath: ''
      })
    ).resolves.toBeUndefined()

    // Teardown removes only the symlink and task root; source repo, edits, and branch stay intact.
    await cleanupCompanionMembersForWorktree({
      taskFolderRoot: taskRoot,
      members: materialized.members,
      anchorCheckoutPath: '',
      deleteBranch: true
    })

    await expect(fs.lstat(taskRoot)).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await fs.readFile(path.join(apiPath, 'app.ts'), 'utf8')).toBe('export const v = 2\n')
    expect(currentBranch(apiPath)).toBe('feat/in-place')
    expect(branchExists(apiPath, 'feat/in-place')).toBe(true)
  })

  it('refuses dirty tracked repos and rolls back earlier in-place members when a later member fails', async () => {
    const parentRoot = await createTempDir('orca-inplace-rollback-parent-')
    const taskRoot = path.join(await createTempDir('orca-inplace-rollback-task-'), 'feat-rollback')
    const apiPath = path.join(parentRoot, 'api')
    const webPath = path.join(parentRoot, 'web')
    await fs.mkdir(apiPath, { recursive: true })
    await fs.mkdir(webPath, { recursive: true })
    initGitRepo(apiPath)
    initGitRepo(webPath)

    // Make webPath dirty so the second member fails after apiPath has already checked out in place.
    await fs.writeFile(path.join(webPath, 'index.ts'), 'export const w = 1\n', 'utf8')
    execFileSync('git', ['add', 'index.ts'], { cwd: webPath, stdio: 'ignore' })
    execFileSync('git', ['commit', '-m', 'add index'], { cwd: webPath, stdio: 'ignore' })
    await fs.writeFile(path.join(webPath, 'index.ts'), 'export const w = 2\n', 'utf8')

    await expect(
      materializePlainFolderTaskFolder({
        plan: {
          projectId: 'proj-inplace',
          anchor: {
            memberId: 'member-anchor',
            displayName: 'parent',
            kind: 'folder',
            sourcePath: parentRoot,
            segment: 'parent'
          },
          companions: [
            {
              memberId: 'member-api',
              displayName: 'api',
              kind: 'git',
              checkoutMode: 'in-place-symlink',
              sourcePath: apiPath,
              segment: 'api'
            },
            {
              memberId: 'member-web',
              displayName: 'web',
              kind: 'git',
              checkoutMode: 'in-place-symlink',
              sourcePath: webPath,
              segment: 'web'
            }
          ]
        },
        taskRootPath: taskRoot,
        branchName: 'feat/rollback'
      })
    ).rejects.toThrow(/uncommitted changes/i)

    // apiPath must be restored to main with the failed branch removed, and taskRoot cleaned up.
    expect(currentBranch(apiPath)).toBe('main')
    expect(branchExists(apiPath, 'feat/rollback')).toBe(false)
    await expect(fs.lstat(taskRoot)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('refuses creating a second live workspace targeting the same in-place repository', async () => {
    const repoPath = await createTempDir('orca-inplace-conflict-repo-')
    const existingTaskRoot = await createTempDir('orca-inplace-existing-task-')

    class ClassBasedStore {
      private readonly runtime = {
        meta: {
          'folder-1::/root::workspace:ws-1': {
            displayName: 'Existing Task',
            taskFolderRoot: existingTaskRoot,
            taskFolderMembers: [
              {
                memberId: 'member-api',
                displayName: 'api',
                kind: 'git' as const,
                checkoutMode: 'in-place-symlink' as const,
                sourcePath: repoPath,
                checkoutPath: path.join(existingTaskRoot, 'api'),
                relativePath: 'api'
              }
            ]
          }
        }
      }
      getAllWorktreeMeta() {
        return this.runtime.meta
      }
      getAllWorktreeMetaForHost() {
        return this.runtime.meta
      }
    }
    const store = new ClassBasedStore()

    await expect(
      assertInPlaceMembersAvailable(store, {
        projectId: 'proj-1',
        anchor: {
          memberId: 'anchor',
          displayName: 'parent',
          kind: 'folder',
          sourcePath: path.dirname(repoPath),
          segment: 'parent'
        },
        companions: [
          {
            memberId: 'member-api',
            displayName: 'api',
            kind: 'git',
            checkoutMode: 'in-place-symlink',
            sourcePath: repoPath,
            segment: 'api'
          }
        ]
      })
    ).rejects.toThrow(/already checked out in place by workspace "Existing Task"/)
  })

  it('applies per-workspace memberCheckoutModes overrides while keeping Git-rooted anchor in worktree mode', () => {
    const anchorRepo = {
      id: 'repo-anchor',
      path: '/repos/anchor',
      displayName: 'anchor',
      badgeColor: '#000',
      addedAt: 0
    }
    const companionRepo = {
      id: 'repo-web',
      path: '/repos/web',
      displayName: 'web',
      badgeColor: '#000',
      addedAt: 0
    }
    const store = {
      getProjects: () => [
        {
          id: 'proj-1',
          displayName: 'platform',
          badgeColor: '#000',
          sourceRepoIds: ['repo-anchor', 'repo-web'],
          createdAt: 0,
          updatedAt: 0,
          members: [
            {
              id: 'm-anchor',
              displayName: 'anchor',
              kind: 'git' as const,
              repoId: 'repo-anchor'
            },
            {
              id: 'm-web',
              displayName: 'web',
              kind: 'git' as const,
              repoId: 'repo-web',
              checkoutMode: 'worktree' as const
            }
          ]
        }
      ],
      getProjectHostSetups: () => [
        {
          id: 'setup-1',
          projectId: 'proj-1',
          hostId: 'local' as const,
          repoId: 'repo-anchor',
          path: anchorRepo.path,
          kind: 'git' as const,
          displayName: 'anchor',
          setupState: 'ready' as const,
          setupMethod: 'imported-existing-folder' as const,
          createdAt: 0,
          updatedAt: 0
        }
      ],
      getRepos: () => [anchorRepo, companionRepo],
      getRepo: (id: string) => [anchorRepo, companionRepo].find((entry) => entry.id === id)
    }

    const plan = resolveProjectPrimaryMembersForWorktree(store, anchorRepo, {
      memberCheckoutModes: {
        'm-anchor': 'in-place-symlink',
        'm-web': 'in-place-symlink'
      }
    })
    expect(plan?.anchor.checkoutMode).toBeUndefined()
    expect(plan?.companions[0]?.checkoutMode).toBe('in-place-symlink')
  })

  it('rolls back the in-place branch checkout instead of falling back when symlink creation fails', async () => {
    const apiPath = await createTempDir('orca-inplace-symlink-fail-repo-')
    const taskRoot = await createTempDir('orca-inplace-symlink-fail-task-')
    initGitRepo(apiPath)
    const occupiedCheckoutPath = path.join(taskRoot, 'api')
    await fs.writeFile(occupiedCheckoutPath, 'blocker', 'utf8')

    await expect(
      materializeInPlaceSymlinkGitMember({
        memberId: 'member-api',
        displayName: 'api',
        sourcePath: apiPath,
        checkoutPath: occupiedCheckoutPath,
        relativePath: 'api',
        branchName: 'feat/symlink-fail'
      })
    ).rejects.toThrow(/Failed to link in-place repository/)

    expect(currentBranch(apiPath)).toBe('main')
    expect(branchExists(apiPath, 'feat/symlink-fail')).toBe(false)
  })

  it('checks out an existing branch when allowed and preserves it on direct removeCompanionCheckout', async () => {
    const parentRoot = await createTempDir('orca-inplace-existing-parent-')
    const taskRoot = path.join(await createTempDir('orca-inplace-existing-task-'), 'existing')
    const apiPath = path.join(parentRoot, 'api')
    await fs.mkdir(apiPath, { recursive: true })
    initGitRepo(apiPath)
    execFileSync('git', ['branch', 'feat/existing'], { cwd: apiPath, stdio: 'ignore' })
    await fs.writeFile(path.join(apiPath, 'keep.txt'), 'keep\n', 'utf8')
    execFileSync('git', ['add', 'keep.txt'], { cwd: apiPath, stdio: 'ignore' })
    execFileSync('git', ['commit', '-m', 'keep'], { cwd: apiPath, stdio: 'ignore' })

    const materialized = await materializePlainFolderTaskFolder({
      plan: {
        projectId: 'proj-existing',
        anchor: {
          memberId: 'member-anchor',
          displayName: 'parent',
          kind: 'folder',
          sourcePath: parentRoot,
          segment: 'parent'
        },
        companions: [
          {
            memberId: 'member-api',
            displayName: 'api',
            kind: 'git',
            checkoutMode: 'in-place-symlink',
            sourcePath: apiPath,
            segment: 'api'
          }
        ]
      },
      taskRootPath: taskRoot,
      branchName: 'feat/existing',
      checkoutExistingBranch: true
    })

    const apiMember = materialized.members.find((entry) => entry.memberId === 'member-api')
    expect(apiMember).toBeDefined()
    expect(apiMember?.branchCreatedByOrca).toBeUndefined()
    expect(currentBranch(apiPath)).toBe('feat/existing')

    // Calling removeCompanionCheckout directly must only unlink the symlink, never remove sourcePath.
    await removeCompanionCheckout(apiMember!, 'feat/existing', { force: true })
    await expect(fs.lstat(apiMember!.checkoutPath)).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await fs.lstat(apiPath)).toBeTruthy()
    expect(branchExists(apiPath, 'feat/existing')).toBe(true)
  })
})
