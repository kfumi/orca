import { describe, expect, it } from 'vitest'
import {
  buildWorkspaceSeedFromTodo,
  findNewlyCreatedWorkspaceId,
  mergeHydratedTodos,
  mergeImportedTodos,
  parseTodoImport,
  serializeTodoExport
} from './todo-operations'
import type { TodoItem } from './types'

function makeTodo(overrides: Partial<TodoItem> = {}): TodoItem {
  return {
    id: 'todo-1',
    title: 'Fix auth refresh',
    description: '',
    status: 'todo',
    priority: 'medium',
    labels: [],
    projectId: null,
    workspaceId: null,
    dueDate: null,
    completedAt: null,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides
  }
}

describe('todo persistence and wire contracts', () => {
  it('round-trips versioned JSON, deduplicates duplicate IDs inside one import, and normalizes malformed entries', () => {
    const original = [
      makeTodo({
        id: 'a',
        title: 'Keep me',
        status: 'in_progress',
        priority: 'high',
        labels: ['v1'],
        dueDate: '2026-12-28'
      })
    ]
    const rawJson = serializeTodoExport(original, 12345)
    expect(JSON.parse(rawJson)).toEqual({
      version: 1,
      exportedAt: 12345,
      items: original
    })
    expect(parseTodoImport(JSON.parse(rawJson))).toEqual(original)

    const imported = parseTodoImport([
      null,
      { title: '   ' },
      {
        id: 'dup',
        title: '  First copy  ',
        status: 'invalid-status',
        priority: 'urgent',
        labels: ['ok', 42, 'OK'],
        projectId: '   ',
        dueDate: 'not-a-date',
        createdAt: 500
      },
      {
        id: 'dup',
        title: 'Second duplicate copy'
      }
    ])

    expect(imported).toEqual([
      {
        id: 'dup',
        title: 'First copy',
        description: '',
        status: 'todo',
        priority: 'medium',
        labels: ['ok'],
        projectId: null,
        workspaceId: null,
        dueDate: null,
        completedAt: null,
        createdAt: 500,
        updatedAt: 500
      }
    ])
    expect(parseTodoImport({ notItems: true })).toBeNull()
  })

  it('merges imported todos without overwriting existing IDs and reports exact added/skipped counts', () => {
    const existing = [makeTodo({ id: 'a', title: 'Local version' })]
    const incoming = [
      makeTodo({ id: 'a', title: 'Imported duplicate' }),
      makeTodo({ id: 'b', title: 'New item' }),
      makeTodo({ id: 'b', title: 'Second new duplicate' })
    ]

    const result = mergeImportedTodos(existing, incoming)
    expect(result.addedCount).toBe(1)
    expect(result.skippedCount).toBe(2)
    expect(result.items.map((item) => [item.id, item.title])).toEqual([
      ['b', 'New item'],
      ['a', 'Local version']
    ])
  })

  it('preserves disk todos when an in-memory edit happens before file hydration finishes', () => {
    const disk = [
      makeTodo({ id: 'disk-1', title: 'Existing disk todo', updatedAt: 100 }),
      makeTodo({ id: 'disk-2', title: 'To be deleted', updatedAt: 100 })
    ]
    const memoryBeforeHydration = [
      makeTodo({ id: 'quick-1', title: 'Captured via shortcut before read', updatedAt: 200 })
    ]

    const merged = mergeHydratedTodos(
      disk,
      memoryBeforeHydration,
      new Set(['quick-1']),
      new Set(['disk-2'])
    )

    expect(merged.map((item) => item.id)).toEqual(['quick-1', 'disk-1'])
  })

  it('builds workspace seed with truncated name and description-only prompt without repeating the title', () => {
    const longTitle = 'A'.repeat(80)
    const withDesc = buildWorkspaceSeedFromTodo(
      makeTodo({ title: `  ${longTitle}  `, description: '  Step 1\nStep 2  ' })
    )
    expect(withDesc.name).toBe('A'.repeat(64))
    expect(withDesc.prompt).toBe('Step 1\nStep 2')

    const titleOnly = buildWorkspaceSeedFromTodo(
      makeTodo({ title: '  Fix   spacing  ', description: '   ' })
    )
    expect(titleOnly.name).toBe('Fix spacing')
    expect(titleOnly.prompt).toBe('')
  })

  it('detects newly created worktree or folder workspace IDs against a baseline snapshot', () => {
    const before = new Set(['wt-1', 'folder:f-1'])
    expect(findNewlyCreatedWorkspaceId(before, ['wt-1', 'folder:f-1'])).toBeNull()
    expect(findNewlyCreatedWorkspaceId(before, ['wt-1', 'wt-2', 'folder:f-1'])).toBe('wt-2')
    expect(findNewlyCreatedWorkspaceId(before, ['wt-1', 'folder:f-1', 'folder:f-2'])).toBe(
      'folder:f-2'
    )
  })
})
