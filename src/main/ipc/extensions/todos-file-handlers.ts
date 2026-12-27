import { app, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { isFullTrustUIRenderer } from '../ui'

const MAX_TODOS_JSON_BYTES = 4 * 1024 * 1024

function getTodosFilePath(): string {
  return path.join(app.getPath('userData'), 'todos.json')
}

function assertTrustedSender(event: IpcMainInvokeEvent): void {
  if (!isFullTrustUIRenderer(event.sender)) {
    throw new Error('Unauthorized sender for todos file IPC.')
  }
}

export function registerTodoFileHandlers(): void {
  ipcMain.handle('app:todos:getPath', (event) => {
    assertTrustedSender(event)
    return getTodosFilePath()
  })

  ipcMain.handle('app:todos:read', async (event): Promise<string | null> => {
    assertTrustedSender(event)
    const filePath = getTodosFilePath()
    try {
      return await fs.readFile(filePath, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
        return null
      }
      throw error
    }
  })

  ipcMain.handle('app:todos:write', async (event, content: unknown): Promise<{ ok: true }> => {
    assertTrustedSender(event)
    if (typeof content !== 'string') {
      throw new Error('Todos payload must be a JSON string.')
    }
    if (Buffer.byteLength(content, 'utf8') > MAX_TODOS_JSON_BYTES) {
      throw new Error('Todos payload exceeds maximum allowed size.')
    }
    const filePath = getTodosFilePath()
    const tempPath = `${filePath}.tmp`
    await fs.mkdir(path.dirname(filePath), { recursive: true })
    await fs.writeFile(tempPath, content, 'utf8')
    await fs.rename(tempPath, filePath)
    return { ok: true }
  })
}
