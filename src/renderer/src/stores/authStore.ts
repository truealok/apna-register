/* ──────────────────────────────────────────────────────────────
   Apna Register – Auth Store  (Zustand)
   Manages authentication, session, and screen-lock state.
   ────────────────────────────────────────────────────────────── */

import { create } from 'zustand'
import type { User } from '../types'
import { api } from '../lib/ipc'

const SESSION_KEY = 'apna_register_session'

interface SessionUser {
  id: number
  username: string
  displayName: string
  role: string
  hasPin?: boolean
}

export interface AuthState {
  user: User | null
  isAuthenticated: boolean
  isLocked: boolean
  sessionToken: string | null

  login: (username: string, password: string) => Promise<boolean>
  register: (input: {
    username: string
    password: string
    displayName: string
  }) => Promise<{ success: boolean; error?: string }>
  logout: () => void
  lock: () => void
  unlockWithPin: (pin: string) => Promise<boolean>
  checkSession: () => Promise<void>
  setHasPin: (hasPin: boolean) => void
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isAuthenticated: false,
  isLocked: false,
  sessionToken: null,

  login: async (username: string, password: string): Promise<boolean> => {
    try {
      const result = await api.invoke<{
        success: boolean
        data?: {
          sessionToken: string
          user: SessionUser
        }
        error?: string
      }>('auth:login', { username, password })

      if (result?.success && result.data) {
        set({
          user: {
            id: result.data.user.id,
            username: result.data.user.username,
            displayName: result.data.user.displayName,
            role: result.data.user.role as 'owner' | 'manager',
            hasPin: !!result.data.user.hasPin,
            isActive: true,
            createdAt: '',
            updatedAt: '',
          },
          isAuthenticated: true,
          isLocked: false,
          sessionToken: result.data.sessionToken,
        })
        localStorage.setItem(SESSION_KEY, result.data.sessionToken)
        return true
      }
      return false
    } catch (err) {
      console.error('[authStore] login failed:', err)
      return false
    }
  },

  register: async ({ username, password, displayName }) => {
    try {
      const result = await api.invoke<{
        success: boolean
        data?: { sessionToken: string; user: SessionUser }
        error?: string
      }>('auth:register', { username, password, displayName })

      if (result?.success && result.data) {
        set({
          user: {
            id: result.data.user.id,
            username: result.data.user.username,
            displayName: result.data.user.displayName,
            role: result.data.user.role as 'owner' | 'manager',
            hasPin: !!result.data.user.hasPin,
            isActive: true,
            createdAt: '',
            updatedAt: ''
          },
          isAuthenticated: true,
          isLocked: false,
          sessionToken: result.data.sessionToken
        })
        localStorage.setItem(SESSION_KEY, result.data.sessionToken)
        return { success: true }
      }
      return { success: false, error: result?.error || 'Could not create the account' }
    } catch (err) {
      console.error('[authStore] register failed:', err)
      return { success: false, error: 'Could not create the account' }
    }
  },

  logout: () => {
    const token = get().sessionToken
    if (token) {
      api.invoke('auth:logout', token).catch(() => {})
    }
    localStorage.removeItem(SESSION_KEY)
    set({
      user: null,
      isAuthenticated: false,
      isLocked: false,
      sessionToken: null,
    })
  },

  lock: () => {
    if (get().isAuthenticated) {
      set({ isLocked: true })
    }
  },

  unlockWithPin: async (pin: string): Promise<boolean> => {
    try {
      const { user } = get()
      if (!user) return false

      const result = await api.invoke<{ success: boolean }>('auth:verify-pin', {
        userId: user.id,
        pin,
      })

      if (result?.success) {
        set({ isLocked: false })
        return true
      }
      return false
    } catch (err) {
      console.error('[authStore] PIN unlock failed:', err)
      return false
    }
  },

  checkSession: async () => {
    try {
      const savedToken = localStorage.getItem(SESSION_KEY)
      if (!savedToken) return

      const result = await api.invoke<{
        success: boolean
        data?: { user: SessionUser }
        error?: string
      }>('auth:verify-session', savedToken)

      if (result?.success && result.data) {
        set({
          user: {
            id: result.data.user.id,
            username: result.data.user.username,
            displayName: result.data.user.displayName,
            role: result.data.user.role as 'owner' | 'manager',
            hasPin: !!result.data.user.hasPin,
            isActive: true,
            createdAt: '',
            updatedAt: '',
          },
          isAuthenticated: true,
          isLocked: false,
          sessionToken: savedToken,
        })
      } else {
        localStorage.removeItem(SESSION_KEY)
      }
    } catch {
      // No valid session — stay logged out
    }
  },

  setHasPin: (hasPin: boolean) => {
    const user = get().user
    if (user) set({ user: { ...user, hasPin } })
  },
}))
