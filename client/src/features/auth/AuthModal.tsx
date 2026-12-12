import { useState, type FormEvent } from 'react'
import { Eye, EyeOff, X } from 'lucide-react'
import { loginMerchant, registerMerchant } from '../../lib/api'
import { runSync } from '../../sync/engine'
import { saveAuthSession } from './authStore'

interface AuthModalProps {
  open: boolean
  onClose: () => void
  onAuthenticated?: () => void
}

export default function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [shopName, setShopName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [upiId, setUpiId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!open) return null

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!email.trim() || password.length < 6) {
      setError('Enter a valid email and at least 6 characters.')
      return
    }
    if (mode === 'register' && !shopName.trim()) {
      setError('Enter your shop name.')
      return
    }

    setSubmitting(true)
    try {
      const response =
        mode === 'login'
          ? await loginMerchant({ email: email.trim(), password })
          : await registerMerchant({
              shopName: shopName.trim(),
              email: email.trim(),
              password,
              upiId: upiId.trim(),
            })

      await saveAuthSession(response.token, response.merchant)
      await runSync()
      onAuthenticated?.()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sync authentication"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
    >
      <div className="w-full max-w-md bg-paper border border-border rounded-md overflow-hidden">
        <div className="px-5 py-4 bg-surface border-b border-border flex items-center justify-between">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
              CLOUD SYNC AUTH
            </p>
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">
              {mode === 'login' ? 'Sign In to Sync' : 'Register Shop'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-10 min-w-10 inline-flex items-center justify-center border border-border bg-paper rounded-md text-ink hover:border-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 p-1 bg-surface border border-border rounded-md">
            <button
              type="button"
              onClick={() => {
                setMode('login')
                setError(null)
              }}
              className={`min-h-10 text-xs font-mono uppercase rounded-[4px] transition-colors duration-150 ease-out cursor-pointer ${
                mode === 'login' ? 'bg-ink text-paper' : 'text-muted hover:text-ink'
              }`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register')
                setError(null)
              }}
              className={`min-h-10 text-xs font-mono uppercase rounded-[4px] transition-colors duration-150 ease-out cursor-pointer ${
                mode === 'register' ? 'bg-ink text-paper' : 'text-muted hover:text-ink'
              }`}
            >
              Register
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Shop Name</label>
                <input
                  type="text"
                  placeholder="Shree Ganesh Kirana"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  className="w-full min-h-11 px-3 bg-surface border border-border rounded-md text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-ink mb-1">Email</label>
              <input
                type="email"
                placeholder="owner@kirana.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-11 px-3 bg-surface border border-border rounded-md text-sm"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Merchant UPI ID</label>
                <input
                  type="text"
                  placeholder="shop@upi"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  className="w-full min-h-11 px-3 bg-surface border border-border rounded-md text-sm font-mono"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-ink mb-1">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Minimum 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-11 px-3 pr-11 bg-surface border border-border rounded-md text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <p role="alert" className="text-xs text-accent">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-11 bg-accent text-white text-sm font-medium rounded-md hover:bg-[#BF3D0B] disabled:opacity-60 cursor-pointer"
            >
              {submitting
                ? 'Connecting...'
                : mode === 'login'
                  ? 'Sign In & Sync'
                  : 'Create Account & Sync'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
