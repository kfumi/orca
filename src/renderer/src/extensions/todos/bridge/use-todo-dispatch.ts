import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { TodoItem, TodoStatus, TodoWorkspaceOption } from '../domain/types'
import { getTodoAttention, updateTodoItem } from '../domain/todo-operations'
import {
  dispatchTodoToExistingWorkspace,
  launchWorkspaceForTodo,
  openLinkedWorkspace,
  openTodoAttentionPane
} from './todo-host-bridge'
import { mutateTodoItems } from './todo-store'
import type { TodoWorkspaceAttentionTarget } from './use-todo-workspace-agent-status'

const VISIBLE_LOADING_DELAY_MS = 200

type UseTodoDispatchArgs = {
  items: readonly TodoItem[]
  workspaceById: ReadonlyMap<string, TodoWorkspaceOption>
  attentionByWorkspaceId: ReadonlyMap<string, TodoWorkspaceAttentionTarget>
}

export function useTodoDispatch({
  items,
  workspaceById,
  attentionByWorkspaceId
}: UseTodoDispatchArgs): {
  dispatchingIds: ReadonlySet<string>
  visibleDispatchingIds: ReadonlySet<string>
  handleMoveStatus: (id: string, status: TodoStatus) => void
  handleLaunchAgent: (item: TodoItem) => void
  handleOpenAttention: (target: TodoWorkspaceAttentionTarget) => void
  handleOpenWorkspace: (item: TodoItem) => void
} {
  const [dispatchingIds, setDispatchingIds] = useState<ReadonlySet<string>>(() => new Set())
  const [visibleDispatchingIds, setVisibleDispatchingIds] = useState<ReadonlySet<string>>(
    () => new Set()
  )
  const loadingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    const timers = loadingTimersRef.current
    return () => {
      mountedRef.current = false
      for (const timer of timers.values()) {
        clearTimeout(timer)
      }
      timers.clear()
    }
  }, [])

  const startDispatching = useCallback((id: string) => {
    setDispatchingIds((prev) => {
      if (prev.has(id)) {
        return prev
      }
      const next = new Set(prev)
      next.add(id)
      return next
    })
    const existingTimer = loadingTimersRef.current.get(id)
    if (existingTimer) {
      clearTimeout(existingTimer)
    }
    const timer = setTimeout(() => {
      loadingTimersRef.current.delete(id)
      if (!mountedRef.current) {
        return
      }
      setVisibleDispatchingIds((prev) => {
        const next = new Set(prev)
        next.add(id)
        return next
      })
    }, VISIBLE_LOADING_DELAY_MS)
    loadingTimersRef.current.set(id, timer)
  }, [])

  const finishDispatching = useCallback((id: string) => {
    const timer = loadingTimersRef.current.get(id)
    if (timer) {
      clearTimeout(timer)
      loadingTimersRef.current.delete(id)
    }
    if (!mountedRef.current) {
      return
    }
    setDispatchingIds((prev) => {
      if (!prev.has(id)) {
        return prev
      }
      const next = new Set(prev)
      next.delete(id)
      return next
    })
    setVisibleDispatchingIds((prev) => {
      if (!prev.has(id)) {
        return prev
      }
      const next = new Set(prev)
      next.delete(id)
      return next
    })
  }, [])

  const promoteTodoIfStillPending = useCallback((id: string) => {
    mutateTodoItems((prev) => {
      const current = prev.find((item) => item.id === id)
      if (!current || current.status !== 'todo') {
        return [...prev]
      }
      return updateTodoItem(prev, id, { status: 'in_progress' })
    })
  }, [])

  const handleMoveStatus = useCallback(
    (id: string, status: TodoStatus) => {
      if (dispatchingIds.has(id)) {
        return
      }
      const target = items.find((item) => item.id === id)
      if (target && target.status === 'todo' && status === 'in_progress') {
        if (!target.workspaceId) {
          launchWorkspaceForTodo(target)
          return
        }
        const linkedWorkspace = workspaceById.get(target.workspaceId) ?? null
        if (!linkedWorkspace) {
          toast.info('原关联工作区已归档或移除，请新建工作区重新派发')
          launchWorkspaceForTodo(target)
          return
        }
        const workspaceId = linkedWorkspace.id
        startDispatching(id)
        void dispatchTodoToExistingWorkspace(target, workspaceId)
          .then((result) => {
            if (result.ok) {
              promoteTodoIfStillPending(id)
              toast.success(`已向工作区「${linkedWorkspace.label}」发送任务`, {
                action: {
                  label: '打开工作区',
                  onClick: () => {
                    openLinkedWorkspace(workspaceId)
                  }
                }
              })
              return
            }
            if (result.reason === 'empty-prompt') {
              promoteTodoIfStillPending(id)
              return
            }
            if (result.reason === 'no-agent') {
              toast.error('未检测到可用的默认 Agent，请先在设置中配置默认 Agent')
              return
            }
            if (result.reason === 'workspace-missing') {
              toast.error('关联的工作区已不可用，请在编辑中重新选择或新建工作区')
              return
            }
            if (result.reason === 'failed' && !result.notified) {
              toast.error('派发到工作区失败，请检查 Agent 或远程主机连接状态')
            }
          })
          .finally(() => {
            finishDispatching(id)
          })
        return
      }
      mutateTodoItems((prev) => updateTodoItem(prev, id, { status }))
    },
    [
      dispatchingIds,
      items,
      workspaceById,
      startDispatching,
      finishDispatching,
      promoteTodoIfStillPending
    ]
  )

  const handleLaunchAgent = useCallback((item: TodoItem) => {
    launchWorkspaceForTodo(item)
  }, [])

  const handleOpenAttention = useCallback((target: TodoWorkspaceAttentionTarget) => {
    if (!openTodoAttentionPane(target)) {
      toast.error('无法定位到待处理会话，工作区可能已关闭。')
    }
  }, [])

  const handleOpenWorkspace = useCallback(
    (item: TodoItem) => {
      if (!item.workspaceId) {
        return
      }
      const attention = getTodoAttention(item, attentionByWorkspaceId)
      if (attention && openTodoAttentionPane(attention)) {
        return
      }
      if (!openLinkedWorkspace(item.workspaceId)) {
        toast.error('关联的工作区已不存在或无法打开，可在编辑中解绑或重新派发。')
      }
    },
    [attentionByWorkspaceId]
  )

  return {
    dispatchingIds,
    visibleDispatchingIds,
    handleMoveStatus,
    handleLaunchAgent,
    handleOpenAttention,
    handleOpenWorkspace
  }
}
