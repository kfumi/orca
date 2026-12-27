import React, { useRef } from 'react'
import { Check, Copy, Download, MoreHorizontal, Plus, Trash2, Upload } from 'lucide-react'
import { RailPagePrimaryButton } from '@/components/rail-page/RailPageHeader'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'

type TodoHeaderActionsProps = {
  doneCount: number
  recentDoneDays: number
  recentDoneOnly: boolean
  onCreate: () => void
  onToggleRecentDoneOnly: () => void
  onRequestClearDone: () => void
  onCopyFilePath: () => void
  onExport: () => void
  onImportFile: (file: File) => void
}

export function TodoHeaderActions({
  doneCount,
  recentDoneDays,
  recentDoneOnly,
  onCreate,
  onToggleRecentDoneOnly,
  onRequestClearDone,
  onCopyFilePath,
  onExport,
  onImportFile
}: TodoHeaderActionsProps): React.JSX.Element {
  const importInputRef = useRef<HTMLInputElement>(null)

  return (
    <div className="flex items-center gap-1.5">
      <RailPagePrimaryButton
        icon={<Plus className="size-3.5" />}
        label="新建待办"
        aria-label="新建待办"
        onClick={onCreate}
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon-toolbar" aria-label="更多操作">
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onToggleRecentDoneOnly}>
            <Check className={recentDoneOnly ? 'size-3.5 opacity-100' : 'size-3.5 opacity-0'} />
            已完成仅显示近 {recentDoneDays} 天
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={doneCount === 0}
            onSelect={onRequestClearDone}
            className="text-destructive focus:text-destructive"
          >
            <Trash2 className="size-3.5" />
            清空已完成 ({doneCount})
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onCopyFilePath}>
            <Copy className="size-3.5" />
            复制数据文件路径
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onExport}>
            <Download className="size-3.5" />
            导出 JSON
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => importInputRef.current?.click()}>
            <Upload className="size-3.5" />
            导入 JSON
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) {
            onImportFile(file)
          }
        }}
      />
    </div>
  )
}
