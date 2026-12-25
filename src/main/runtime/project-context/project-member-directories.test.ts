import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../shared/execution-host/execution-host'
import type { Project } from '../../../shared/project/project-types'
import { resolveHostProjectMembers } from '../../../shared/project/default-workspace-project-members'
import type { AcpLaunchSpec } from '../../acp/launch/acp-launch-contract'
import { acpInstructionsWithVisuals } from '../../acp/launch/acp-visuals-instructions'
import {
  formatProjectMemberDirsInstruction,
  resolveProjectAdditionalMemberDirectories,
  type ProjectMemberDirectoryStore
} from './project-member-directories'

const tempDirs: string[] = []

async function createTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined)
    }
  }
})

describe('project-member-directories', () => {
  it('resolves external local project members while excluding nested, anchor, missing, and remote-host dirs', async () => {
    const anchorDir = await createTempDir('orca-proj-anchor-')
    const nestedDir = path.join(anchorDir, 'nested-child')
    const externalRepoDir = await createTempDir('orca-proj-web-')
    const externalFolderDir = await createTempDir('orca-proj-docs-')
    await fs.mkdir(nestedDir, { recursive: true })

    const project: Project = {
      id: 'proj-1',
      displayName: 'Platform',
      badgeColor: '#000',
      sourceRepoIds: ['repo-anchor', 'repo-web'],
      createdAt: 0,
      updatedAt: 0,
      members: [
        { id: 'm-anchor', displayName: 'api', kind: 'git' as const, repoId: 'repo-anchor' },
        {
          id: 'm-nested',
          displayName: 'nested',
          kind: 'folder' as const,
          sourcePath: nestedDir,
          sourceHostId: LOCAL_EXECUTION_HOST_ID
        },
        {
          id: 'm-web',
          displayName: 'web',
          kind: 'git' as const,
          repoId: 'repo-web',
          defaultBaseBranch: 'main'
        },
        {
          id: 'm-docs',
          displayName: 'docs',
          kind: 'folder' as const,
          sourcePath: externalFolderDir,
          sourceHostId: LOCAL_EXECUTION_HOST_ID
        },
        {
          id: 'm-remote',
          displayName: 'remote-docs',
          kind: 'folder' as const,
          sourcePath: externalFolderDir,
          sourceHostId: 'ssh:prod' as ExecutionHostId
        },
        {
          id: 'm-missing',
          displayName: 'gone',
          kind: 'folder' as const,
          sourcePath: path.join(externalFolderDir, 'does-not-exist'),
          sourceHostId: LOCAL_EXECUTION_HOST_ID
        }
      ]
    }
    const repos = [
      { id: 'repo-anchor', path: anchorDir, displayName: 'api', badgeColor: '#000', addedAt: 0 },
      { id: 'repo-web', path: externalRepoDir, displayName: 'web', badgeColor: '#000', addedAt: 0 }
    ]

    // Shared pure resolver must never leak ssh:prod members onto the local host.
    const hostMembers = resolveHostProjectMembers({
      project,
      hostId: LOCAL_EXECUTION_HOST_ID,
      anchorRepo: repos[0],
      repos,
      includeAnchor: true
    })
    expect(hostMembers.some((member) => member.memberId === 'm-remote')).toBe(false)

    const store: ProjectMemberDirectoryStore = {
      getProjects: () => [project],
      getProjectHostSetups: () => [
        {
          id: 'setup-1',
          projectId: 'proj-1',
          hostId: LOCAL_EXECUTION_HOST_ID,
          repoId: 'repo-anchor',
          path: anchorDir,
          kind: 'git',
          displayName: 'api',
          setupState: 'ready',
          setupMethod: 'imported-existing-folder',
          createdAt: 0,
          updatedAt: 0
        }
      ],
      getRepos: () => repos,
      getRepo: (id) => repos.find((repo) => repo.id === id),
      getWorktreeMeta: () => undefined
    }

    const dirs = await resolveProjectAdditionalMemberDirectories({
      store,
      record: {
        location: {
          executionHostId: LOCAL_EXECUTION_HOST_ID,
          wslDistro: null,
          workspaceKind: 'git-worktree',
          workspaceId: `repo-anchor::${anchorDir}`
        }
      },
      cwd: anchorDir
    })

    expect(dirs).toEqual([
      {
        memberId: 'm-web',
        displayName: 'web',
        kind: 'git',
        path: path.resolve(externalRepoDir),
        defaultBaseBranch: 'main'
      },
      {
        memberId: 'm-docs',
        displayName: 'docs',
        kind: 'folder',
        path: path.resolve(externalFolderDir)
      }
    ])

    const instruction = formatProjectMemberDirsInstruction(dirs)
    expect(instruction).toContain('## Additional Project Directories')
    expect(instruction).toContain(path.resolve(externalRepoDir))
    expect(instruction).toContain(path.resolve(externalFolderDir))
  })

  it('never leaks original project member paths into TaskFolder, bot, or secondary worktrees', async () => {
    const anchorDir = await createTempDir('orca-proj-tf-anchor-')
    const externalRepoDir = await createTempDir('orca-proj-tf-web-')
    const taskRoot = await createTempDir('orca-proj-tf-root-')
    const secondaryWorktreeDir = await createTempDir('orca-proj-secondary-wt-')

    const makeStore = (meta: Record<string, unknown>): ProjectMemberDirectoryStore => ({
      getProjects: () => [
        {
          id: 'proj-1',
          displayName: 'Platform',
          badgeColor: '#000',
          sourceRepoIds: ['repo-anchor', 'repo-web'],
          createdAt: 0,
          updatedAt: 0,
          members: [
            { id: 'm-anchor', displayName: 'api', kind: 'git', repoId: 'repo-anchor' },
            { id: 'm-web', displayName: 'web', kind: 'git', repoId: 'repo-web' }
          ]
        }
      ],
      getProjectHostSetups: () => [
        {
          id: 'setup-1',
          projectId: 'proj-1',
          hostId: LOCAL_EXECUTION_HOST_ID,
          repoId: 'repo-anchor',
          path: anchorDir,
          kind: 'git',
          displayName: 'api',
          setupState: 'ready',
          setupMethod: 'imported-existing-folder',
          createdAt: 0,
          updatedAt: 0
        }
      ],
      getRepo: (id) =>
        id === 'repo-anchor'
          ? {
              id: 'repo-anchor',
              path: anchorDir,
              displayName: 'api',
              badgeColor: '#000',
              addedAt: 0
            }
          : id === 'repo-web'
            ? {
                id: 'repo-web',
                path: externalRepoDir,
                displayName: 'web',
                badgeColor: '#000',
                addedAt: 0
              }
            : undefined,
      getWorktreeMeta: () => meta as ReturnType<ProjectMemberDirectoryStore['getWorktreeMeta']>
    })

    const location = {
      executionHostId: LOCAL_EXECUTION_HOST_ID as typeof LOCAL_EXECUTION_HOST_ID,
      wslDistro: null,
      workspaceKind: 'git-worktree' as const,
      workspaceId: `repo-anchor::${anchorDir}`
    }

    await expect(
      resolveProjectAdditionalMemberDirectories({
        store: makeStore({ taskFolderRoot: taskRoot }),
        record: { location },
        cwd: taskRoot
      })
    ).resolves.toEqual([])

    await expect(
      resolveProjectAdditionalMemberDirectories({
        store: makeStore({ botOwner: { botId: 'bot-1' } }),
        record: { location },
        cwd: anchorDir
      })
    ).resolves.toEqual([])

    await expect(
      resolveProjectAdditionalMemberDirectories({
        store: makeStore({}),
        record: { location: { ...location, workspaceId: `repo-anchor::${secondaryWorktreeDir}` } },
        cwd: secondaryWorktreeDir
      })
    ).resolves.toEqual([])
  })

  it('never writes optional member-dir instructions into workspace-instruction ACP agents and falls back safely on refusal', async () => {
    const dataDir = await createTempDir('orca-acp-inst-data-')
    const workspaceDir = await createTempDir('orca-acp-inst-ws-')
    let workspaceInstructionCalls = 0
    const workspaceSpec = {
      agent: 'gemini',
      instructionsInWorkspace: true,
      instructions: {
        launch: async () => {
          workspaceInstructionCalls += 1
          return { env: {} }
        }
      }
    } as unknown as AcpLaunchSpec

    const skipped = await acpInstructionsWithVisuals(
      workspaceSpec,
      { dataDirectory: dataDir },
      { sessionId: 's-1', text: null, env: {}, cwd: workspaceDir },
      null,
      '## Additional Project Directories\n- web'
    )
    expect(skipped.launch).toBeNull()
    expect(workspaceInstructionCalls).toBe(0)

    // Non-workspace ACP agent whose instruction delivery refuses (e.g. comma in Copilot path) must not fail startup.
    const refusingSpec = {
      agent: 'copilot',
      instructionsInWorkspace: false,
      instructions: {
        launch: async () => null
      }
    } as unknown as AcpLaunchSpec

    const fallback = await acpInstructionsWithVisuals(
      refusingSpec,
      { dataDirectory: dataDir },
      { sessionId: 's-2', text: null, env: {}, cwd: workspaceDir },
      null,
      '## Additional Project Directories\n- web'
    )
    expect(fallback.launch).toBeNull()
    expect(fallback.visuals).toBe(false)
  })
})
