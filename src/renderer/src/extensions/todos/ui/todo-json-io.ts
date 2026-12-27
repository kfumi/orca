import { toast } from 'sonner'
import type { TodoItem } from '../domain/types'
import { parseTodoImport, serializeTodoExport } from '../domain/todo-operations'

export function downloadTodosJson(items: readonly TodoItem[]): void {
  const blob = new Blob([serializeTodoExport(items)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `orca-todos-${new Date().toISOString().slice(0, 10)}.json`
  anchor.click()
  URL.revokeObjectURL(url)
  toast.success(`已导出 ${items.length} 条待办`)
}

export function readTodosJsonFile(
  file: File,
  onImported: (items: TodoItem[]) => { addedCount: number; skippedCount: number }
): void {
  const reader = new FileReader()
  reader.onload = () => {
    try {
      const parsed = parseTodoImport(JSON.parse(String(reader.result ?? '')))
      if (!parsed) {
        toast.error('JSON 格式无效，无法导入待办')
        return
      }
      const { addedCount, skippedCount } = onImported(parsed)
      if (addedCount === 0) {
        toast.info(
          skippedCount > 0 ? `没有新增待办（${skippedCount} 条已存在）` : '文件中没有可导入的待办'
        )
        return
      }
      toast.success(
        skippedCount > 0
          ? `已导入 ${addedCount} 条待办（跳过 ${skippedCount} 条重复项）`
          : `已导入 ${addedCount} 条待办`
      )
    } catch {
      toast.error('解析 JSON 文件失败')
    }
  }
  reader.readAsText(file)
}
