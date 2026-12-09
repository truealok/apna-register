/**
 * Apna Register – web server for a VPS (Hostinger / CloudPanel)
 *
 * Serves the built React app from `out/renderer` and answers data calls on
 * `POST /api/rpc` with the *same* handlers the Electron app uses. The database
 * stays SQLite (better-sqlite3) and lives in `APNA_DATA_DIR` (default `./data`).
 *
 * Start:  node dist-server/index.js
 * Env:    PORT (default 3000), HOST (default 127.0.0.1), APNA_DATA_DIR
 */

import http from 'http'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'

import { getDatabase, closeDatabase } from '../src/main/database/connection'
import { runMigrations } from '../src/main/database/migrate'
import { seedDatabase } from '../src/main/database/seed'
import { registerIpcHandlers } from '../src/main/ipc'
import { getIpcHandlers, getDataDir } from './electron-shim'

const PORT = Number(process.env.PORT || 3000)
const HOST = process.env.HOST || '127.0.0.1'
const RENDERER_DIR = path.resolve(process.env.RENDERER_DIR || path.join(process.cwd(), 'out/renderer'))
const DATA_DIR = getDataDir()
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads')
const MAX_BODY_BYTES = 6 * 1024 * 1024

/** Channels that work without a signed-in session. */
const PUBLIC_CHANNELS = new Set([
  'auth:login',
  'auth:register',
  'auth:verify-session',
  'auth:logout',
  'subscription:status'
])

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8'
}

const IMAGE_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/bmp': '.bmp'
}

// ── Database ────────────────────────────────────────────────────────

fs.mkdirSync(UPLOAD_DIR, { recursive: true })

const db = getDatabase()
runMigrations(db)
seedDatabase(db)
registerIpcHandlers(db)

const handlers = getIpcHandlers()

// ── Helpers ─────────────────────────────────────────────────────────

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload ?? null)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store'
  })
  res.end(body)
}

async function readJson(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request is too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (chunks.length === 0) return resolve({})
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(new Error('Invalid JSON'))
      }
    })
    req.on('error', reject)
  })
}

/** Resolves the signed-in account for a session token, or null. */
async function sessionUser(token: string): Promise<{ id: number; role: string } | null> {
  if (!token) return null
  const verify = handlers.get('auth:verify-session')
  if (!verify) return null
  const result = (await verify(null, token)) as any
  if (!result?.success || !result.data?.user) return null
  return { id: result.data.user.id, role: result.data.user.role }
}

// ── Routes ──────────────────────────────────────────────────────────

async function handleRpc(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  let body: any
  try {
    body = await readJson(req)
  } catch (err: any) {
    return sendJson(res, 400, { success: false, error: err?.message || 'Invalid request' })
  }

  const channel = String(body?.channel || '')
  const handler = handlers.get(channel)
  if (!handler) return sendJson(res, 404, { success: false, error: `Unknown action "${channel}"` })

  const token = String(req.headers['x-session-token'] || body?.token || '')
  const user = PUBLIC_CHANNELS.has(channel) ? null : await sessionUser(token)
  const signedIn = await sessionUser(token)

  if (!PUBLIC_CHANNELS.has(channel) && !user) {
    return sendJson(res, 401, { success: false, error: 'Please sign in again' })
  }

  const args: unknown[] = Array.isArray(body?.args) ? [...body.args] : []
  const first = args[0]
  if (signedIn && first && typeof first === 'object' && !Array.isArray(first)) {
    // The session decides who the caller is; a client cannot claim another id.
    args[0] = { ...(first as Record<string, unknown>), userId: signedIn.id }
  } else if (!signedIn && first && typeof first === 'object' && !Array.isArray(first)) {
    args[0] = { ...(first as Record<string, unknown>), userId: undefined }
  }

  try {
    const result = await handler(null, ...args)
    sendJson(res, 200, result ?? { success: true })
  } catch (err) {
    console.error(`[Server] ${channel} failed:`, err)
    sendJson(res, 500, { success: false, error: 'The server could not complete that action' })
  }
}

async function handleUpload(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  let body: any
  try {
    body = await readJson(req)
  } catch (err: any) {
    return sendJson(res, 400, { success: false, error: err?.message || 'Invalid upload' })
  }

  const dataUrl = String(body?.dataUrl || '')
  const match = /^data:(image\/(?:png|jpeg|webp|gif|bmp));base64,(.+)$/i.exec(dataUrl)
  if (!match) return sendJson(res, 400, { success: false, error: 'Only PNG, JPG, WEBP, GIF or BMP images are allowed' })

  const buffer = Buffer.from(match[2], 'base64')
  if (buffer.length === 0 || buffer.length > 4 * 1024 * 1024) {
    return sendJson(res, 400, { success: false, error: 'Image must be smaller than 4 MB' })
  }

  const fileName = `${crypto.randomBytes(12).toString('hex')}${IMAGE_EXT[match[1].toLowerCase()]}`
  const filePath = path.join(UPLOAD_DIR, fileName)
  await fs.promises.writeFile(filePath, buffer)
  sendJson(res, 200, { success: true, data: { filePath } })
}

/** Serves a stored image. Only files inside the data folder are readable. */
async function handleImage(url: URL, res: http.ServerResponse): Promise<void> {
  const requested = url.searchParams.get('path') || ''
  if (!requested) return sendJson(res, 400, { success: false, error: 'No image path' })

  const resolved = path.resolve(requested)
  const root = path.resolve(DATA_DIR)
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    return sendJson(res, 403, { success: false, error: 'Not allowed' })
  }

  try {
    const file = await fs.promises.readFile(resolved)
    res.writeHead(200, {
      'content-type': MIME[path.extname(resolved).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'private, max-age=300'
    })
    res.end(file)
  } catch {
    sendJson(res, 404, { success: false, error: 'Image not found' })
  }
}

async function serveStatic(url: URL, res: http.ServerResponse): Promise<void> {
  const cleanPath = decodeURIComponent(url.pathname)
  const target = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '')
  const filePath = path.resolve(RENDERER_DIR, target)

  if (!filePath.startsWith(path.resolve(RENDERER_DIR) + path.sep) && filePath !== path.resolve(RENDERER_DIR, 'index.html')) {
    return sendJson(res, 403, { success: false, error: 'Not allowed' })
  }

  const send = async (file: string): Promise<boolean> => {
    try {
      const data = await fs.promises.readFile(file)
      const ext = path.extname(file).toLowerCase()
      const immutable = file.includes(`${path.sep}assets${path.sep}`)
      res.writeHead(200, {
        'content-type': MIME[ext] || 'application/octet-stream',
        'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache'
      })
      res.end(data)
      return true
    } catch {
      return false
    }
  }

  if (await send(filePath)) return
  // Single-page app: every unknown path returns index.html.
  if (await send(path.resolve(RENDERER_DIR, 'index.html'))) return
  sendJson(res, 404, { success: false, error: 'Not found' })
}

// ── Server ──────────────────────────────────────────────────────────

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)

  if (url.pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, database: db.name ?? '', uptime: Math.round(process.uptime()) })
  }
  if (url.pathname === '/api/rpc') {
    if (req.method !== 'POST') return sendJson(res, 405, { success: false, error: 'Use POST' })
    return void handleRpc(req, res)
  }
  if (url.pathname === '/api/upload') {
    if (req.method !== 'POST') return sendJson(res, 405, { success: false, error: 'Use POST' })
    return void handleUpload(req, res)
  }
  if (url.pathname === '/api/image') {
    return void handleImage(url, res)
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJson(res, 405, { success: false, error: 'Use GET' })
  }
  return void serveStatic(url, res)
})

server.listen(PORT, HOST, () => {
  console.log(`[Server] Apna Register is running on http://${HOST}:${PORT}`)
  console.log(`[Server] Data folder: ${DATA_DIR}`)
  console.log(`[Server] Renderer:    ${RENDERER_DIR}`)
})

function shutdown(signal: string): void {
  console.log(`[Server] ${signal} received — closing…`)
  server.close(() => {
    closeDatabase()
    process.exit(0)
  })
  setTimeout(() => process.exit(0), 5000).unref()
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
