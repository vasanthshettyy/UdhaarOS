import { useState } from 'react'
import { BrowserRouter, NavLink, Navigate, Outlet, Route, Routes, useNavigate } from 'react-router-dom'
import {
  ClipboardList,
  Home,
  Lock,
  LogOut,
  Package,
  Plus,
  RefreshCw,
  Settings as SettingsIcon,
  Users,
} from 'lucide-react'
import { NewBillSheet } from '@/components/NewBillSheet'
import PinLock from '@/components/PinLock'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { clearLocalDatabase } from '@/db/seed'
import { clearAuthSession } from '@/features/auth/authStore'
import { usePrivacySettings } from '@/features/privacy/pinCrypto'
import { clearLocalSession, getLocalSession } from '@/lib/localSession'
import { cn } from '@/lib/utils'
import { useAutoSync } from '@/sync/useAutoSync'
import Counter from '@/pages/Counter'
import CustomerDetail from '@/pages/CustomerDetail'
import Customers from '@/pages/Customers'
import Inventory from '@/pages/Inventory'
import Login from '@/pages/Login'
import Settings from '@/pages/Settings'
import SyncOutbox from '@/pages/SyncOutbox'

const NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/customers', label: 'Customers', icon: Users, end: false },
  { to: '/inventory', label: 'Stock', icon: Package, end: false },
  { to: '/sync', label: 'History', icon: ClipboardList, end: false },
  { to: '/settings', label: 'Settings', icon: SettingsIcon, end: false },
]

function AppShell() {
  const navigate = useNavigate()
  const session = getLocalSession()
  const { isOnline, isSyncing, pendingCount, conflictCount, triggerSync } = useAutoSync()
  const { hasPin } = usePrivacySettings()
  const [newBillOpen, setNewBillOpen] = useState(false)
  const [locked, setLocked] = useState(false)

  if (!session) {
    return <Navigate to="/login" replace />
  }

  const handleSignOut = async () => {
    clearLocalSession()
    await clearAuthSession()
    await clearLocalDatabase()
    navigate('/login', { replace: true })
  }

  const badgeVariant =
    conflictCount > 0 ? 'danger' : isOnline ? 'received' : 'lowStock'

  const statusDot =
    conflictCount > 0 ? 'bg-destructive' : isOnline ? 'bg-success' : 'bg-warning'

  const statusLabel = isSyncing
    ? 'Syncing'
    : conflictCount > 0
      ? `${conflictCount} conflict`
      : isOnline
        ? pendingCount > 0
          ? `Online · ${pendingCount}`
          : 'Online'
        : pendingCount > 0
          ? `Offline · ${pendingCount}`
          : 'Offline'

  return (
    <div className="min-h-dvh bg-background text-foreground flex overflow-x-hidden">
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:sticky lg:top-0 lg:h-dvh shrink-0 bg-card border-r border-border">
        <div className="h-16 px-6 flex items-center gap-3 border-b border-border/60">
          <div className="h-8 w-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-[13px] font-bold">
            U
          </div>
          <span className="text-[17px] font-semibold tracking-tight text-foreground">
            Udhaar OS
          </span>
        </div>

        <div className="px-6 pt-4 pb-2 text-[12px] font-medium uppercase tracking-wider text-muted-foreground truncate">
          {session.shopName}
        </div>

        <div className="px-3 pb-3">
          <Button onClick={() => setNewBillOpen(true)} className="w-full">
            <Plus className="h-4 w-4" />
            <span>New bill</span>
          </Button>
        </div>

        <nav aria-label="Primary" className="flex-1 px-3 py-1 space-y-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'min-h-11 px-4 rounded-full flex items-center justify-between text-[15px] font-medium transition-colors duration-150',
                  isActive
                    ? 'bg-primary text-primary-foreground'
                    : 'text-foreground hover:bg-secondary',
                )
              }
            >
              <span className="flex items-center gap-3">
                <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
                <span>{label}</span>
              </span>
              {to === '/sync' && pendingCount > 0 && (
                <span className="text-[12px] font-semibold tabular-nums opacity-85">
                  {pendingCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-border/60 space-y-1">
          {hasPin && (
            <Button
              variant="ghost"
              onClick={() => setLocked(true)}
              className="w-full justify-start"
            >
              <Lock className="h-[18px] w-[18px]" strokeWidth={1.8} />
              <span>Lock counter</span>
            </Button>
          )}
          <Button
            variant="ghost"
            onClick={handleSignOut}
            className="w-full justify-start text-destructive hover:bg-danger-soft"
          >
            <LogOut className="h-[18px] w-[18px]" strokeWidth={1.8} />
            <span>Sign out</span>
          </Button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 min-h-14 px-4 lg:px-8 bg-primary text-primary-foreground flex items-center justify-between gap-3">
          <span className="lg:hidden text-[16px] font-semibold tracking-tight truncate">
            {session.shopName || 'Udhaar OS'}
          </span>

          <div className="flex items-center gap-2 ml-auto">
            <Button
              size="sm"
              onClick={() => setNewBillOpen(true)}
              className="lg:hidden bg-white text-primary hover:bg-white/90"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Bill</span>
            </Button>

            {hasPin && (
              <button
                type="button"
                aria-label="Lock counter"
                onClick={() => setLocked(true)}
                className="lg:hidden h-8 w-8 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => void triggerSync()}
              className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded-full"
            >
              <Badge variant={badgeVariant} className="min-h-8 px-3">
                {isSyncing ? (
                  <RefreshCw className="h-3 w-3 animate-spin" />
                ) : (
                  <span className={cn('h-1.5 w-1.5 rounded-full', statusDot)} />
                )}
                <span>{statusLabel}</span>
              </Badge>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full pb-24 lg:pb-8">
          <Outlet context={{ onLock: () => setLocked(true) }} />
        </main>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-secondary rounded-t-[24px] border-t border-border/60 px-2 py-2 grid grid-cols-5 gap-1"
      >
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                'min-h-12 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors duration-150',
                isActive
                  ? 'bg-primary text-primary-foreground font-semibold'
                  : 'text-foreground/75',
              )
            }
          >
            <Icon className="h-5 w-5" strokeWidth={1.8} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <NewBillSheet open={newBillOpen} onClose={() => setNewBillOpen(false)} />
      <PinLock locked={locked} onUnlock={() => setLocked(false)} />
    </div>
  )
}

function LoginRoute() {
  const session = getLocalSession()
  if (session) {
    return <Navigate to="/" replace />
  }
  return <Login />
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginRoute />} />
        <Route element={<AppShell />}>
          <Route path="/" element={<Counter />} />
          <Route path="/customers" element={<Customers />} />
          <Route path="/customers/:id" element={<CustomerDetail />} />
          <Route path="/inventory" element={<Inventory />} />
          <Route path="/sync" element={<SyncOutbox />} />
          <Route path="/settings" element={<Settings />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
