import React from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import type { TodoItem } from '../domain/types'

type TodoDeleteDialogProps = {
  item: TodoItem | null
  clearDoneCount?: number | null
  onCancel: () => void
  onConfirm: () => void
}

export function TodoDeleteDialog({
  item,
  clearDoneCount = null,
  onCancel,
  onConfirm
}: TodoDeleteDialogProps): React.JSX.Element {
  const isClearDone = item === null && typeof clearDoneCount === 'number' && clearDoneCount > 0
  const open = item !== null || isClearDone

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onCancel()
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isClearDone ? '清空已完成待办' : '删除待办'}</DialogTitle>
          <DialogDescription>
            {isClearDone
              ? `确定要永久清理全部 ${clearDoneCount} 条已完成的待办吗？建议提前导出 JSON 备份，此操作无法撤销。`
              : item
                ? `确定要删除待办「${item.title}」吗？此操作无法撤销。`
                : null}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCancel}>
            取消
          </Button>
          <Button type="button" variant="destructive" onClick={onConfirm}>
            {isClearDone ? '确认清空' : '删除'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
