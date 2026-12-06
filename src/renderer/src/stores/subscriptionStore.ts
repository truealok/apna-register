/* ──────────────────────────────────────────────────────────────
   Apna Register – Subscription Store  (Zustand)
   Holds the signed-in account's subscription state: is access granted, which
   plans exist, and how the customer pays (QR / UPI details).
   ────────────────────────────────────────────────────────────── */

import { create } from 'zustand'
import { api } from '../lib/ipc'

export interface SubscriptionPlan {
  id: number
  code: string
  name: string
  amount: number
  durationDays: number
  description?: string
}

export interface SubscriptionPaymentInfo {
  upiId: string
  payeeName: string
  contact: string
  note: string
  qrPath: string
  shopName: string
}

export interface SubscriptionSnapshot {
  enabled: boolean
  active: boolean
  current: {
    id: number
    planName: string
    amount: number
    startedAt: string | null
    expiresAt: string
    daysLeft: number
  } | null
  pending: {
    id: number
    planName: string
    amount: number
    durationDays: number
    paymentRef: string | null
    note: string | null
    requestedBy?: string
    createdAt: string
  } | null
  plans: SubscriptionPlan[]
  payment: SubscriptionPaymentInfo
  canManage: boolean
  history: Array<Record<string, unknown>>
}

/** Used when the backend cannot be reached — fail open so the app still opens. */
const FALLBACK: SubscriptionSnapshot = {
  enabled: false,
  active: true,
  current: null,
  pending: null,
  plans: [],
  payment: { upiId: '', payeeName: '', contact: '', note: '', qrPath: '', shopName: '' },
  canManage: false,
  history: [],
}

interface SubscriptionState {
  snapshot: SubscriptionSnapshot | null
  /** The account whose subscription state the snapshot describes. */
  forUserId: number | null
  loading: boolean
  load: (userId?: number) => Promise<void>
  reset: () => void
}

export const useSubscriptionStore = create<SubscriptionState>((set, get) => ({
  snapshot: null,
  forUserId: null,
  loading: false,

  load: async (userId?: number) => {
    // A different account must never inherit the previous account's snapshot.
    const changed = (userId ?? null) !== get().forUserId
    set({ loading: true, forUserId: userId ?? null, ...(changed ? { snapshot: null } : {}) })
    try {
      const result = await api.invoke<{ success: boolean; data?: SubscriptionSnapshot }>(
        'subscription:status',
        { userId }
      )
      set({
        snapshot: result?.success && result.data ? result.data : FALLBACK,
        loading: false,
      })
    } catch (err) {
      console.error('[subscriptionStore] load failed:', err)
      set({ snapshot: FALLBACK, loading: false })
    }
  },

  reset: () => set({ snapshot: null, forUserId: null, loading: false })
}))
