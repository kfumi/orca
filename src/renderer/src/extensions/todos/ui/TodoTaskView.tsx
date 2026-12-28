import React, { useCallback, useMemo, useState } from 'react'
import { ListTodo } from 'lucide-react'
import { toast } from 'sonner'
import { appStoreActions } from '@/store/actions'
import { useTranslate } from '@/i18n/use-translate'
import { RailPageBody, RailPageScroll } from '@/components/rail-page/RailPage'
import { RailPageHeader } from '@/components/rail-page/RailPageHeader'
import {
  RailPageToolbar,
  RailPageViews,
  type RailPageViewItem
} from '@/components/rail-page/RailPageToolbar'
import { getTodosStorageFilePath, mutateTodoItems, useTodoItems } from '../bridge/todo-store'
import { useTodoDispatch } from '../bridge/use-todo-dispatch'
import {
  useTodoWorkspaceAttentionMap,
  type TodoWatchedWorkspace
} from '../bridge/use-todo-workspace-agent-status'
import {
  readRecentDoneOnly,
  readTodoViewMode,
  writeRecentDoneOnly,
  writeTodoViewMode
} from '../bridge/todo-tab-state'
import { useTodoWorkspaces } from '../bridge/use-todo-workspaces'
import type {
  TodoCreateInput,
  TodoItem,
  TodoPriority,
  TodoProjectFilter,
  TodoProjectOption,
  TodoStatus,
  TodoStatusFilter,
  TodoWorkspaceOption
} from '../domain/types'
import {
  clearDoneTodos,
  countTodosByStatus,
  createTodoItem,
  filterAndSortTodos,
  getTodoAttention,
  isTodoAttentionCandidate,
  mergeImportedTodos,
  removeTodoItem,
  toggleTodoDone,
  updateTodoItem
} from '../domain/todo-operations'
import { TodoItemRow } from './TodoItemRow'
import { TodoBoardView } from './TodoBoardView'
import { TodoEditorDialog } from './TodoEditorDialog'
import { TodoDeleteDialog } from './TodoDeleteDialog'
import { TodoQuickAddBar } from './TodoQuickAddBar'
import { TodoHeaderActions } from './TodoHeaderActions'
import { TodoToolbarControls, type TodoViewMode } from './TodoToolbarControls'
import { TODO_STATUS_ORDER } from './todo-ui-meta'
import { downloadTodosJson, readTodosJsonFile } from './todo-json-io'

type TodoBoardScope = 'all' | 'active'

const RECENT_DONE_DAYS = 7
const ACTIVE_BOARD_COLUMNS: readonly TodoStatus[] = ['todo', 'in_progress']

const NEXT_STATUS: Record<TodoStatus, TodoStatus> = {
  todo: 'in_progress',
  in_progress: 'done',
  done: 'todo'
}

type TodoTaskViewProps = {
  sourceBar: React.ReactNode
  projects: readonly TodoProjectOption[]
}

export function TodoTaskView({ sourceBar, projects }: TodoTaskViewProps): React.JSX.Element {
  const t = useTranslate()
  const items = useTodoItems()
  const workspaces = useTodoWorkspaces()
  const [viewMode, setViewMode] = useState<TodoViewMode>(readTodoViewMode)
  const [boardScope, setBoardScope] = useState<TodoBoardScope>('all')
  const [statusFilter, setStatusFilter] = useState<TodoStatusFilter>('active')
  const [priorityFilter, setPriorityFilter] = useState<'all' | TodoPriority>('all')
  const [projectFilter, setProjectFilter] = useState<TodoProjectFilter>({ kind: 'all' })
  const [todayOnly, setTodayOnly] = useState(false)
  const [attentionOnly, setAttentionOnly] = useState(false)
  const [recentDoneOnly, setRecentDoneOnly] = useState(readRecentDoneOnly)
  const [query, setQuery] = useState('')
  const [quickTitle, setQuickTitle] = useState('')
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<TodoItem | null>(null)
  const [editorDefaultStatus, setEditorDefaultStatus] = useState<TodoStatus>('todo')
  const [pendingDeleteItem, setPendingDeleteItem] = useState<TodoItem | null>(null)
  const [confirmClearDone, setConfirmClearDone] = useState(false)

  const handleViewModeChange = useCallback((next: TodoViewMode) => {
    setViewMode(next)
    writeTodoViewMode(next)
  }, [])

  const handleToggleRecentDoneOnly = useCallback(() => {
    setRecentDoneOnly((prev) => {
      const next = !prev
      writeRecentDoneOnly(next)
      return next
    })
  }, [])

  const projectNameById = useMemo(
    () => new Map(projects.map((project) => [project.id, project.name])),
    [projects]
  )
  const workspaceById = useMemo(
    () => new Map<string, TodoWorkspaceOption>(workspaces.map((ws) => [ws.id, ws])),
    [workspaces]
  )
  const watchedWorkspaces = useMemo<readonly TodoWatchedWorkspace[]>(() => {
    const seen = new Set<string>()
    const result: TodoWatchedWorkspace[] = []
    for (const item of items) {
      if (!isTodoAttentionCandidate(item) || !item.workspaceId || seen.has(item.workspaceId)) {
        continue
      }
      const workspace = workspaceById.get(item.workspaceId)
      if (!workspace) {
        continue
      }
      seen.add(workspace.id)
      result.push({ id: workspace.id, executionHostId: workspace.executionHostId ?? null })
    }
    return result
  }, [items, workspaceById])
  const attentionByWorkspaceId = useTodoWorkspaceAttentionMap(watchedWorkspaces)
  const attentionWorkspaceIds = useMemo(
    () => new Set(attentionByWorkspaceId.keys()),
    [attentionByWorkspaceId]
  )
  const attentionCount = useMemo(
    () => items.filter((item) => Boolean(getTodoAttention(item, attentionByWorkspaceId))).length,
    [items, attentionByWorkspaceId]
  )
  const counts = useMemo(() => countTodosByStatus(items), [items])

  const handleAttentionOnlyChange = useCallback(
    (next: boolean) => {
      setAttentionOnly(next)
      if (next && viewMode === 'list' && statusFilter === 'done') {
        setStatusFilter('active')
      }
    },
    [viewMode, statusFilter]
  )

  const handleStatusFilterChange = useCallback((next: TodoStatusFilter) => {
    setStatusFilter(next)
    if (next === 'done') {
      setAttentionOnly(false)
    }
  }, [])

  const listViewItems = useMemo<readonly RailPageViewItem<TodoStatusFilter>[]>(
    () => [
      { value: 'active', label: '未完成', count: counts.active },
      { value: 'todo', label: '待办', count: counts.todo },
      { value: 'in_progress', label: '进行中', count: counts.in_progress },
      { value: 'done', label: '已完成', count: counts.done },
      { value: 'all', label: '全部', count: counts.all }
    ],
    [counts]
  )

  const boardScopeItems = useMemo<readonly RailPageViewItem<TodoBoardScope>[]>(
    () => [
      { value: 'all', label: '全部状态', count: counts.all },
      { value: 'active', label: '仅未完成', count: counts.active }
    ],
    [counts]
  )

  const visibleItems = useMemo(
    () =>
      filterAndSortTodos(items, {
        status: viewMode === 'board' ? (boardScope === 'active' ? 'active' : 'all') : statusFilter,
        priority: priorityFilter,
        project: projectFilter,
        query,
        todayOnly,
        attentionOnly,
        attentionWorkspaceIds,
        recentDoneDays: recentDoneOnly ? RECENT_DONE_DAYS : null
      }),
    [
      items,
      viewMode,
      boardScope,
      statusFilter,
      priorityFilter,
      projectFilter,
      query,
      todayOnly,
      attentionOnly,
      attentionWorkspaceIds,
      recentDoneOnly
    ]
  )

  const defaultProjectId = projectFilter.kind === 'project' ? projectFilter.projectId : null

  const handleQuickAdd = useCallback(() => {
    const trimmed = quickTitle.trim()
    if (!trimmed) {
      return
    }
    mutateTodoItems((prev) => [
      createTodoItem({ title: trimmed, projectId: defaultProjectId }),
      ...prev
    ])
    setQuickTitle('')
  }, [quickTitle, defaultProjectId])

  const handleEditorSubmit = useCallback((payload: TodoCreateInput, editingId: string | null) => {
    if (editingId) {
      mutateTodoItems((prev) => updateTodoItem(prev, editingId, payload))
      return
    }
    mutateTodoItems((prev) => [createTodoItem(payload), ...prev])
  }, [])

  const handleToggleDone = useCallback((id: string) => {
    mutateTodoItems((prev) => toggleTodoDone(prev, id))
  }, [])

  const handleMarkDone = useCallback((id: string) => {
    mutateTodoItems((prev) => updateTodoItem(prev, id, { status: 'done' }))
    toast.success('已标记为完成')
  }, [])

  const {
    dispatchingIds,
    visibleDispatchingIds,
    handleMoveStatus,
    handleLaunchAgent,
    handleOpenAttention,
    handleOpenWorkspace
  } = useTodoDispatch({
    items,
    workspaceById,
    attentionByWorkspaceId
  })

  const handleCycleStatus = useCallback((item: TodoItem) => {
    mutateTodoItems((prev) => updateTodoItem(prev, item.id, { status: NEXT_STATUS[item.status] }))
  }, [])

  const handleConfirmDelete = useCallback(() => {
    if (pendingDeleteItem) {
      const target = pendingDeleteItem
      mutateTodoItems((prev) => removeTodoItem(prev, target.id))
      setPendingDeleteItem(null)
      toast.success(`已删除待办「${target.title}」`)
      return
    }
    if (confirmClearDone) {
      const doneCount = counts.done
      mutateTodoItems((prev) => clearDoneTodos(prev))
      setConfirmClearDone(false)
      toast.success(`已清空 ${doneCount} 条已完成待办`)
    }
  }, [pendingDeleteItem, confirmClearDone, counts.done])

  const handleCopyFilePath = useCallback(async () => {
    const filePath = await getTodosStorageFilePath()
    if (!filePath) {
      toast.error('当前环境仅使用浏览器本地存储，无磁盘 JSON 路径')
      return
    }
    try {
      await navigator.clipboard.writeText(filePath)
      toast.success(`已复制待办文件路径：${filePath}`)
    } catch {
      toast.info(filePath)
    }
  }, [])

  const handleImportFile = useCallback((file: File) => {
    readTodosJsonFile(file, (parsed) => {
      let summary = { addedCount: 0, skippedCount: 0 }
      mutateTodoItems((prev) => {
        const merged = mergeImportedTodos(prev, parsed)
        summary = { addedCount: merged.addedCount, skippedCount: merged.skippedCount }
        return merged.items
      })
      return summary
    })
  }, [])

  const openCreateDialog = useCallback((status: TodoStatus = 'todo') => {
    setEditingItem(null)
    setEditorDefaultStatus(status)
    setEditorOpen(true)
  }, [])

  const openEditDialog = useCallback((item: TodoItem) => {
    setEditingItem(item)
    setEditorOpen(true)
  }, [])

  const boardColumns =
    todayOnly || attentionOnly || boardScope === 'active' ? ACTIVE_BOARD_COLUMNS : TODO_STATUS_ORDER

  return (
    <>
      <RailPageHeader
        title={t('worktreeJumpPalette.tasksHeader', 'Tasks')}
        close={{
          label: t('auto.components.TaskPage.1a06219d5c', 'Close tasks'),
          tooltip: t('auto.components.TaskPage.4826fd1ad8', 'Close · Esc'),
          onClose: appStoreActions.closeTaskPage
        }}
        scope={sourceBar}
        actions={
          <TodoHeaderActions
            doneCount={counts.done}
            recentDoneDays={RECENT_DONE_DAYS}
            recentDoneOnly={recentDoneOnly}
            onCreate={() => openCreateDialog('todo')}
            onToggleRecentDoneOnly={handleToggleRecentDoneOnly}
            onRequestClearDone={() => setConfirmClearDone(true)}
            onCopyFilePath={() => void handleCopyFilePath()}
            onExport={() => downloadTodosJson(items)}
            onImportFile={handleImportFile}
          />
        }
      />

      <RailPageToolbar
        fadeOverflow
        start={
          viewMode === 'board' ? (
            <RailPageViews
              label="看板列范围"
              items={boardScopeItems}
              value={boardScope}
              onValueChange={setBoardScope}
            />
          ) : (
            <RailPageViews
              label="待办状态筛选"
              items={listViewItems}
              value={statusFilter}
              onValueChange={handleStatusFilterChange}
            />
          )
        }
        end={
          <TodoToolbarControls
            viewMode={viewMode}
            onViewModeChange={handleViewModeChange}
            todayOnly={todayOnly}
            onTodayOnlyChange={setTodayOnly}
            attentionCount={attentionCount}
            attentionOnly={attentionOnly}
            onAttentionOnlyChange={handleAttentionOnlyChange}
            projectFilter={projectFilter}
            onProjectFilterChange={setProjectFilter}
            priorityFilter={priorityFilter}
            onPriorityFilterChange={setPriorityFilter}
            query={query}
            onQueryChange={setQuery}
            projects={projects}
          />
        }
      />

      <RailPageBody>
        <TodoQuickAddBar value={quickTitle} onChange={setQuickTitle} onSubmit={handleQuickAdd} />

        <RailPageScroll className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto">
          {viewMode === 'board' ? (
            <TodoBoardView
              items={visibleItems}
              columns={boardColumns}
              projectNameById={projectNameById}
              workspaceById={workspaceById}
              attentionByWorkspaceId={attentionByWorkspaceId}
              dispatchingIds={dispatchingIds}
              visibleDispatchingIds={visibleDispatchingIds}
              onMoveStatus={handleMoveStatus}
              onToggleDone={handleToggleDone}
              onMarkDone={handleMarkDone}
              onLaunchAgent={handleLaunchAgent}
              onOpenWorkspace={handleOpenWorkspace}
              onOpenAttention={handleOpenAttention}
              onEdit={openEditDialog}
              onRequestDelete={setPendingDeleteItem}
              onRequestClearDone={() => setConfirmClearDone(true)}
              onCreateInColumn={openCreateDialog}
            />
          ) : visibleItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
              <ListTodo className="size-8 text-muted-foreground/50" />
              <p className="text-sm font-medium text-foreground">
                {items.length === 0 ? '还没有待办任务' : '当前筛选条件下没有匹配的待办'}
              </p>
              <p className="max-w-sm text-xs text-muted-foreground">
                {items.length === 0
                  ? '在上方输入框快速记录一条任务，后续可一键新建工作区并派发给 Agent 执行。'
                  : '尝试切换状态标签或清空搜索条件。'}
              </p>
            </div>
          ) : (
            <div className="flex flex-col">
              {visibleItems.map((item) => {
                const linkedWorkspace = item.workspaceId
                  ? (workspaceById.get(item.workspaceId) ?? null)
                  : null
                const attention = linkedWorkspace
                  ? getTodoAttention(item, attentionByWorkspaceId)
                  : null
                return (
                  <TodoItemRow
                    key={item.id}
                    item={item}
                    projectName={
                      item.projectId ? (projectNameById.get(item.projectId) ?? null) : null
                    }
                    linkedWorkspace={linkedWorkspace}
                    attention={attention}
                    onToggleDone={handleToggleDone}
                    onMarkDone={handleMarkDone}
                    onCycleStatus={handleCycleStatus}
                    onLaunchAgent={handleLaunchAgent}
                    onOpenWorkspace={handleOpenWorkspace}
                    onOpenAttention={handleOpenAttention}
                    onEdit={openEditDialog}
                    onRequestDelete={setPendingDeleteItem}
                  />
                )
              })}
            </div>
          )}
        </RailPageScroll>
      </RailPageBody>

      <TodoEditorDialog
        open={editorOpen}
        editingItem={editingItem}
        defaultStatus={editorDefaultStatus}
        defaultProjectId={defaultProjectId}
        projects={projects}
        workspaces={workspaces}
        onOpenChange={setEditorOpen}
        onSubmit={handleEditorSubmit}
      />

      <TodoDeleteDialog
        item={pendingDeleteItem}
        clearDoneCount={confirmClearDone ? counts.done : null}
        onCancel={() => {
          setPendingDeleteItem(null)
          setConfirmClearDone(false)
        }}
        onConfirm={handleConfirmDelete}
      />
    </>
  )
}
