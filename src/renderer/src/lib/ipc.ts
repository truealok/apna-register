/* ──────────────────────────────────────────────────────────────
   Apna Register – Type-safe API wrapper

   Inside Electron the calls go through the preload bridge
   (`window.api`). In a browser (the web build on a VPS) the same
   calls go to the Node server on `POST /api/rpc`.
   ────────────────────────────────────────────────────────────── */

/** Session token key shared with the auth store. */
const SESSION_KEY = 'apna_register_session'

/** Endpoint used when the app runs in a browser. */
const RPC_URL = '/api/rpc'
const UPLOAD_URL = '/api/upload'

/**
 * Reference to the preload-exposed API.
 * In production the `window.api` object is injected by the
 * preload script via contextBridge.
 */
function getApi(): Record<string, (...args: unknown[]) => unknown> | undefined {
  return (window as unknown as Record<string, unknown>).api as
    | Record<string, (...args: unknown[]) => unknown>
    | undefined
}

/** True when the app runs inside the Electron shell. */
export function isDesktop(): boolean {
  return !!getApi()?.invoke
}

/** The stored session token, used to authorise server calls. */
function sessionToken(): string {
  try {
    return localStorage.getItem(SESSION_KEY) || ''
  } catch {
    return ''
  }
}

/** Posts one handler call to the web server. */
async function rpc<T>(channel: string, args: unknown[]): Promise<T> {
  try {
    const response = await fetch(RPC_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-session-token': sessionToken()
      },
      body: JSON.stringify({ channel, args })
    })
    const payload = await response.json().catch(() => null)
    if (!response.ok) {
      return { success: false, error: payload?.error || 'The server is not reachable' } as unknown as T
    }
    return payload as T
  } catch (err) {
    console.error(`[ipc] rpc("${channel}") failed:`, err)
    return { success: false, error: 'Cannot reach the server' } as unknown as T
  }
}

/** Opens the browser file picker; resolves to undefined when cancelled. */
function chooseImageFile(): Promise<File | undefined> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/png,image/jpeg,image/webp,image/gif,image/bmp'
    input.style.display = 'none'
    document.body.appendChild(input)
    input.addEventListener('change', () => {
      const file = input.files?.[0]
      input.remove()
      resolve(file)
    })
    input.addEventListener('cancel', () => {
      input.remove()
      resolve(undefined)
    })
    input.click()
  })
}

/** Browser replacement for the Electron "select image" dialog. */
async function pickImageInBrowser(): Promise<unknown> {
  const file = await chooseImageFile()
  if (!file) return { success: false, error: 'Cancelled' }
  if (file.size > 4 * 1024 * 1024) return { success: false, error: 'Image must be smaller than 4 MB' }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

  try {
    const response = await fetch(UPLOAD_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-session-token': sessionToken() },
      body: JSON.stringify({ dataUrl, name: file.name })
    })
    return await response.json()
  } catch (err) {
    console.error('[ipc] upload failed:', err)
    return { success: false, error: 'Could not upload the image' }
  }
}

/**
 * Invoke a main-process handler and return the typed result.
 *
 * @example
 * const user = await api.invoke<User>('auth:login', username, password)
 */
export const api = {
  invoke: async <T>(channel: string, ...args: unknown[]): Promise<T> => {
    const bridge = getApi()
    if (bridge?.invoke) {
      return bridge.invoke(channel, ...args) as Promise<T>
    }
    if (channel === 'app:select-image') {
      return pickImageInBrowser() as Promise<T>
    }
    return rpc<T>(channel, args)
  },

  /**
   * Register a listener for events pushed from the main process.
   * Returns an unsubscribe function.
   */
  on: (channel: string, callback: (...args: unknown[]) => void): (() => void) => {
    const bridge = getApi()
    if (!bridge?.on) {
      return () => {}
    }
    bridge.on(channel, callback)
    return () => {
      bridge.off?.(channel, callback)
    }
  }
}
