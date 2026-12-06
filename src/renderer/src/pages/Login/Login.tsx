import { useEffect, useState } from 'react'
import { User, Lock, Eye, EyeOff, Loader2, QrCode, X, UserPlus } from 'lucide-react'
import { useAuthStore } from '../../stores/authStore'
import { api } from '../../lib/ipc'
import { buildUpiUri, makeUpiQrDataUrl } from '../../lib/upiQr'
import styles from './Login.module.css'

export default function Login() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [shake, setShake] = useState(false)
  const [showPlans, setShowPlans] = useState(false)
  const [info, setInfo] = useState<any>(null)
  const [infoLoading, setInfoLoading] = useState(false)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [uploadedQr, setUploadedQr] = useState('')
  const [showRegister, setShowRegister] = useState(false)
  const [regName, setRegName] = useState('')
  const [regUsername, setRegUsername] = useState('')
  const [regPassword, setRegPassword] = useState('')
  const [regConfirm, setRegConfirm] = useState('')
  const [regError, setRegError] = useState('')
  const [regLoading, setRegLoading] = useState(false)
  const login = useAuthStore((s) => s.login)
  const register = useAuthStore((s) => s.register)

  const publicUpiId: string = info?.payment?.upiId || ''
  const publicPayee: string = info?.payment?.payeeName || ''

  // Render the payment QR from the shop's UPI ID so no image upload is needed.
  useEffect(() => {
    if (!publicUpiId) {
      setQrDataUrl('')
      return
    }
    let cancelled = false
    makeUpiQrDataUrl(buildUpiUri({ upiId: publicUpiId, payeeName: publicPayee })).then((dataUrl) => {
      if (!cancelled) setQrDataUrl(dataUrl)
    })
    return () => {
      cancelled = true
    }
  }, [publicUpiId, publicPayee])

  // A QR image saved in Settings is read through IPC, because file:// images
  // are blocked while the renderer runs on http://localhost in development.
  const storedQrPath: string = info?.payment?.qrPath || ''
  useEffect(() => {
    if (!storedQrPath) {
      setUploadedQr('')
      return
    }
    let cancelled = false
    api.invoke<any>('app:read-image', storedQrPath).then((result) => {
      if (cancelled) return
      setUploadedQr(result?.success && result.data?.dataUrl ? result.data.dataUrl : '')
    })
    return () => {
      cancelled = true
    }
  }, [storedQrPath])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!username.trim() || !password.trim()) {
      setError('Please enter both username and password')
      triggerShake()
      return
    }

    setLoading(true)
    setError('')

    try {
      const success = await login(username, password)
      if (!success) {
        setError('Invalid username or password')
        triggerShake()
      }
    } catch {
      setError('An unexpected error occurred')
      triggerShake()
    } finally {
      setLoading(false)
    }
  }

  const triggerShake = () => {
    setShake(true)
    setTimeout(() => setShake(false), 600)
  }

  const openPlans = async () => {
    setShowPlans(true)
    if (info) return
    setInfoLoading(true)
    const result = await api.invoke<any>('subscription:status')
    if (result?.success) setInfo(result.data)
    setInfoLoading(false)
  }

  const openRegister = () => {
    setRegName('')
    setRegUsername('')
    setRegPassword('')
    setRegConfirm('')
    setRegError('')
    setShowRegister(true)
  }

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    const username = regUsername.trim()
    if (!username || !regPassword) {
      setRegError('Enter a username and a password')
      return
    }
    if (regPassword.length < 6) {
      setRegError('Password must be at least 6 characters')
      return
    }
    if (regPassword !== regConfirm) {
      setRegError('The two passwords do not match')
      return
    }

    setRegLoading(true)
    setRegError('')
    const result = await register({
      username,
      password: regPassword,
      displayName: regName.trim() || username
    })
    setRegLoading(false)
    if (!result.success) {
      setRegError(result.error || 'Could not create the account')
      return
    }
    // The auth store signs the new account in; the app moves past this screen.
    setShowRegister(false)
  }

  const qrSrc = uploadedQr || qrDataUrl

  return (
    <div className={styles.container}>
      <form
        className={`${styles.card} ${shake ? styles.shake : ''}`}
        onSubmit={handleSubmit}
      >
        {/* Logo */}
        <div className={styles.logoSection}>
          <div className={styles.logoMark}>AR</div>
          <h1 className={styles.logo}>Apna Register</h1>
          <p className={styles.tagline}>Billing &amp; stock management for your shop</p>
        </div>

        {/* Username */}
        <div className={styles.inputGroup}>
          <User size={18} className={styles.inputIcon} />
          <input
            type="text"
            className={styles.input}
            placeholder="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoFocus
            disabled={loading}
          />
        </div>

        {/* Password */}
        <div className={styles.inputGroup}>
          <Lock size={18} className={styles.inputIcon} />
          <input
            type={showPassword ? 'text' : 'password'}
            className={styles.input}
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={loading}
          />
          <button
            type="button"
            className={styles.eyeBtn}
            onClick={() => setShowPassword(!showPassword)}
            tabIndex={-1}
          >
            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>

        {/* Error */}
        {error && <p className={styles.error}>{error}</p>}

        {/* Submit */}
        <button type="submit" className={styles.loginBtn} disabled={loading}>
          {loading ? (
            <Loader2 size={20} className={styles.spinner} />
          ) : (
            'Login'
          )}
        </button>

        {/* New account registration */}
        <button type="button" className={styles.registerBtn} onClick={openRegister}>
          <UserPlus size={16} /> Create a new account
        </button>

        {/* Subscription entry point for new shops */}
        <button type="button" className={styles.subscribeBtn} onClick={openPlans}>
          <QrCode size={15} /> New here? View plans &amp; pay
        </button>

        {/* Footer */}
        <p className={styles.footer}>Secure · Fast · Reliable</p>
        <p className={styles.hint}>Default: owner / khata@123</p>
      </form>

      {showRegister && (
        <div className="modal-overlay" onClick={() => !regLoading && setShowRegister(false)}>
          <form
            className={`modal ${styles.registerCard}`}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleRegister}
          >
            <div className="modal-header">
              <h2 className="modal-title">Create your account</h2>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setShowRegister(false)}
                disabled={regLoading}
              >
                <X size={18} />
              </button>
            </div>

            <p className={styles.registerIntro}>
              Register to use Apna Register on this shop. You will be signed in right away — if your
              subscription is not active yet, you can pay for a plan on the next screen.
            </p>

            <div className={styles.inputGroup}>
              <User size={18} className={styles.inputIcon} />
              <input
                type="text"
                className={styles.input}
                placeholder="Your name (optional)"
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                disabled={regLoading}
                autoFocus
              />
            </div>

            <div className={styles.inputGroup}>
              <User size={18} className={styles.inputIcon} />
              <input
                type="text"
                className={styles.input}
                placeholder="Username"
                value={regUsername}
                onChange={(e) => setRegUsername(e.target.value)}
                disabled={regLoading}
                autoComplete="username"
              />
            </div>

            <div className={styles.inputGroup}>
              <Lock size={18} className={styles.inputIcon} />
              <input
                type="password"
                className={styles.input}
                placeholder="Password (minimum 6 characters)"
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                disabled={regLoading}
                autoComplete="new-password"
              />
            </div>

            <div className={styles.inputGroup}>
              <Lock size={18} className={styles.inputIcon} />
              <input
                type="password"
                className={styles.input}
                placeholder="Confirm password"
                value={regConfirm}
                onChange={(e) => setRegConfirm(e.target.value)}
                disabled={regLoading}
                autoComplete="new-password"
              />
            </div>

            {regError && <p className={styles.error}>{regError}</p>}

            <button type="submit" className={styles.loginBtn} disabled={regLoading}>
              {regLoading ? <Loader2 size={20} className={styles.spinner} /> : 'Register'}
            </button>

            <button
              type="button"
              className={styles.registerCancel}
              onClick={() => setShowRegister(false)}
              disabled={regLoading}
            >
              Cancel
            </button>
          </form>
        </div>
      )}

      {showPlans && (
        <div className="modal-overlay" onClick={() => setShowPlans(false)}>
          <div className="modal" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Subscribe to Apna Register</h2>
              <button className="btn-icon" onClick={() => setShowPlans(false)}>
                <X size={18} />
              </button>
            </div>
            {infoLoading ? (
              <div style={{ padding: 32, textAlign: 'center' }}>
                <Loader2 size={20} className="spin" />
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <p style={{ fontSize: 'var(--text-sm)', color: 'var(--fg-secondary)', lineHeight: 1.5 }}>
                  {info?.enabled
                    ? 'Scan the QR and pay for a plan, then sign in and submit your transaction reference. The account unlocks as soon as the payment is approved.'
                    : 'Subscriptions are currently disabled. Sign in to use Apna Register.'}
                </p>
                <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                  {qrSrc && (
                    <img
                      src={qrSrc}
                      alt="UPI QR code"
                      style={{
                        width: 140,
                        height: 140,
                        objectFit: 'contain',
                        background: '#fff',
                        padding: 6,
                        border: '1px solid var(--border-default)',
                        borderRadius: 'var(--radius-md)'
                      }}
                    />
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 'var(--text-sm)' }}>
                    {info?.payment?.upiId && (
                      <div>
                        <strong>UPI:</strong> {info.payment.upiId}
                      </div>
                    )}
                    {info?.payment?.payeeName && (
                      <div>
                        <strong>Pay to:</strong> {info.payment.payeeName}
                      </div>
                    )}
                    {info?.payment?.contact && (
                      <div>
                        <strong>Support:</strong> {info.payment.contact}
                      </div>
                    )}
                    <span style={{ fontSize: 'var(--text-xs)', color: 'var(--fg-muted)' }}>
                      Already subscribed? Just log in below.
                    </span>
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {(info?.plans ?? []).map((plan: any) => (
                    <div
                      key={plan.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12,
                        padding: '10px 12px',
                        border: '1px solid var(--border-default)',
                        borderRadius: 'var(--radius-md)'
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>{plan.name}</div>
                        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--fg-tertiary)' }}>
                          {plan.durationDays} days{plan.description ? ` · ${plan.description}` : ''}
                        </div>
                      </div>
                      <div style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                        ₹{Number(plan.amount).toLocaleString('en-IN')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
