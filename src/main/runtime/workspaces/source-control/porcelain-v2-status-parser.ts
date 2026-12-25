import type { MultiRepoFileChange } from '../../../../shared/project/source-control/multi-repo-source-control-types'

export function parsePorcelainV2Status(stdout: string): {
  branch: string | null
  headOid?: string
  upstream: string | null
  ahead: number
  behind: number
  changes: MultiRepoFileChange[]
} {
  let branch: string | null = null
  let headOid: string | undefined
  let upstream: string | null = null
  let ahead = 0
  let behind = 0
  const changes: MultiRepoFileChange[] = []

  const tokens = stdout.split('\0')
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    if (!token) {
      continue
    }
    if (token.startsWith('# branch.oid ')) {
      const oid = token.slice('# branch.oid '.length)
      if (/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(oid)) {
        headOid = oid
      }
      continue
    }
    if (token.startsWith('# branch.head ')) {
      const value = token.slice('# branch.head '.length).trim()
      branch = value === '(detached)' ? null : value
      continue
    }
    if (token.startsWith('# branch.upstream ')) {
      upstream = token.slice('# branch.upstream '.length).trim() || null
      continue
    }
    if (token.startsWith('# branch.ab ')) {
      const match = token.slice('# branch.ab '.length).match(/^\+(\d+)\s+-(\d+)/)
      if (match) {
        ahead = Number(match[1])
        behind = Number(match[2])
      }
      continue
    }
    if (token.startsWith('? ')) {
      changes.push({
        path: token.slice(2),
        indexStatus: '?',
        worktreeStatus: '?',
        staged: false,
        unstaged: true,
        untracked: true
      })
      continue
    }
    if (token.startsWith('1 ') || token.startsWith('2 ') || token.startsWith('u ')) {
      const xy = token.slice(2, 4)
      const indexStatus = xy[0] ?? '.'
      const worktreeStatus = xy[1] ?? '.'
      const parts = token.split(' ')
      const filePath = token.startsWith('1 ')
        ? parts.slice(8).join(' ')
        : token.startsWith('2 ')
          ? parts.slice(9).join(' ')
          : parts.slice(10).join(' ')
      // Rename/copy entries ('2 ') emit the original path as the next NUL-delimited token.
      const oldPath = token.startsWith('2 ') ? tokens[++i] : undefined
      if (filePath) {
        changes.push({
          path: filePath,
          ...(oldPath ? { oldPath } : {}),
          ...(token.startsWith('u ') ? { unmerged: true } : {}),
          indexStatus,
          worktreeStatus,
          staged: indexStatus !== '.',
          unstaged: worktreeStatus !== '.',
          untracked: false
        })
      }
    }
  }

  return { branch, headOid, upstream, ahead, behind, changes }
}
