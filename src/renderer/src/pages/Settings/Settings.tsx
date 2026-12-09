import { useState, useEffect } from 'react'
import { Settings2, Save, Loader2, Plus, Edit2, Trash2, X, Shield, Store, Users, FileText, Upload, CreditCard, CheckCircle2 } from 'lucide-react'
import { api, isDesktop } from '../../lib/ipc'
import { useAuthStore } from '../../stores/authStore'
import { useSubscriptionStore } from '../../stores/subscriptionStore'

export default function SettingsPage() {
  const user = useAuthStore((s) => s.user)
  const setHasPin = useAuthStore((s) => s.setHasPin)
  const [tab, setTab] = useState<'shop' | 'billing' | 'subscription' | 'users' | 'security' | 'audit'>('shop')
  const [pinValue, setPinValue] = useState('')
  const [settings, setSettings] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [users, setUsers] = useState<any[]>([])
  const [showUserModal, setShowUserModal] = useState(false)
  const [editUserId, setEditUserId] = useState<number | null>(null)
  const [userForm, setUserForm] = useState({ username: '', displayName: '', password: '', pin: '', role: 'manager' })
  const [audit, setAudit] = useState<any[]>([])
  const [auditLoading, setAuditLoading] = useState(false)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const subscription = useSubscriptionStore((s) => s.snapshot)
  const loadSubscription = useSubscriptionStore((s) => s.load)
  const [manualPlanId, setManualPlanId] = useState('')

  const loadSettings = async () => {
    setLoading(true)
    const r = await api.invoke<any>('db:get-settings')
    if (r?.success) {
      const flat: Record<string, string> = {}
      for (const [k, v] of Object.entries(r.data as any)) {
        flat[k] = (v as any).value
      }
      setSettings(flat)
    }
    setLoading(false)
  }

  const loadUsers = async () => {
    const r = await api.invoke<any>('users:list')
    if (r?.success) setUsers(r.data)
  }

  const loadAudit = async () => {
    setAuditLoading(true)
    const r = await api.invoke<any>('audit:list')
    if (r?.success) setAudit(r.data)
    setAuditLoading(false)
  }

  useEffect(() => {
    loadSettings()
    loadUsers()
  }, [])

  useEffect(() => {
    if (tab === 'audit') loadAudit()
  }, [tab])

  useEffect(() => {
    if (tab === 'subscription') loadSubscription(user?.id)
  }, [tab])

  const saveSetting = async (key: string, value: string) => {
    setSettings((p) => ({ ...p, [key]: value }))
  }

  const saveAll = async () => {
    setSaving(true)
    setSuccessMsg('')
    const r = await api.invoke<any>('db:update-settings-bulk', { settings, userId: user?.id })
    if (r?.success) {
      setSuccessMsg('Settings saved successfully!')
      loadSettings() // Reload settings to apply values cleanly
    } else {
      setError(r?.error || 'Failed to save settings')
    }
    setTimeout(() => {
      setSuccessMsg('')
      setError('')
    }, 3000)
    setSaving(false)
  }

  const selectQrImage = async () => {
    const res = await api.invoke<any>('app:select-image')
    if (res?.success && res.data?.filePath) {
      saveSetting('qr_image_path', `"${res.data.filePath}"`)
    }
  }

  const clearQrImage = () => {
    saveSetting('qr_image_path', '""')
  }

  /* ── Subscription controls ──────────────────────────────── */

  const setGateEnabled = async (enabled: boolean) => {
    const r = await api.invoke<any>('subscription:set-enabled', { enabled, userId: user?.id })
    if (r?.success) await loadSubscription(user?.id)
    else setError(r?.error || 'Failed to update subscription setting')
  }

  const pickSubscriptionQr = async () => {
    const res = await api.invoke<any>('app:select-image')
    if (res?.success && res.data?.filePath) {
      const value = JSON.stringify(res.data.filePath)
      await api.invoke('db:update-setting', {
        key: 'subscription_qr_path',
        value,
        category: 'subscription',
        userId: user?.id
      })
      setSettings((prev) => ({ ...prev, subscription_qr_path: value }))
    }
  }

  const updatePlan = async (id: number, patch: { amount?: number; durationDays?: number }) => {
    const r = await api.invoke<any>('subscription:update-plan', { id, ...patch, userId: user?.id })
    if (r?.success) await loadSubscription(user?.id)
    else setError(r?.error || 'Failed to update plan')
  }

  const approveSubscription = async (id: number) => {
    setSaving(true)
    const r = await api.invoke<any>('subscription:approve', { id, userId: user?.id })
    if (r?.success) setSuccessMsg('Subscription activated')
    else setError(r?.error || 'Failed to approve payment')
    await loadSubscription(user?.id)
    setTimeout(() => {
      setSuccessMsg('')
      setError('')
    }, 3000)
    setSaving(false)
  }

  const rejectSubscription = async (id: number) => {
    setSaving(true)
    const r = await api.invoke<any>('subscription:reject', { id, userId: user?.id })
    if (!r?.success) setError(r?.error || 'Failed to reject payment')
    await loadSubscription(user?.id)
    setSaving(false)
  }

  const activateSubscription = async () => {
    if (!manualPlanId) return
    setSaving(true)
    const r = await api.invoke<any>('subscription:activate', {
      planId: Number(manualPlanId),
      userId: user?.id
    })
    if (r?.success) setSuccessMsg('Plan activated')
    else setError(r?.error || 'Failed to activate plan')
    setManualPlanId('')
    await loadSubscription(user?.id)
    setTimeout(() => {
      setSuccessMsg('')
      setError('')
    }, 3000)
    setSaving(false)
  }

  const saveUser = async () => {
    if (!userForm.username || !userForm.displayName) {
      setError('Username and name required')
      return
    }
    setSaving(true)
    setError('')
    const res = editUserId
      ? await api.invoke<any>('users:update', {
          id: editUserId,
          displayName: userForm.displayName,
          password: userForm.password || undefined,
          pin: userForm.pin || undefined
        })
      : await api.invoke<any>('users:create', { ...userForm, createdBy: user?.id })
    if (res?.success) {
      setShowUserModal(false)
      loadUsers()
    } else setError(res?.error || 'Failed')
    setSaving(false)
  }

  const savePin = async () => {
    if (!user || pinValue.length !== 6) return
    setSaving(true)
    setError('')
    const r = await api.invoke<any>('users:update', { id: user.id, pin: pinValue })
    if (r?.success) {
      setHasPin(true)
      setPinValue('')
      setSuccessMsg('App lock PIN saved')
      setTimeout(() => setSuccessMsg(''), 3000)
    } else {
      setError(r?.error || 'Failed to save PIN')
    }
    setSaving(false)
  }

  const toggleUser = async (id: number, active: number) => {
    await api.invoke('users:update', { id, isActive: active ? 0 : 1 })
    loadUsers()
  }

  const inp: React.CSSProperties = {
    width: '100%',
    padding: '8px 12px',
    background: 'var(--bg-raised)',
    border: '1px solid var(--border-default)',
    borderRadius: 'var(--radius-md)',
    color: 'var(--fg-primary)'
  }

  const textarea: React.CSSProperties = {
    width: '100%',
    minHeight: '80px',
    padding: '8px 12px',
    background: 'var(--bg-raised)',
    border: '1px solid var(--border-default)',
    borderRadius: 'var(--radius-md)',
    color: 'var(--fg-primary)',
    fontFamily: 'inherit',
    resize: 'vertical'
  }

  const labelStyle: React.CSSProperties = {
    fontSize: 'var(--text-sm)',
    fontWeight: 500,
    color: 'var(--fg-secondary)',
    marginBottom: 4,
    display: 'block'
  }

  const sectionHeaderStyle: React.CSSProperties = {
    fontSize: 'var(--text-base)',
    fontWeight: 600,
    color: 'var(--accent-400)',
    marginTop: 16,
    marginBottom: 8,
    gridColumn: '1/-1',
    borderBottom: '1px solid var(--border-subtle)',
    paddingBottom: 6
  }

  const getCleanValue = (key: string) => {
    return (settings[key] || '').replace(/"/g, '')
  }

  const getPreviewUrl = (pathString: string) => {
    if (!pathString) return ''
    const cleanPath = pathString.replace(/"/g, '').replace(/\\/g, '/')
    // Electron reads local files directly; the web build streams them from the server.
    if (!isDesktop()) return `/api/image?path=${encodeURIComponent(cleanPath)}`
    return `file:///${cleanPath}`
  }

  const uf = (k: string, v: string) => setUserForm((p) => ({ ...p, [k]: v }))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, animation: 'fadeIn 0.4s ease-out' }}>
      <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
        <Settings2 size={24} /> Settings
      </h1>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {[
          { key: 'shop', label: 'Shop Details', icon: <Store size={16} /> },
          { key: 'billing', label: 'Billing', icon: <FileText size={16} /> },
          { key: 'subscription', label: 'Subscription', icon: <CreditCard size={16} /> },
          { key: 'users', label: 'User Management', icon: <Users size={16} /> },
          { key: 'security', label: 'Security', icon: <Shield size={16} /> },
          { key: 'audit', label: 'Audit Log', icon: <FileText size={16} /> }
        ].map((t) => (
          <button
            key={t.key}
            className={`btn ${tab === t.key ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setTab(t.key as any)}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {successMsg && (
        <div
          style={{
            padding: '8px 16px',
            background: 'rgba(34,197,94,0.1)',
            border: '1px solid rgba(34,197,94,0.2)',
            borderRadius: 'var(--radius-md)',
            color: 'var(--success-400)'
          }}
        >
          {successMsg}
        </div>
      )}
      {error && (
        <div
          style={{
            padding: '8px 16px',
            background: 'rgba(239,68,68,0.1)',
            border: '1px solid rgba(239,68,68,0.2)',
            borderRadius: 'var(--radius-md)',
            color: 'var(--danger-400)'
          }}
        >
          {error}
        </div>
      )}

      {loading ? (
        <div style={{ textAlign: 'center', padding: 40 }}>
          <Loader2 size={24} className="spin" />
        </div>
      ) : (
        <>
          {tab === 'shop' && (
            <div className="card" style={{ padding: 'var(--sp-5)', maxWidth: 650 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div style={sectionHeaderStyle}>Business Profile</div>
                <div style={{ gridColumn: '1/-1' }}>
                  <label style={labelStyle}>Shop Name</label>
                  <input
                    style={inp}
                    value={getCleanValue('shop_name')}
                    onChange={(e) => saveSetting('shop_name', `"${e.target.value}"`)}
                  />
                </div>
                <div style={{ gridColumn: '1/-1' }}>
                  <label style={labelStyle}>Address</label>
                  <input
                    style={inp}
                    value={getCleanValue('shop_address')}
                    onChange={(e) => saveSetting('shop_address', `"${e.target.value}"`)}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Phone</label>
                  <input
                    style={inp}
                    value={getCleanValue('shop_phone')}
                    onChange={(e) => saveSetting('shop_phone', `"${e.target.value}"`)}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Email Address</label>
                  <input
                    style={inp}
                    type="email"
                    value={getCleanValue('shop_email')}
                    onChange={(e) => saveSetting('shop_email', `"${e.target.value}"`)}
                  />
                </div>
                <div>
                  <label style={labelStyle}>GSTIN</label>
                  <input
                    style={inp}
                    value={getCleanValue('shop_gstin')}
                    onChange={(e) => saveSetting('shop_gstin', `"${e.target.value}"`)}
                  />
                </div>
                <div>
                  <label style={labelStyle}>State Code (e.g. 08 for Rajasthan)</label>
                  <input
                    style={inp}
                    value={getCleanValue('shop_state_code')}
                    onChange={(e) => saveSetting('shop_state_code', `"${e.target.value}"`)}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Financial Year</label>
                  <input
                    style={inp}
                    value={getCleanValue('financial_year')}
                    onChange={(e) => saveSetting('financial_year', `"${e.target.value}"`)}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Currency Symbol</label>
                  <input
                    style={inp}
                    value={getCleanValue('currency_symbol')}
                    onChange={(e) => saveSetting('currency_symbol', `"${e.target.value}"`)}
                  />
                </div>

                <div style={sectionHeaderStyle}>Owner's Bank Account Details (for A4 Invoice)</div>
                <div style={{ gridColumn: '1/-1' }}>
                  <label style={labelStyle}>Account Holder Name</label>
                  <input
                    style={inp}
                    value={getCleanValue('bank_account_name')}
                    onChange={(e) => saveSetting('bank_account_name', `"${e.target.value}"`)}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Bank Name</label>
                  <input
                    style={inp}
                    value={getCleanValue('bank_name')}
                    onChange={(e) => saveSetting('bank_name', `"${e.target.value}"`)}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Account Number</label>
                  <input
                    style={inp}
                    value={getCleanValue('bank_account_number')}
                    onChange={(e) => saveSetting('bank_account_number', `"${e.target.value}"`)}
                  />
                </div>
                <div>
                  <label style={labelStyle}>IFSC Code</label>
                  <input
                    style={inp}
                    value={getCleanValue('bank_ifsc')}
                    onChange={(e) => saveSetting('bank_ifsc', `"${e.target.value}"`)}
                  />
                </div>
                <div>
                  <label style={labelStyle}>UPI ID (for payments)</label>
                  <input
                    style={inp}
                    placeholder="e.g. shopname@okaxis"
                    value={getCleanValue('bank_upi_id')}
                    onChange={(e) => saveSetting('bank_upi_id', `"${e.target.value}"`)}
                  />
                </div>

                <div style={sectionHeaderStyle}>Invoice Printing Configurations</div>
                <div style={{ gridColumn: '1/-1' }}>
                  <label style={labelStyle}>Invoice Terms &amp; Conditions</label>
                  <textarea
                    style={textarea}
                    placeholder="Enter terms and conditions (one per line)..."
                    value={getCleanValue('invoice_terms')}
                    onChange={(e) => saveSetting('invoice_terms', `"${e.target.value}"`)}
                  />
                </div>
                <div style={{ gridColumn: '1/-1' }}>
                  <label style={labelStyle}>UPI QR Code Image (for printing on Bill)</label>
                  <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                    {getCleanValue('qr_image_path') ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
                        <img
                          src={getPreviewUrl(getCleanValue('qr_image_path'))}
                          alt="QR Code Preview"
                          style={{
                            width: 100,
                            height: 100,
                            objectFit: 'contain',
                            border: '1px solid var(--border-default)',
                            borderRadius: 'var(--radius-md)',
                            background: '#fff',
                            padding: 4
                          }}
                        />
                        <button
                          className="btn btn-ghost btn-sm"
                          style={{ color: 'var(--danger-400)' }}
                          onClick={clearQrImage}
                        >
                          Clear Image
                        </button>
                      </div>
                    ) : (
                      <div
                        style={{
                          width: 100,
                          height: 100,
                          border: '2px dashed var(--border-default)',
                          borderRadius: 'var(--radius-md)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 'var(--text-xs)',
                          color: 'var(--fg-muted)'
                        }}
                      >
                        No QR Code
                      </div>
                    )}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <button className="btn btn-ghost" onClick={selectQrImage}>
                        <Upload size={16} /> Select Image
                      </button>
                      <span style={{ fontSize: 'var(--text-xs)', color: 'var(--fg-muted)' }}>
                        Select a PNG/JPG QR image of your UPI QR code. It will be printed at the bottom of the invoice.
                      </span>
                    </div>
                  </div>
                </div>
              </div>
              <button className="btn btn-primary" style={{ marginTop: 24 }} onClick={saveAll} disabled={saving}>
                {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Save Settings
              </button>
            </div>
          )}

          {tab === 'billing' && (
            <div className="card" style={{ padding: 'var(--sp-5)', maxWidth: 600 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div>
                  <label style={labelStyle}>Bill Prefix</label>
                  <input
                    style={inp}
                    value={getCleanValue('bill_prefix')}
                    onChange={(e) => saveSetting('bill_prefix', `"${e.target.value}"`)}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Purchase Prefix</label>
                  <input
                    style={inp}
                    value={getCleanValue('purchase_prefix')}
                    onChange={(e) => saveSetting('purchase_prefix', `"${e.target.value}"`)}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Default Tax Rate (%)</label>
                  <input
                    type="number"
                    style={inp}
                    value={settings.default_tax_rate || '0'}
                    onChange={(e) => saveSetting('default_tax_rate', e.target.value)}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Bill Edit Window (hours)</label>
                  <input
                    type="number"
                    style={inp}
                    value={settings.bill_edit_window_hours || '24'}
                    onChange={(e) => saveSetting('bill_edit_window_hours', e.target.value)}
                  />
                </div>
              </div>
              <button className="btn btn-primary" style={{ marginTop: 20 }} onClick={saveAll} disabled={saving}>
                {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Save
              </button>
            </div>
          )}

          {tab === 'users' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    setEditUserId(null)
                    setUserForm({ username: '', displayName: '', password: '', pin: '', role: 'manager' })
                    setError('')
                    setShowUserModal(true)
                  }}
                >
                  <Plus size={18} /> Add Manager
                </button>
              </div>
              <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Username</th>
                        <th>Display Name</th>
                        <th>Role</th>
                        <th>Status</th>
                        <th>Last Login</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((u) => (
                        <tr key={u.id}>
                          <td style={{ fontWeight: 500 }}>{u.username}</td>
                          <td>{u.display_name}</td>
                          <td>
                            <span className={`badge ${u.role === 'owner' ? 'badge-accent' : 'badge-success'}`}>
                              {u.role}
                            </span>
                          </td>
                          <td>
                            <span className={`badge ${u.is_active ? 'badge-success' : 'badge-danger'}`}>
                              {u.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td style={{ fontSize: 'var(--text-sm)', color: 'var(--fg-tertiary)' }}>
                            {u.last_login_at || 'Never'}
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button
                                className="btn-icon"
                                onClick={() => {
                                  setEditUserId(u.id)
                                  setUserForm({
                                    username: u.username,
                                    displayName: u.display_name,
                                    password: '',
                                    pin: '',
                                    role: u.role
                                  })
                                  setError('')
                                  setShowUserModal(true)
                                }}
                              >
                                <Edit2 size={16} />
                              </button>
                              {u.role !== 'owner' && (
                                <button
                                  className="btn-icon"
                                  style={{ color: u.is_active ? 'var(--danger-400)' : 'var(--success-400)' }}
                                  onClick={() => toggleUser(u.id, u.is_active)}
                                >
                                  {u.is_active ? <Trash2 size={16} /> : '✓'}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {showUserModal && (
                <div className="modal-overlay" onClick={() => setShowUserModal(false)}>
                  <div className="modal" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
                      <h2 style={{ fontSize: 'var(--text-xl)', fontWeight: 600 }}>{editUserId ? 'Edit' : 'Add'} User</h2>
                      <button className="btn-icon" onClick={() => setShowUserModal(false)}>
                        <X size={20} />
                      </button>
                    </div>
                    {error && (
                      <p style={{ color: 'var(--danger-400)', fontSize: 'var(--text-sm)', marginBottom: 8 }}>
                        {error}
                      </p>
                    )}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      {!editUserId && (
                        <div>
                          <label style={labelStyle}>Username *</label>
                          <input
                            style={inp}
                            value={userForm.username}
                            onChange={(e) => uf('username', e.target.value)}
                          />
                        </div>
                      )}
                      <div>
                        <label style={labelStyle}>Display Name *</label>
                        <input
                          style={inp}
                          value={userForm.displayName}
                          onChange={(e) => uf('displayName', e.target.value)}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>
                          {editUserId ? 'New Password (leave blank to keep)' : 'Password *'}
                        </label>
                        <input
                          type="password"
                          style={inp}
                          value={userForm.password}
                          onChange={(e) => uf('password', e.target.value)}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>PIN (6 digits, optional)</label>
                        <input
                          style={inp}
                          maxLength={6}
                          value={userForm.pin}
                          onChange={(e) => uf('pin', e.target.value)}
                        />
                      </div>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'flex-end',
                        gap: 12,
                        marginTop: 20,
                        paddingTop: 16,
                        borderTop: '1px solid var(--border-subtle)'
                      }}
                    >
                      <button className="btn btn-ghost" onClick={() => setShowUserModal(false)}>
                        Cancel
                      </button>
                      <button className="btn btn-primary" onClick={saveUser} disabled={saving}>
                        <Save size={16} /> {editUserId ? 'Update' : 'Create'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'security' && (
            <div className="card" style={{ padding: 'var(--sp-5)', maxWidth: 500 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <label style={labelStyle}>Auto-Lock Timer (minutes)</label>
                  <input
                    type="number"
                    style={inp}
                    value={settings.auto_lock_minutes || '5'}
                    onChange={(e) => saveSetting('auto_lock_minutes', e.target.value)}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Max Failed Login Attempts</label>
                  <input
                    type="number"
                    style={inp}
                    value={settings.max_failed_logins || '5'}
                    onChange={(e) => saveSetting('max_failed_logins', e.target.value)}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Min Password Length</label>
                  <input
                    type="number"
                    style={inp}
                    value={settings.password_min_length || '8'}
                    onChange={(e) => saveSetting('password_min_length', e.target.value)}
                  />
                </div>
                <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 16 }}>
                  <label style={labelStyle}>App Lock PIN (6 digits)</label>
                  <input
                    style={inp}
                    inputMode="numeric"
                    maxLength={6}
                    placeholder={user?.hasPin ? 'PIN is set — enter a new one to change' : 'Set a 6-digit PIN'}
                    value={pinValue}
                    onChange={(e) => setPinValue(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  />
                  <p style={{ fontSize: 'var(--text-xs)', color: 'var(--fg-tertiary)', marginTop: 4 }}>
                    Used by the lock button in the top bar to lock the app without signing out.
                  </p>
                  <button
                    className="btn btn-secondary btn-sm"
                    style={{ marginTop: 8 }}
                    onClick={savePin}
                    disabled={pinValue.length !== 6 || saving}
                  >
                    <Shield size={14} /> Save PIN
                  </button>
                </div>
              </div>
              <button className="btn btn-primary" style={{ marginTop: 20 }} onClick={saveAll} disabled={saving}>
                <Save size={16} /> Save
              </button>
            </div>
          )}

          {tab === 'subscription' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 900 }}>
              <div className="card" style={{ padding: 'var(--sp-5)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontSize: 'var(--text-base)', fontWeight: 600 }}>Subscription status</div>
                    <div style={{ fontSize: 'var(--text-sm)', color: 'var(--fg-secondary)', marginTop: 4 }}>
                      {subscription?.current
                        ? `Your account is active — ${subscription.current.planName} until ${subscription.current.expiresAt} (${subscription.current.daysLeft} day${subscription.current.daysLeft === 1 ? '' : 's'} left)`
                        : 'Your account has no active subscription. The app stays locked for this account until a plan is activated.'}
                    </div>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--text-sm)' }}>
                    <input
                      type="checkbox"
                      checked={!!subscription?.enabled}
                      onChange={(e) => setGateEnabled(e.target.checked)}
                    />
                    Require an active subscription
                  </label>
                </div>
              </div>

              <div className="card" style={{ padding: 'var(--sp-5)' }}>
                <div style={{ ...sectionHeaderStyle, marginTop: 0 }}>Payment details shown on the paywall</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                  <div>
                    <label style={labelStyle}>UPI ID</label>
                    <input
                      style={inp}
                      placeholder="yourname@okhdfcbank"
                      value={getCleanValue('subscription_upi_id')}
                      onChange={(e) => saveSetting('subscription_upi_id', `"${e.target.value}"`)}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Payee name</label>
                    <input
                      style={inp}
                      value={getCleanValue('subscription_payee_name')}
                      onChange={(e) => saveSetting('subscription_payee_name', `"${e.target.value}"`)}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Support contact</label>
                    <input
                      style={inp}
                      placeholder="Phone number or email"
                      value={getCleanValue('subscription_support_contact')}
                      onChange={(e) => saveSetting('subscription_support_contact', `"${e.target.value}"`)}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>QR code image</label>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      {getCleanValue('subscription_qr_path') ? (
                        <img
                          src={getPreviewUrl(getCleanValue('subscription_qr_path'))}
                          alt="Subscription QR"
                          style={{
                            width: 48,
                            height: 48,
                            objectFit: 'contain',
                            background: '#fff',
                            padding: 3,
                            border: '1px solid var(--border-default)',
                            borderRadius: 'var(--radius-md)'
                          }}
                        />
                      ) : (
                        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--fg-muted)' }}>
                          {getCleanValue('qr_image_path') ? 'Using the billing QR image' : 'No QR image'}
                        </span>
                      )}
                      <button className="btn btn-ghost btn-sm" onClick={pickSubscriptionQr}>
                        <Upload size={14} /> Choose
                      </button>
                    </div>
                  </div>
                  <div style={{ gridColumn: '1/-1' }}>
                    <label style={labelStyle}>Instruction text</label>
                    <textarea
                      style={textarea}
                      value={getCleanValue('subscription_note')}
                      onChange={(e) => saveSetting('subscription_note', `"${e.target.value}"`)}
                    />
                  </div>
                </div>
                <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={saveAll} disabled={saving}>
                  {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Save payment details
                </button>
              </div>

              <div className="card" style={{ padding: 'var(--sp-5)' }}>
                <div style={{ ...sectionHeaderStyle, marginTop: 0 }}>Plans</div>
                {(subscription?.plans ?? []).map((p) => (
                  <div
                    key={p.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1.6fr 1fr 1fr',
                      gap: 12,
                      alignItems: 'end',
                      padding: '10px 0',
                      borderBottom: '1px solid var(--border-subtle)'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600 }}>{p.name}</div>
                      <div style={{ fontSize: 'var(--text-xs)', color: 'var(--fg-tertiary)' }}>{p.description}</div>
                    </div>
                    <div>
                      <label style={labelStyle}>Amount (₹)</label>
                      <input
                        type="number"
                        style={inp}
                        defaultValue={String(p.amount)}
                        onBlur={(e) => updatePlan(p.id, { amount: Number(e.target.value) })}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Days</label>
                      <input
                        type="number"
                        style={inp}
                        defaultValue={String(p.durationDays)}
                        onBlur={(e) => updatePlan(p.id, { durationDays: Number(e.target.value) })}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="card" style={{ padding: 'var(--sp-5)' }}>
                <div style={{ ...sectionHeaderStyle, marginTop: 0 }}>Payments waiting for approval</div>
                {subscription?.pending ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
                    <div style={{ fontSize: 'var(--text-sm)' }}>
                      <div style={{ fontWeight: 600 }}>
                        {subscription.pending.planName} · ₹{Number(subscription.pending.amount).toLocaleString('en-IN')}
                      </div>
                      <div style={{ color: 'var(--fg-tertiary)' }}>
                        Ref {subscription.pending.paymentRef || '—'}
                        {subscription.pending.requestedBy ? ` · ${subscription.pending.requestedBy}` : ''} ·{' '}
                        {subscription.pending.createdAt}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => approveSubscription(subscription.pending!.id)}
                        disabled={saving}
                      >
                        <CheckCircle2 size={14} /> Approve
                      </button>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => rejectSubscription(subscription.pending!.id)}
                        disabled={saving}
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ) : (
                  <p style={{ fontSize: 'var(--text-sm)', color: 'var(--fg-muted)' }}>No pending payments.</p>
                )}
                <div
                  style={{
                    display: 'flex',
                    gap: 8,
                    alignItems: 'center',
                    marginTop: 16,
                    paddingTop: 16,
                    borderTop: '1px solid var(--border-subtle)',
                    flexWrap: 'wrap'
                  }}
                >
                  <select
                    style={{ ...inp, maxWidth: 240 }}
                    value={manualPlanId}
                    onChange={(e) => setManualPlanId(e.target.value)}
                  >
                    <option value="">Activate a plan manually…</option>
                    {(subscription?.plans ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={activateSubscription}
                    disabled={!manualPlanId || saving}
                  >
                    Activate
                  </button>
                </div>
              </div>

              <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <div style={{ padding: '16px 20px 0', fontSize: 'var(--text-base)', fontWeight: 600 }}>History</div>
                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Account</th>
                        <th>Plan</th>
                        <th>Amount</th>
                        <th>Reference</th>
                        <th>Status</th>
                        <th>Valid till</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(subscription?.history ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={7} style={{ textAlign: 'center', padding: 'var(--sp-6)', color: 'var(--fg-muted)' }}>
                            No subscription records
                          </td>
                        </tr>
                      ) : (
                        (subscription?.history ?? []).map((h: any) => (
                          <tr key={h.id}>
                            <td style={{ fontSize: 'var(--text-sm)', color: 'var(--fg-tertiary)' }}>{h.created_at}</td>
                            <td style={{ fontSize: 'var(--text-sm)' }}>{h.requested_by_name || '—'}</td>
                            <td>{h.plan_name}</td>
                            <td>₹{Number(h.amount).toLocaleString('en-IN')}</td>
                            <td style={{ fontSize: 'var(--text-sm)' }}>{h.payment_ref || '—'}</td>
                            <td>
                              <span
                                className={`badge ${
                                  h.status === 'active'
                                    ? 'badge-success'
                                    : h.status === 'pending'
                                      ? 'badge-warning'
                                      : h.status === 'rejected'
                                        ? 'badge-danger'
                                        : 'badge-info'
                                }`}
                              >
                                {h.status}
                              </span>
                            </td>
                            <td style={{ fontSize: 'var(--text-sm)' }}>{h.expires_at || '—'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'audit' && (
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>Timestamp</th>
                      <th>User</th>
                      <th>Action</th>
                      <th>Entity</th>
                      <th>ID</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLoading ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: 'center', padding: 'var(--sp-8)' }}>
                          <Loader2 size={20} className="spin" style={{ display: 'inline' }} />
                        </td>
                      </tr>
                    ) : audit.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: 'center', padding: 'var(--sp-8)', color: 'var(--fg-muted)' }}>
                          No audit entries
                        </td>
                      </tr>
                    ) : (
                      audit.map((a) => (
                        <tr key={a.id}>
                          <td style={{ fontSize: 'var(--text-sm)', color: 'var(--fg-tertiary)' }}>
                            {a.timestamp}
                          </td>
                          <td>{a.user_name || 'System'}</td>
                          <td>
                            <span className="badge badge-accent">{a.action}</span>
                          </td>
                          <td>{a.entity_type || '—'}</td>
                          <td>{a.entity_id || '—'}</td>
                          <td
                            style={{
                              fontSize: 'var(--text-sm)',
                              maxWidth: 200,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}
                          >
                            {a.metadata || '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
