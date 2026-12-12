import { useEffect, useState, type FormEvent } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Separator } from '@/components/ui/separator'
import { API_BASE, getGoogleAuthStatus, loginMerchant, registerMerchant } from '@/lib/api'
import { saveLocalSession } from '@/lib/localSession'

type AuthMode = 'open' | 'register'

interface FormErrors {
  shopName?: string
  email?: string
  upiId?: string
  secret?: string
  form?: string
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function deriveShopName(email: string): string {
  const localPart = email.split('@')[0]?.trim()
  if (!localPart) return 'Local Counter'
  return localPart
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

export default function Login() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [mode, setMode] = useState<AuthMode>('open')
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  )
  const [shopName, setShopName] = useState('')
  const [email, setEmail] = useState('')
  const [upiId, setUpiId] = useState('')
  const [secret, setSecret] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState<FormErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const [googleNotice, setGoogleNotice] = useState<string | null>(null)

  useEffect(() => {
    const token = searchParams.get('token')
    const id = searchParams.get('id')
    const cbShopName = searchParams.get('shopName')
    const cbEmail = searchParams.get('email')
    const cbUpiId = searchParams.get('upiId')
    const googleError = searchParams.get('googleError')

    if (token && cbShopName && cbEmail) {
      saveLocalSession({
        id: id || undefined,
        token,
        shopName: cbShopName,
        email: cbEmail,
        upiId: cbUpiId || `${cbEmail.split('@')[0]}@upi`,
        signedInAt: new Date().toISOString(),
      })
      navigate('/', { replace: true })
      return
    }

    if (googleError) {
      setGoogleNotice(googleError)
    }
  }, [navigate, searchParams])

  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode)
    setErrors({})
    setGoogleNotice(null)
  }

  const validateForm = (): FormErrors => {
    const nextErrors: FormErrors = {}
    const trimmedEmail = email.trim()
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      nextErrors.email = 'Enter a valid shop email address.'
    }
    if (mode === 'open') {
      if (secret.trim().length < 4) {
        nextErrors.secret = 'Enter your 4-digit PIN or password.'
      }
    } else {
      if (!shopName.trim()) {
        nextErrors.shopName = 'Enter your shop name.'
      }
      const trimmedUpi = upiId.trim()
      if (!trimmedUpi || !trimmedUpi.includes('@')) {
        nextErrors.upiId = 'Enter a valid UPI ID such as shop@upi.'
      }
      if (secret.trim().length < 4) {
        nextErrors.secret = 'Choose a password with at least 4 characters.'
      }
    }
    return nextErrors
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setGoogleNotice(null)
    const nextErrors = validateForm()
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      return
    }

    const cleanEmail = email.trim()
    if (!isOnline) {
      saveLocalSession({
        shopName: mode === 'register' ? shopName.trim() : deriveShopName(cleanEmail),
        email: cleanEmail,
        upiId: mode === 'register' ? upiId.trim() : `${cleanEmail.split('@')[0]}@upi`,
        signedInAt: new Date().toISOString(),
      })
      navigate('/', { replace: true })
      return
    }

    setSubmitting(true)
    setErrors({})
    try {
      const result =
        mode === 'open'
          ? await loginMerchant({ email: cleanEmail, password: secret })
          : await registerMerchant({
              shopName: shopName.trim(),
              email: cleanEmail,
              upiId: upiId.trim(),
              password: secret,
            })

      saveLocalSession({
        id: result.merchant.id,
        token: result.token,
        shopName: result.merchant.shopName,
        email: result.merchant.email,
        upiId: result.merchant.upiId,
        signedInAt: new Date().toISOString(),
      })
      navigate('/', { replace: true })
    } catch (err) {
      const message =
        err instanceof TypeError
          ? 'Cannot reach the counter server on port 5000.'
          : err instanceof Error
            ? err.message
            : 'Unable to sign in right now.'
      setErrors({ form: message })
    } finally {
      setSubmitting(false)
    }
  }

  const handleGoogleSignIn = async () => {
    setGoogleNotice(null)
    setErrors((prev) => ({ ...prev, form: undefined }))
    if (!isOnline) {
      setGoogleNotice('Google sign-in requires an internet connection.')
      return
    }
    try {
      const status = await getGoogleAuthStatus()
      if (status.configured) {
        window.location.href = `${API_BASE}/auth/google`
        return
      }
      setGoogleNotice(
        'Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in server/.env to enable Google sign-in.',
      )
    } catch {
      setGoogleNotice('Start the backend server on port 5000 to use Google sign-in.')
    }
  }

  const handleSampleCounter = () => {
    saveLocalSession({
      shopName: 'Shree Ganesh Kirana',
      email: 'counter@ganeshkirana.in',
      upiId: 'ganeshkirana@upi',
      signedInAt: new Date().toISOString(),
    })
    navigate('/', { replace: true })
  }

  return (
    <main className="min-h-dvh bg-primary text-foreground flex flex-col">
      <header className="min-h-14 px-5 lg:px-10 flex items-center justify-between text-primary-foreground">
        <span className="text-[17px] font-semibold tracking-tight">Udhaar OS</span>
        <Badge variant={isOnline ? 'received' : 'lowStock'}>
          <span
            className={`h-1.5 w-1.5 rounded-full ${isOnline ? 'bg-success' : 'bg-warning'}`}
          />
          <span>{isOnline ? 'Online' : 'Offline ready'}</span>
        </Badge>
      </header>

      <div className="px-5 pt-6 pb-8 lg:hidden text-center text-primary-foreground space-y-1">
        <h1 className="text-[30px] font-bold tracking-tight">
          {mode === 'open' ? 'Welcome' : 'Create account'}
        </h1>
        <p className="text-[14px] text-white/80">
          Offline-first credit ledger &amp; stock
        </p>
      </div>

      <div className="flex-1 bg-card rounded-t-[32px] lg:rounded-none lg:bg-transparent lg:flex lg:items-center lg:justify-center px-5 py-8 lg:px-10 lg:py-12">
        <div className="w-full max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-[1fr_420px] gap-10 items-center">
          <section className="hidden lg:block text-primary-foreground space-y-5">
            <h1 className="text-[40px] leading-[1.1] font-bold tracking-[-0.025em]">
              Welcome back to your counter.
            </h1>
            <p className="text-[17px] text-white/80 max-w-md">
              Record bills and payments even with zero signal. Every entry syncs cleanly without duplicates.
            </p>
            <Card className="max-w-sm bg-white/10 border-white/15 text-white overflow-hidden divide-y divide-white/15">
              <div className="px-4 py-2.5 text-[12px] font-medium text-white/75 flex items-center justify-between">
                <span>Counter preview</span>
                <span>Synced</span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between">
                <span className="text-[15px] font-medium">Ramesh K.</span>
                <span className="text-[15px] font-semibold tabular-nums">+₹420.00</span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between">
                <span className="text-[15px] font-medium">Sona Masoori</span>
                <span className="text-[15px] text-white/80 tabular-nums">-2 kg</span>
              </div>
            </Card>
          </section>

          <Card className="p-0 border-0 shadow-none lg:p-6 lg:border lg:border-border/50 lg:rounded-[28px] space-y-5">
            <div className="hidden lg:block space-y-1 text-center">
              <h2 className="text-[24px] font-bold tracking-tight text-foreground">
                {mode === 'open' ? 'Open counter' : 'Create account'}
              </h2>
              <p className="text-[13px] text-muted-foreground">
                {mode === 'open'
                  ? 'Sign in to access your khata and stock.'
                  : 'Set up your shop counter in seconds.'}
              </p>
            </div>

            <SegmentedControl
              value={mode}
              onChange={switchMode}
              options={[
                { value: 'open', label: 'Log in' },
                { value: 'register', label: 'Create account' },
              ]}
            />

            <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
              {mode === 'register' && (
                <div className="space-y-1.5">
                  <Label htmlFor="shop-name" className="px-2">
                    Shop name
                  </Label>
                  <Input
                    id="shop-name"
                    name="shopName"
                    type="text"
                    autoComplete="organization"
                    placeholder="Shree Ganesh Kirana"
                    value={shopName}
                    onChange={(e) => {
                      setShopName(e.target.value)
                      if (errors.shopName) setErrors((prev) => ({ ...prev, shopName: undefined }))
                    }}
                    aria-invalid={Boolean(errors.shopName)}
                  />
                  {errors.shopName && (
                    <p role="alert" className="px-2 text-[13px] text-destructive">
                      {errors.shopName}
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="shop-email" className="px-2">
                  Shop email
                </Label>
                <Input
                  id="shop-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="owner@kirana.in"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value)
                    if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }))
                  }}
                  aria-invalid={Boolean(errors.email)}
                />
                {errors.email && (
                  <p role="alert" className="px-2 text-[13px] text-destructive">
                    {errors.email}
                  </p>
                )}
              </div>

              {mode === 'register' && (
                <div className="space-y-1.5">
                  <Label htmlFor="merchant-upi" className="px-2">
                    Merchant UPI ID
                  </Label>
                  <Input
                    id="merchant-upi"
                    name="upiId"
                    type="text"
                    autoComplete="off"
                    placeholder="shop@upi"
                    value={upiId}
                    onChange={(e) => {
                      setUpiId(e.target.value)
                      if (errors.upiId) setErrors((prev) => ({ ...prev, upiId: undefined }))
                    }}
                    aria-invalid={Boolean(errors.upiId)}
                  />
                  {errors.upiId && (
                    <p role="alert" className="px-2 text-[13px] text-destructive">
                      {errors.upiId}
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="counter-secret" className="px-2">
                  {mode === 'open' ? 'Password or PIN' : 'Password'}
                </Label>
                <div className="relative">
                  <Input
                    id="counter-secret"
                    name="secret"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'open' ? 'current-password' : 'new-password'}
                    placeholder={mode === 'open' ? '••••' : 'Minimum 4 characters'}
                    value={secret}
                    onChange={(e) => {
                      setSecret(e.target.value)
                      if (errors.secret) setErrors((prev) => ({ ...prev, secret: undefined }))
                    }}
                    aria-invalid={Boolean(errors.secret)}
                    className="pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {errors.secret && (
                  <p role="alert" className="px-2 text-[13px] text-destructive">
                    {errors.secret}
                  </p>
                )}
              </div>

              {errors.form && (
                <p role="alert" className="px-2 text-[13px] text-destructive">
                  {errors.form}
                </p>
              )}

              <Button type="submit" size="lg" disabled={submitting} className="w-full mt-2">
                {submitting
                  ? mode === 'open'
                    ? 'Opening counter...'
                    : 'Creating account...'
                  : mode === 'open'
                    ? 'Log in'
                    : 'Sign up'}
              </Button>
            </form>

            <Separator />

            <div className="space-y-2.5">
              <Button
                type="button"
                variant="secondary"
                onClick={handleSampleCounter}
                className="w-full"
              >
                Try sample counter
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleGoogleSignIn}
                className="w-full"
              >
                Continue with Google
              </Button>
              {googleNotice && (
                <p role="status" className="text-center text-[12px] text-muted-foreground">
                  {googleNotice}
                </p>
              )}
            </div>
          </Card>
        </div>
      </div>
    </main>
  )
}
