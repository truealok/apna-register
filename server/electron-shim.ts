/**
 * Apna Register – Electron shim for the web server
 *
 * The existing IPC module (`src/main/ipc`) and the database connection import
 * from `electron`. On a VPS there is no Electron, so esbuild swaps that module
 * for this file (`--alias:electron=./server/electron-shim.ts`).
 *
 * `ipcMain.handle` collects the handlers instead of registering them with a
 * desktop app. The HTTP server then calls the same handlers over `/api/rpc`.
 */

import fs from 'fs'
import path from 'path'

type Handler = (event: unknown, ...args: any[]) => unknown

const handlers = new Map<string, Handler>()

/** Every handler registered by `registerIpcHandlers()`. */
export function getIpcHandlers(): Map<string, Handler> {
  return handlers
}

/** Folder that holds the SQLite database and uploaded images. */
function resolveDataDir(): string {
  const configured = (process.env.APNA_DATA_DIR || '').trim()
  if (configured) return path.resolve(configured)
  return path.join(process.cwd(), 'data')
}

const dataDir = resolveDataDir()
fs.mkdirSync(dataDir, { recursive: true })

export function getDataDir(): string {
  return dataDir
}

/** Stand-in for Electron's `ipcMain`. */
export const ipcMain = {
  handle(channel: string, handler: Handler): void {
    handlers.set(channel, handler)
  },
  removeHandler(channel: string): void {
    handlers.delete(channel)
  }
}

/** Stand-in for Electron's `app`. Only `getPath('userData')` is used. */
export const app = {
  getPath(_name?: string): string {
    return dataDir
  },
  getAppPath(): string {
    return process.cwd()
  },
  isPackaged: true,
  on(): void {},
  whenReady(): Promise<void> {
    return Promise.resolve()
  }
}

/** No desktop windows exist on a server. */
export const BrowserWindow = {
  getFocusedWindow(): null {
    return null
  },
  getAllWindows(): unknown[] {
    return []
  }
}

/** File dialogs are replaced by browser uploads (`/api/upload`). */
export const dialog = {
  async showOpenDialog(): Promise<{ canceled: boolean; filePaths: string[] }> {
    return { canceled: true, filePaths: [] }
  }
}

export const shell = {
  async openExternal(): Promise<void> {}
}

export const contextBridge = {
  exposeInMainWorld(): void {}
}

export const ipcRenderer = {
  async invoke(): Promise<undefined> {
    return undefined
  },
  on(): void {},
  removeListener(): void {}
}
