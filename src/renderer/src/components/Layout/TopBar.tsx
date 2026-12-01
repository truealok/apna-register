import { Sun, Moon, Lock, LogOut, User } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { useUIStore } from '../../stores/uiStore'
import { useAuthStore } from '../../stores/authStore'
import styles from './TopBar.module.css'

const PAGE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/billing/new': 'New Bill',
  '/billing/history': 'Bill History',
  '/billing/returns': 'Sales Returns',
  '/inventory/items': 'Inventory Items',
  '/inventory/stock-movement': 'Stock Movement',
  '/inventory/categories': 'Categories & Brands',
  '/purchases/new': 'New Purchase',
  '/purchases/history': 'Purchase History',
  '/customers': 'Customers',
  '/suppliers': 'Suppliers',
  '/accounts/daybook': 'Day Book',
  '/accounts/cash-register': 'Cash Register',
  '/accounts/bank-accounts': 'Bank Accounts',
  '/accounts/without-bill': 'Without Bill Payments',
  '/accounts/expenses': 'Expenses',
  '/reports': 'Reports',
  '/settings': 'Settings',
}

export default function TopBar() {
  const { theme, toggleTheme } = useUIStore()
  const { user, lock, logout } = useAuthStore()
  const { pathname } = useLocation()

  return (
    <header className={styles.topbar}>
      <h2 className={styles.pageTitle}>{PAGE_TITLES[pathname] || 'Apna Register'}</h2>

      <div className={styles.actions}>
        <button
          className={`btn-icon ${styles.actionBtn}`}
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>

        {user?.hasPin && (
          <button
            className={`btn-icon ${styles.actionBtn}`}
            onClick={lock}
            title="Lock application"
            aria-label="Lock application"
          >
            <Lock size={18} />
          </button>
        )}

        <button
          className={`btn-icon ${styles.actionBtn}`}
          onClick={logout}
          title="Sign out"
          aria-label="Sign out"
        >
          <LogOut size={18} />
        </button>

        <div className={styles.userSection}>
          <div className={styles.userAvatar}>
            <User size={16} />
          </div>
          <div className={styles.userInfo}>
            <span className={styles.userName}>{user?.displayName || 'User'}</span>
            <span className={styles.userRole}>{user?.role || 'owner'}</span>
          </div>
        </div>
      </div>
    </header>
  )
}
