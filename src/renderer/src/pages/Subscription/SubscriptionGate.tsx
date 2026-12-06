import { useEffect, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Upload
} from 'lucide-react'
import { useAuthStore } from '../../stores/authStore'
import { useSubscriptionStore } from '../../stores/subscriptionStore'
import { api } from '../../lib/ipc'
import { buildUpiUri, makeUpiQrDataUrl } from '../../lib/upiQr'
import styles from './SubscriptionGate.module.css'

const money = (value: number): string => `₹${Number(value || 0).toLocaleString('en-IN')}`

/**
 * Full-screen paywall. Shown after login whenever the shop has no active
 * subscription: the customer scans the QR, submits the UPI reference and
 * waits for approval, after which the app opens normally.
 */
export default function SubscriptionGate() {
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)
  const snapshot = useSubscriptionStore((s) => s.snapshot)
  const load = useSubscriptionStore((s) => s.load)

  const [planId, setPlanId] = useState<number | null>(null)
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [showProvider, setShowProvider] = useState(false)
  const [upiInput, setUpiInput] = useState('')
  const [generatedQr, setGeneratedQr] = useState('')
  const [uploadedQr, setUploadedQr] = useState('')
  const [uploadedQrPath, setUploadedQrPath] = useState('')

  const plans = snapshot?.plans ?? []

  useEffect(() => {
    if (planId === null && plans.length > 0) setPlanId(plans[0].id)
  }, [plans, planId])

  useEffect(() => {
    setUpiInput(snapshot?.payment.upiId ?? '')
  }, [snapshot?.payment.upiId])

  const selected = plans.find((p) => p.id === planId) ?? plans[0] ?? null
  const upiId = snapshot?.payment.upiId ?? ''
  const payeeName = snapshot?.payment.payeeName ?? ''
  const planAmount = selected?.amount ?? 0
  const planName = selected?.name ?? ''

  // Draw a scannable UPI QR for the chosen plan whenever a UPI ID is configured.
  useEffect(() => {
    if (!upiId || !planName) {
      setGeneratedQr('')
      return
    }
    let cancelled = false
    makeUpiQrDataUrl(
      buildUpiUri({
        upiId,
        payeeName,
        amount: planAmount,
        note: `Apna Register ${planName}`
      })
    ).then((dataUrl) => {
      if (!cancelled) setGeneratedQr(dataUrl)
    })
    return () => {
      cancelled = true
    }
  }, [upiId, payeeName, planAmount, planName])

  // Poll while the paywall is open so an approved payment unlocks it by itself.
  useEffect(() => {
    if (!snapshot || !snapshot.enabled || snapshot.active) return
    const timer = window.setInterval(() => load(user?.id), 15000)
    return () => window.clearInterval(timer)
  }, [snapshot?.enabled, snapshot?.active, user?.id, load])

  // Load an uploaded QR image as a data URL: file:// images are blocked while
  // the renderer runs on http://localhost in development.
  useEffect(() => {
    const storedPath = snapshot?.payment.qrPath ?? ''
    setUploadedQrPath(storedPath)
    if (!storedPath) {
      setUploadedQr('')
      return
    }
    let cancelled = false
    api.invoke<any>('app:read-image', storedPath).then((result) => {
      if (cancelled) return
      setUploadedQr(result?.success && result.data?.dataUrl ? result.data.dataUrl : '')
    })
    return () => {
      cancelled = true
    }
  }, [snapshot?.payment.qrPath])

  if (!snapshot) return null

  const pending = snapshot.pending
  // An uploaded QR image wins; otherwise the generated UPI QR is used.
  const qrSrc = uploadedQr || generatedQr

  const fail = (message: string): void => {
    setError(message)
    setNotice('')
  }

  const submitPayment = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    if (!selected) return fail('No subscription plan is available yet.')
    if (reference.trim().length < 4) return fail('Enter the UPI transaction reference from your payment.')
    setBusy(true)
    setError('')
    const result = await api.invoke<any>('subscription:request', {
      planId: selected.id,
      paymentRef: reference.trim(),
      note: note.trim() || null,
      userId: user?.id
    })
    setBusy(false)
    if (!result?.success) return fail(result?.error || 'Could not submit the payment')
    setReference('')
    setNote('')
    setNotice('Payment submitted. Access unlocks as soon as it is approved.')
    await load(user?.id)
  }

  const approve = async (id: number): Promise<void> => {
    setBusy(true)
    const result = await api.invoke<any>('subscription:approve', { id, userId: user?.id })
    setBusy(false)
    if (!result?.success) return fail(result?.error || 'Could not approve the payment')
    setNotice('Subscription activated.')
    await load(user?.id)
  }

  const reject = async (id: number): Promise<void> => {
    setBusy(true)
    const result = await api.invoke<any>('subscription:reject', { id, userId: user?.id })
    setBusy(false)
    if (!result?.success) return fail(result?.error || 'Could not reject the payment')
    setNotice('Payment request rejected.')
    await load(user?.id)
  }

  const saveUpi = async (): Promise<void> => {
    setBusy(true)
    const result = await api.invoke<any>('subscription:set-payment', {
      upiId: upiInput,
      userId: user?.id
    })
    setBusy(false)
    if (!result?.success) return fail(result?.error || 'Could not save the UPI ID')
    setNotice('UPI ID saved.')
    await load(user?.id)
  }

  const pickQr = async (): Promise<void> => {
    const picked = await api.invoke<any>('app:select-image')
    if (!picked?.success || !picked.data?.filePath) return
    setBusy(true)
    const result = await api.invoke<any>('subscription:set-payment', {
      qrPath: picked.data.filePath,
      userId: user?.id
    })
    setBusy(false)
    if (!result?.success) return fail(result?.error || 'Could not save the QR image')
    setNotice('Payment QR updated.')
    await load(user?.id)
  }

  const activateNow = async (): Promise<void> => {
    if (!selected) return
    setBusy(true)
    const result = await api.invoke<any>('subscription:activate', { planId: selected.id, userId: user?.id })
    setBusy(false)
    if (!result?.success) return fail(result?.error || 'Could not activate the plan')
    setNotice(`${selected.name} activated.`)
    await load(user?.id)
  }

  return (
    <div className={styles.page}>
      <div className={styles.shell}>
        <header className={styles.header}>
          <div className={styles.brand}>
            <div className={styles.brandMark}>AR</div>
            <div>
              <div className={styles.brandName}>Apna Register</div>
              <div className={styles.brandSub}>Subscription &amp; activation</div>
            </div>
          </div>
          <div className={styles.account}>
            <span className={styles.accountName}>
              {user?.displayName || user?.username}
              <span className={styles.accountRole}>{user?.role}</span>
            </span>
            <button className="btn btn-ghost btn-sm" onClick={() => logout()}>
              <LogOut size={14} /> Sign out
            </button>
          </div>
        </header>

        <div className={styles.statusBar}>
          <Clock size={16} />
          <span>
            {pending
              ? 'Your payment is awaiting approval. This screen unlocks automatically once it is approved.'
              : 'Your subscription is not active on this account. Complete the payment below to unlock billing, inventory and reports.'}
          </span>
        </div>

        <div className={styles.grid}>
          <div className={styles.column}>
            <section className={styles.card}>
              <h2 className={styles.cardTitle}>1. Choose a plan</h2>
              <div className={styles.plans}>
                {plans.map((plan) => (
                  <button
                    key={plan.id}
                    type="button"
                    className={`${styles.plan} ${selected?.id === plan.id ? styles.planActive : ''}`}
                    onClick={() => setPlanId(plan.id)}
                  >
                    <span className={styles.planName}>{plan.name}</span>
                    <span className={styles.planPrice}>{money(plan.amount)}</span>
                    <span className={styles.planMeta}>
                      {plan.durationDays} days{plan.description ? ` · ${plan.description}` : ''}
                    </span>
                  </button>
                ))}
                {plans.length === 0 && (
                  <p className={styles.muted}>No plans are published yet. Please contact your service provider.</p>
                )}
              </div>
            </section>

            <section className={styles.card}>
              <h2 className={styles.cardTitle}>2. Pay by scanning the QR</h2>
              <div className={styles.payRow}>
                <div className={styles.qrBox}>
                  {qrSrc ? (
                    <img
                      src={qrSrc}
                      alt="UPI payment QR code"
                      className={styles.qrImage}
                      onError={() => (uploadedQrPath ? setUploadedQr('') : setGeneratedQr(''))}
                    />
                  ) : (
                    <div className={styles.qrEmpty}>
                      <QrCode size={28} />
                      <span>
                        {snapshot.canManage
                          ? 'Add your UPI ID to show the payment QR'
                          : 'Payment QR will appear here once it is set up'}
                      </span>
                    </div>
                  )}
                </div>
                <div className={styles.payInfo}>
                  <div className={styles.payAmount}>{selected ? money(selected.amount) : '—'}</div>
                  <dl className={styles.details}>
                    {snapshot.payment.upiId && (
                      <>
                        <dt>UPI ID</dt>
                        <dd>{snapshot.payment.upiId}</dd>
                      </>
                    )}
                    {snapshot.payment.payeeName && (
                      <>
                        <dt>Pay to</dt>
                        <dd>{snapshot.payment.payeeName}</dd>
                      </>
                    )}
                    {snapshot.payment.contact && (
                      <>
                        <dt>Support</dt>
                        <dd>{snapshot.payment.contact}</dd>
                      </>
                    )}
                  </dl>
                  <p className={styles.note}>
                    {snapshot.payment.note ||
                      'Scan the QR with any UPI app, pay the plan amount, then submit your transaction reference below.'}
                  </p>
                  {!qrSrc && snapshot.canManage && (
                    <div className={styles.inlineSetup}>
                      <label className={styles.label}>Your UPI ID (shown as a scanable QR)</label>
                      <div className={styles.setupRow}>
                        <input
                          className={styles.input}
                          value={upiInput}
                          onChange={(e) => setUpiInput(e.target.value)}
                          placeholder="yourshop@okhdfcbank"
                        />
                        <button className="btn btn-primary btn-sm" onClick={saveUpi} disabled={busy}>
                          Show QR
                        </button>
                      </div>
                      <div className={styles.setupRow}>
                        <button className="btn btn-ghost btn-sm" onClick={pickQr} disabled={busy}>
                          <Upload size={14} /> Or use a QR image
                        </button>
                        {uploadedQrPath && !uploadedQr && (
                          <span className={styles.warnText}>Saved image could not be read</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </section>

            <section className={styles.card}>
              <h2 className={styles.cardTitle}>3. Submit your payment reference</h2>
              {pending ? (
                <div className={styles.pendingBox}>
                  <CheckCircle2 size={18} />
                  <div>
                    <div className={styles.pendingTitle}>Awaiting approval</div>
                    <div className={styles.pendingText}>
                      {pending.planName} · {money(pending.amount)} · ref {pending.paymentRef}
                      {pending.requestedBy ? ` · requested by ${pending.requestedBy}` : ''}
                    </div>
                  </div>
                </div>
              ) : (
                <form className={styles.form} onSubmit={submitPayment}>
                  <div className={styles.field}>
                    <label className={styles.label}>UPI / transaction reference</label>
                    <input
                      className={styles.input}
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                      placeholder="e.g. 4308192210345"
                    />
                  </div>
                  <div className={styles.field}>
                    <label className={styles.label}>Note (optional)</label>
                    <input
                      className={styles.input}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Paying from my phone…"
                    />
                  </div>
                  <button className="btn btn-primary" type="submit" disabled={busy}>
                    {busy ? <Loader2 size={16} className="spin" /> : <ShieldCheck size={16} />} Submit for approval
                  </button>
                </form>
              )}
              {error && (
                <div className={styles.error}>
                  <AlertCircle size={16} /> {error}
                </div>
              )}
              {notice && (
                <div className={styles.success}>
                  <CheckCircle2 size={16} /> {notice}
                </div>
              )}
            </section>
          </div>

          <aside className={styles.column}>
            {snapshot.canManage && (
              <section className={styles.card}>
                <div className={styles.cardHead}>
                  <h2 className={styles.cardTitle}>Provider console</h2>
                  <button className="btn btn-ghost btn-sm" onClick={() => setShowProvider((v) => !v)}>
                    {showProvider ? 'Hide' : 'Open'}
                  </button>
                </div>
                {showProvider && (
                  <div className={styles.provider}>
                    {pending ? (
                      <>
                        <p className={styles.providerText}>
                          {pending.requestedBy || 'A user'} paid {money(pending.amount)} for {pending.planName}
                          {pending.paymentRef ? ` (ref ${pending.paymentRef})` : ''}.
                        </p>
                        <div className={styles.providerActions}>
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => approve(pending.id)}
                            disabled={busy}
                          >
                            <CheckCircle2 size={14} /> Approve
                          </button>
                          <button
                            className="btn btn-danger btn-sm"
                            onClick={() => reject(pending.id)}
                            disabled={busy}
                          >
                            Reject
                          </button>
                        </div>
                      </>
                    ) : (
                      <p className={styles.providerText}>No payment is waiting for approval.</p>
                    )}
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={activateNow}
                      disabled={busy || !selected}
                    >
                      <RefreshCw size={14} /> Activate {selected ? selected.name : 'plan'} now
                    </button>

                    <div className={styles.providerSetup}>
                      <label className={styles.label}>UPI ID for subscription payments</label>
                      <div className={styles.setupRow}>
                        <input
                          className={styles.input}
                          value={upiInput}
                          onChange={(e) => setUpiInput(e.target.value)}
                          placeholder="yourshop@okhdfcbank"
                        />
                        <button className="btn btn-secondary btn-sm" onClick={saveUpi} disabled={busy}>
                          Save
                        </button>
                      </div>
                      <div className={styles.setupRow}>
                        <button className="btn btn-ghost btn-sm" onClick={pickQr} disabled={busy}>
                          <Upload size={14} /> {snapshot.payment.qrPath ? 'Change payment QR' : 'Choose payment QR'}
                        </button>
                        <span className={snapshot.payment.qrPath ? styles.okText : styles.warnText}>
                          {snapshot.payment.qrPath ? 'QR image set' : 'No QR image yet'}
                        </span>
                      </div>
                    </div>

                    <p className={styles.providerHint}>
                      Use the button above once you have verified the payment outside the app. Plans and the full
                      history are managed in Settings → Subscription.
                    </p>
                  </div>
                )}
              </section>
            )}

            <section className={styles.card}>
              <h2 className={styles.cardTitle}>What you get</h2>
              <ul className={styles.features}>
                <li>GST billing with print-ready invoices</li>
                <li>Inventory, stock movements and low-stock alerts</li>
                <li>Customer udhaar and supplier ledgers</li>
                <li>Purchases, expenses, returns and reports</li>
              </ul>
            </section>
          </aside>
        </div>
      </div>
    </div>
  )
}
