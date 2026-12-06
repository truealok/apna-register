/**
 * Apna Register – UPI QR helpers
 *
 * Builds a standard UPI payment link and renders it as a scannable QR
 * data URL, so the paywall never depends on an uploaded image.
 */

import * as QRCode from 'qrcode'

export interface UpiPaymentDetails {
  upiId: string
  payeeName?: string
  amount?: number
  note?: string
}

/** Builds a `upi://pay?...` deep link that every UPI app understands. */
export function buildUpiUri({ upiId, payeeName, amount, note }: UpiPaymentDetails): string {
  if (!upiId) return ''
  const parts = [`pa=${encodeURIComponent(upiId)}`]
  if (payeeName) parts.push(`pn=${encodeURIComponent(payeeName)}`)
  if (typeof amount === 'number' && amount > 0) parts.push(`am=${amount.toFixed(2)}`)
  parts.push('cu=INR')
  if (note) parts.push(`tn=${encodeURIComponent(note)}`)
  return `upi://pay?${parts.join('&')}`
}

/** Renders the QR for a payment link, returning '' when there is nothing to draw. */
export async function makeUpiQrDataUrl(uri: string): Promise<string> {
  if (!uri) return ''
  try {
    return await QRCode.toDataURL(uri, {
      margin: 1,
      width: 320,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' }
    })
  } catch (err) {
    console.error('[upiQr] could not render QR:', err)
    return ''
  }
}
