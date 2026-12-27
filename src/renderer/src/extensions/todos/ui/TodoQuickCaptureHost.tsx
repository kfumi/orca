import React, { useEffect, useRef, useState } from 'react'
import { Calendar, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useShortcutKeyComboDetails } from '@/lib/keyboard/useShortcutLabel'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { useRequiredField } from '@/components/ui/field-error'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import type { TodoPriority } from '../domain/types'
import { createTodoItem, formatLocalDate } from '../domain/todo-operations'
import { ensureTodosHydratedFromFile, mutateTodoItems } from '../bridge/todo-store'
import { setTodoTabActive } from '../bridge/todo-tab-state'
import { isModEnterKeyDown } from './todo-ui-meta'

export const TOGGLE_TODO_QUICK_CAPTURE_EVENT = 'orca:todos:toggleQuickCapture'

export function tryDispatchTodoQuickCapture(modalBackdropShown: boolean): boolean {
  if (modalBackdropShown && document.querySelector('[data-todo-quick-capture-dialog]') === null) {
    return false
  }
  window.dispatchEvent(new CustomEvent(TOGGLE_TODO_QUICK_CAPTURE_EVENT))
  return true
}

const UNASSIGNED_PROJECT_VALUE = '__none__'

export function TodoQuickCaptureHost(): React.JSX.Element {
  const titleInputRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState<TodoPriority>('medium')
  const [projectId, setProjectId] = useState<string>(UNASSIGNED_PROJECT_VALUE)
  const [dueToday, setDueToday] = useState(false)
  const titleField = useRequiredField(title)

  const repos = useAppStoreKey('repos')
  const activeRepoId = useAppStoreKey('activeRepoId')
  const shortcutCombos = useShortcutKeyComboDetails('todos.quickCapture')
  const primaryShortcut = shortcutCombos[0] ?? null

  useEffect(() => {
    const onToggle = (): void => {
      void ensureTodosHydratedFromFile()
      setOpen((prev) => !prev)
    }
    window.addEventListener(TOGGLE_TODO_QUICK_CAPTURE_EVENT, onToggle)
    return () => window.removeEventListener(TOGGLE_TODO_QUICK_CAPTURE_EVENT, onToggle)
  }, [])

  useEffect(() => {
    if (!open) {
      return
    }
    setTitle('')
    setDescription('')
    setPriority('medium')
    setDueToday(false)
    const matched = activeRepoId && repos.some((repo) => repo.id === activeRepoId)
    setProjectId(matched ? activeRepoId : UNASSIGNED_PROJECT_VALUE)
  }, [open, activeRepoId, repos])

  const handleSave = (): void => {
    if (!titleField.validate()) {
      titleInputRef.current?.focus()
      return
    }
    const created = createTodoItem({
      title: title.trim(),
      description,
      priority,
      projectId: projectId === UNASSIGNED_PROJECT_VALUE ? null : projectId,
      dueDate: dueToday ? formatLocalDate() : null
    })
    mutateTodoItems((prev) => [created, ...prev])
    setOpen(false)
    toast.success(`已记入待办「${created.title}」`, {
      action: {
        label: '查看待办',
        onClick: () => {
          setTodoTabActive(true)
          appStoreActions.openTaskPage({})
        }
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        data-todo-quick-capture-dialog=""
        className="sm:max-w-md"
        onKeyDown={(event) => {
          if (isModEnterKeyDown(event)) {
            event.preventDefault()
            handleSave()
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>快速记录待办</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-1.5">
            <span>可在 设置 → 键盘快捷键 中自定义热键</span>
            {primaryShortcut ? (
              <ShortcutKeyCombo
                keys={primaryShortcut.keys}
                doubleTap={primaryShortcut.doubleTap}
                size="compact"
              />
            ) : null}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 py-1">
          <div className="flex flex-col gap-1">
            <Input
              ref={titleInputRef}
              autoFocus
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing && !event.shiftKey) {
                  event.preventDefault()
                  handleSave()
                }
              }}
              placeholder="输入待办标题，按 Enter 保存…"
              {...titleField.props}
            />
            {titleField.hint}
          </div>

          <Textarea
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="可选：补充派发给 Agent 的提示词或上下文…"
          />

          <div className="flex flex-wrap items-center gap-2">
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger size="xs" className="h-7 max-w-44 min-w-28" aria-label="关联项目">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={UNASSIGNED_PROJECT_VALUE}>不关联项目</SelectItem>
                {repos.map((repo) => (
                  <SelectItem key={repo.id} value={repo.id}>
                    {repo.displayName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={priority} onValueChange={(v) => setPriority(v as TodoPriority)}>
              <SelectTrigger size="xs" className="h-7 w-24" aria-label="优先级">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="high">高优先级</SelectItem>
                <SelectItem value="medium">中优先级</SelectItem>
                <SelectItem value="low">低优先级</SelectItem>
              </SelectContent>
            </Select>

            <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
              <Checkbox
                checked={dueToday}
                onCheckedChange={(checked) => setDueToday(checked === true)}
              />
              <Calendar className="size-3" />
              <span>今天到期</span>
            </label>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            取消
          </Button>
          <Button type="button" onClick={handleSave}>
            <Plus className="size-3.5" />
            保存待办
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
