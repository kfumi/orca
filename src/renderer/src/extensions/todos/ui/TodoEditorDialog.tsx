import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useRequiredField } from '@/components/ui/field-error'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import type {
  TodoCreateInput,
  TodoItem,
  TodoPriority,
  TodoProjectOption,
  TodoStatus,
  TodoWorkspaceOption
} from '../domain/types'
import { addDaysToLocalDate, formatLocalDate, parseLabelInput } from '../domain/todo-operations'
import { isModEnterKeyDown } from './todo-ui-meta'

const UNASSIGNED_VALUE = '__none__'

type TodoEditorDialogProps = {
  open: boolean
  editingItem: TodoItem | null
  defaultStatus?: TodoStatus
  defaultProjectId: string | null
  projects: readonly TodoProjectOption[]
  workspaces: readonly TodoWorkspaceOption[]
  onOpenChange: (open: boolean) => void
  onSubmit: (payload: TodoCreateInput, editingId: string | null) => void
}

export function TodoEditorDialog({
  open,
  editingItem,
  defaultStatus = 'todo',
  defaultProjectId,
  projects,
  workspaces,
  onOpenChange,
  onSubmit
}: TodoEditorDialogProps): React.JSX.Element {
  const titleInputRef = useRef<HTMLInputElement>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState<TodoStatus>('todo')
  const [priority, setPriority] = useState<TodoPriority>('medium')
  const [projectId, setProjectId] = useState<string>(UNASSIGNED_VALUE)
  const [workspaceId, setWorkspaceId] = useState<string>(UNASSIGNED_VALUE)
  const [dueDate, setDueDate] = useState<string>('')
  const [labelsText, setLabelsText] = useState('')
  const [workspaceMismatchError, setWorkspaceMismatchError] = useState(false)
  const titleField = useRequiredField(title)

  const projectNameById = useMemo(
    () => new Map(projects.map((project) => [project.id, project.name])),
    [projects]
  )

  const workspaceById = useMemo(
    () => new Map(workspaces.map((workspace) => [workspace.id, workspace])),
    [workspaces]
  )

  const availableWorkspaces = useMemo(() => {
    if (projectId === UNASSIGNED_VALUE) {
      return workspaces
    }
    return workspaces.filter((workspace) => workspace.repoId === projectId)
  }, [workspaces, projectId])

  const selectedWorkspace =
    workspaceId !== UNASSIGNED_VALUE ? (workspaceById.get(workspaceId) ?? null) : null
  const isCrossProjectWorkspace = Boolean(
    projectId !== UNASSIGNED_VALUE && selectedWorkspace && selectedWorkspace.repoId !== projectId
  )

  const handleProjectChange = (nextProjectId: string): void => {
    setProjectId(nextProjectId)
    setWorkspaceMismatchError(false)
    if (workspaceId === UNASSIGNED_VALUE) {
      return
    }
    const currentWorkspace = workspaceById.get(workspaceId)
    if (!currentWorkspace) {
      setWorkspaceId(UNASSIGNED_VALUE)
      return
    }
    if (nextProjectId === UNASSIGNED_VALUE) {
      if (currentWorkspace.repoId !== null) {
        setWorkspaceId(UNASSIGNED_VALUE)
      }
      return
    }
    if (currentWorkspace.repoId !== nextProjectId) {
      setWorkspaceId(UNASSIGNED_VALUE)
    }
  }

  const handleWorkspaceChange = (nextWorkspaceId: string): void => {
    setWorkspaceId(nextWorkspaceId)
    setWorkspaceMismatchError(false)
    if (nextWorkspaceId === UNASSIGNED_VALUE) {
      return
    }
    const chosen = workspaceById.get(nextWorkspaceId)
    if (chosen?.repoId && projectNameById.has(chosen.repoId) && projectId !== chosen.repoId) {
      setProjectId(chosen.repoId)
    }
  }

  useEffect(() => {
    if (!open) {
      return
    }
    setWorkspaceMismatchError(false)
    if (editingItem) {
      setTitle(editingItem.title)
      setDescription(editingItem.description)
      setStatus(editingItem.status)
      setPriority(editingItem.priority)
      setProjectId(editingItem.projectId ?? UNASSIGNED_VALUE)
      setWorkspaceId(editingItem.workspaceId ?? UNASSIGNED_VALUE)
      setDueDate(editingItem.dueDate ?? '')
      setLabelsText(editingItem.labels.join(', '))
      return
    }
    setTitle('')
    setDescription('')
    setStatus(defaultStatus)
    setPriority('medium')
    setProjectId(defaultProjectId ?? UNASSIGNED_VALUE)
    setWorkspaceId(UNASSIGNED_VALUE)
    setDueDate('')
    setLabelsText('')
  }, [open, editingItem, defaultStatus, defaultProjectId])

  const handleSave = (): void => {
    if (!titleField.validate()) {
      titleInputRef.current?.focus()
      return
    }
    if (isCrossProjectWorkspace) {
      setWorkspaceMismatchError(true)
      return
    }
    onSubmit(
      {
        title: title.trim(),
        description,
        status,
        priority,
        projectId: projectId === UNASSIGNED_VALUE ? null : projectId,
        workspaceId: workspaceId === UNASSIGNED_VALUE ? null : workspaceId,
        dueDate: dueDate.trim() || null,
        labels: parseLabelInput(labelsText)
      },
      editingItem?.id ?? null
    )
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-lg"
        onKeyDown={(event) => {
          if (isModEnterKeyDown(event)) {
            event.preventDefault()
            handleSave()
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{editingItem ? '编辑待办' : '新建待办'}</DialogTitle>
          <DialogDescription>
            记录任务详情与上下文，派发工作区时将自动把详情作为提示词发给 Agent。
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3.5 py-1">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="todo-editor-title">标题</Label>
            <Input
              ref={titleInputRef}
              id="todo-editor-title"
              autoFocus
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="例如：修复登录态过期未跳转的问题"
              {...titleField.props}
            />
            {titleField.hint}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="todo-editor-description">详情 / Agent 提示词</Label>
            <Textarea
              id="todo-editor-description"
              rows={4}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="补充背景、验收标准或相关文件路径…"
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="flex flex-col gap-1.5">
              <Label>状态</Label>
              <Select value={status} onValueChange={(value) => setStatus(value as TodoStatus)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todo">待办</SelectItem>
                  <SelectItem value="in_progress">进行中</SelectItem>
                  <SelectItem value="done">已完成</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label>优先级</Label>
              <Select
                value={priority}
                onValueChange={(value) => setPriority(value as TodoPriority)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="high">高</SelectItem>
                  <SelectItem value="medium">中</SelectItem>
                  <SelectItem value="low">低</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label>关联项目</Label>
              <Select value={projectId} onValueChange={handleProjectChange}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={UNASSIGNED_VALUE}>不关联</SelectItem>
                  {projects.map((project) => (
                    <SelectItem key={project.id} value={project.id}>
                      {project.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>关联工作区</Label>
            <Select value={workspaceId} onValueChange={handleWorkspaceChange}>
              <SelectTrigger className="w-full" aria-invalid={workspaceMismatchError || undefined}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={UNASSIGNED_VALUE}>未关联工作区</SelectItem>
                {workspaceId !== UNASSIGNED_VALUE &&
                !availableWorkspaces.some((workspace) => workspace.id === workspaceId) ? (
                  <SelectItem value={workspaceId}>
                    {selectedWorkspace
                      ? `${selectedWorkspace.label}（其他项目）`
                      : '已移除的工作区'}
                  </SelectItem>
                ) : null}
                {availableWorkspaces.map((workspace) => {
                  const ownerProject =
                    projectId === UNASSIGNED_VALUE && workspace.repoId
                      ? projectNameById.get(workspace.repoId)
                      : null
                  return (
                    <SelectItem key={workspace.id} value={workspace.id}>
                      {ownerProject ? `${workspace.label} · ${ownerProject}` : workspace.label}
                    </SelectItem>
                  )
                })}
              </SelectContent>
            </Select>
            {isCrossProjectWorkspace ? (
              <p className="text-2xs text-destructive">
                所选工作区不属于当前项目，请重新选择当前项目下的工作区或设为「未关联工作区」。
              </p>
            ) : projectId !== UNASSIGNED_VALUE && availableWorkspaces.length === 0 ? (
              <p className="text-2xs text-muted-foreground">
                当前项目暂无可用工作区，从待办拖到进行中时将打开新建工作区窗口。
              </p>
            ) : (
              <p className="text-2xs text-muted-foreground">
                关联已有工作区后，从待办拖到进行中将自动新开 Agent 会话并发送提示词。
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="todo-editor-due-date">截止日期（可选）</Label>
            <div className="flex items-center gap-1.5">
              <Input
                id="todo-editor-due-date"
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
                className="flex-1"
              />
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setDueDate(formatLocalDate())}
              >
                今天
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setDueDate(addDaysToLocalDate(1))}
              >
                明天
              </Button>
              {dueDate ? (
                <Button type="button" variant="ghost" size="xs" onClick={() => setDueDate('')}>
                  清除
                </Button>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="todo-editor-labels">标签（逗号分隔）</Label>
            <Input
              id="todo-editor-labels"
              value={labelsText}
              onChange={(event) => setLabelsText(event.target.value)}
              placeholder="bug, frontend, urgent"
            />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button type="button" onClick={handleSave}>
            {editingItem ? '保存更改' : '创建待办'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
