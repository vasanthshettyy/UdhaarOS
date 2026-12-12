import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { Lock, LogOut, ShieldCheck, Smartphone, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { db } from '@/db/dexie'
import { clearLocalDatabase, seedSampleKiranaStore } from '@/db/seed'
import {
  clearAppPin,
  setAppPin,
  usePrivacySettings,
} from '@/features/privacy/pinCrypto'
import { clearLocalSession, getLocalSession } from '@/lib/localSession'
import {
  replayLastSyncedPacket,
  toggleSimulateOffline,
  triggerDemoConflict,
} from '@/sync/simulator'

interface SettingsProps {
  onLock?: () => void
}

export default function Settings({ onLock }: SettingsProps) {
  const navigate = useNavigate()
  const session = getLocalSession()
  const { maskPii, hasPin, toggleMaskPii } = usePrivacySettings()
  const simOfflineMeta = useLiveQuery(() => db.appMeta.get('simulateOffline'), [], undefined)
  const simOffline = simOfflineMeta?.value === true

  const [pinInput, setPinInput] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const runAction = async (fn: () => Promise<string>) => {
    setBusy(true)
    setNotice(null)
    try {
      const msg = await fn()
      setNotice(msg)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Action failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleSavePin = async (e: FormEvent) => {
    e.preventDefault()
    await runAction(async () => {
      await setAppPin(pinInput.trim())
      setPinInput('')
      return '4-digit counter PIN saved offline.'
    })
  }

  const handleSignOut = () => {
    clearLocalSession()
    navigate('/login', { replace: true })
  }

  return (
    <section className="flex flex-col">
      <div className="bg-primary text-primary-foreground px-4 lg:px-8 pt-2 pb-10">
        <div className="max-w-5xl mx-auto flex items-end justify-between gap-4">
          <div className="space-y-0.5">
            <h1 className="text-[26px] lg:text-[30px] font-bold tracking-tight">Settings</h1>
            <p className="text-[13px] text-white/75">
              {session?.shopName || 'Local counter'}
            </p>
          </div>
          {hasPin && onLock && (
            <Button
              size="sm"
              onClick={onLock}
              className="bg-white text-primary hover:bg-white/90"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Lock now</span>
            </Button>
          )}
        </div>
      </div>

      <div className="-mt-6 rounded-t-[32px] bg-card flex-1 px-4 lg:px-8 pt-6 pb-8">
        <div className="max-w-5xl mx-auto space-y-6">
          {notice && (
            <div role="status" className="rounded-2xl bg-secondary px-4 py-2.5 text-[13px] text-foreground">
              {notice}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <h2 className="text-[17px] font-semibold text-foreground">Shop profile</h2>
              <Card className="p-4 rounded-2xl border-border/60 space-y-3">
                <div className="space-y-0.5">
                  <p className="text-[17px] font-semibold text-foreground">
                    {session?.shopName || 'Udhaar OS'}
                  </p>
                  <p className="text-[13px] text-muted-foreground">
                    {session?.email || 'No email'} · {session?.upiId || 'No UPI ID'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" onClick={handleSignOut}>
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign out</span>
                  </Button>
                </div>
              </Card>

              <h2 className="text-[17px] font-semibold text-foreground pt-2">Privacy &amp; lock</h2>
              <Card className="rounded-2xl border-border/60 overflow-hidden divide-y divide-border/60">
                <div className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="h-9 w-9 rounded-full bg-secondary text-primary flex items-center justify-center shrink-0">
                      <Smartphone className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[15px] font-medium text-foreground">Mask phone numbers</p>
                      <p className="text-[12px] text-muted-foreground">
                        Applies across lists and detail views.
                      </p>
                    </div>
                  </div>
                  <Button
                    variant={maskPii ? 'default' : 'secondary'}
                    size="sm"
                    onClick={() => void toggleMaskPii()}
                  >
                    {maskPii ? 'On' : 'Off'}
                  </Button>
                </div>

                <form onSubmit={handleSavePin} className="p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="h-9 w-9 rounded-full bg-secondary text-primary flex items-center justify-center shrink-0">
                        <ShieldCheck className="h-4 w-4" />
                      </span>
                      <Label htmlFor="settings-pin" className="text-[15px] font-medium text-foreground">
                        4-digit PIN lock
                      </Label>
                    </div>
                    <Badge variant={hasPin ? 'received' : 'default'}>
                      {hasPin ? 'Enabled' : 'Off'}
                    </Badge>
                  </div>

                  <div className="flex gap-2">
                    <Input
                      id="settings-pin"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      placeholder="Enter 4 digits"
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      className="tabular-nums tracking-widest"
                    />
                    <Button type="submit" disabled={busy || pinInput.length !== 4}>
                      {hasPin ? 'Update' : 'Set PIN'}
                    </Button>
                  </div>

                  {hasPin && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:bg-danger-soft"
                      onClick={() =>
                        void runAction(async () => {
                          await clearAppPin()
                          return 'PIN lock removed.'
                        })
                      }
                    >
                      Remove PIN
                    </Button>
                  )}
                </form>
              </Card>
            </div>

            <div className="space-y-3">
              <h2 className="text-[17px] font-semibold text-foreground">Demo tools</h2>
              <Card className="rounded-2xl border-border/60 overflow-hidden divide-y divide-border/60">
                <div className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[15px] font-medium text-foreground">Load sample store</p>
                    <p className="text-[12px] text-muted-foreground">Adds demo customers, stock, and entries.</p>
                  </div>
                  <Button
                    variant="tinted"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        await seedSampleKiranaStore()
                        return 'Sample store loaded.'
                      })
                    }
                  >
                    Load
                  </Button>
                </div>

                <div className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[15px] font-medium text-foreground">Simulate offline</p>
                    <p className="text-[12px] text-muted-foreground">Queue mutations locally without syncing.</p>
                  </div>
                  <Button
                    variant={simOffline ? 'default' : 'secondary'}
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        const next = await toggleSimulateOffline()
                        return `Simulate offline is now ${next ? 'ON' : 'OFF'}.`
                      })
                    }
                  >
                    {simOffline ? 'On' : 'Off'}
                  </Button>
                </div>

                <div className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[15px] font-medium text-foreground">Replay last packet</p>
                    <p className="text-[12px] text-muted-foreground">Verifies idempotency (duplicate ignored).</p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        const res = await replayLastSyncedPacket()
                        return `Replay result: ${res.status}`
                      })
                    }
                  >
                    Replay
                  </Button>
                </div>

                <div className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[15px] font-medium text-foreground">Create conflict</p>
                    <p className="text-[12px] text-muted-foreground">Triggers a version mismatch on server.</p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        await triggerDemoConflict()
                        return 'Conflict created. Open History to resolve.'
                      })
                    }
                  >
                    Inject
                  </Button>
                </div>

                <div className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[15px] font-medium text-destructive">Clear local data</p>
                    <p className="text-[12px] text-muted-foreground">Removes local IndexedDB records.</p>
                  </div>
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        await clearLocalDatabase()
                        return 'Local database cleared.'
                      })
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Clear</span>
                  </Button>
                </div>
              </Card>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
