import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { usePrivacySettings } from '@/features/privacy/pinCrypto'
import { maskPhone } from '@/lib/format'
import { db } from '@/db/dexie'
import { upsertCustomerLocal } from '@/db/mutations'

export default function Customers() {
  const customers = useLiveQuery(() => db.customers.orderBy('updatedAt').reverse().toArray(), [], [])
  const { maskPii } = usePrivacySettings()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [creditLimit, setCreditLimit] = useState('5000')
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)

  const filtered = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.phone.toLowerCase().includes(search.toLowerCase()),
  )
  const totalBalance = customers.reduce((sum, c) => sum + Math.max(0, c.balance), 0)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!name.trim() || !phone.trim()) {
      setError('Enter customer name and phone number.')
      return
    }
    try {
      await upsertCustomerLocal({
        name,
        phone,
        creditLimit: Number(creditLimit) || 5000,
      })
      setName('')
      setPhone('')
      setCreditLimit('5000')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save customer.')
    }
  }

  return (
    <section className="flex flex-col">
      <div className="bg-primary text-primary-foreground px-4 lg:px-8 pt-2 pb-10">
        <div className="max-w-5xl mx-auto flex items-end justify-between gap-4">
          <div className="space-y-0.5">
            <h1 className="text-[26px] lg:text-[30px] font-bold tracking-tight">Customers</h1>
            <p className="text-[13px] text-white/75">{customers.length} accounts</p>
          </div>
          <div className="text-right">
            <p className="text-[12px] text-white/75">Outstanding</p>
            <p className="text-[22px] font-bold tabular-nums">
              ₹{totalBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>
        </div>
      </div>

      <div className="-mt-6 rounded-t-[32px] bg-card flex-1 px-4 lg:px-8 pt-6 pb-8">
        <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-[0.85fr_1.15fr] gap-6">
          <form onSubmit={handleSubmit} className="space-y-3">
            <h2 className="text-[17px] font-semibold text-foreground">Add customer</h2>
            <Card className="p-4 space-y-3 rounded-2xl border-border/60">
              <div className="space-y-1.5">
                <Label htmlFor="cust-name" className="px-1">
                  Name
                </Label>
                <Input
                  id="cust-name"
                  type="text"
                  placeholder="Ramesh Kumar"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cust-phone" className="px-1">
                  Phone
                </Label>
                <Input
                  id="cust-phone"
                  type="tel"
                  placeholder="9876543210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cust-limit" className="px-1">
                  Credit limit (₹)
                </Label>
                <Input
                  id="cust-limit"
                  type="number"
                  min="0"
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                  className="tabular-nums"
                />
              </div>
              {error && (
                <p role="alert" className="text-[13px] text-destructive px-1">
                  {error}
                </p>
              )}
              <Button type="submit" size="lg" className="w-full">
                Save customer
              </Button>
            </Card>
          </form>

          <div className="space-y-3">
            <Input
              type="search"
              placeholder="Search name or phone"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            {filtered.length === 0 ? (
              <Card className="p-8 text-center rounded-2xl border-border/60 text-[15px] text-muted-foreground">
                No customers found.
              </Card>
            ) : (
              <div className="divide-y divide-border/60">
                {filtered.map((c) => {
                  const ratio =
                    c.creditLimit > 0 ? Math.min(100, Math.max(0, (c.balance / c.creditLimit) * 100)) : 0
                  const overLimit = c.creditLimit > 0 && c.balance >= c.creditLimit
                  const initials = c.name
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()

                  return (
                    <Link
                      key={c.id}
                      to={`/customers/${c.id}`}
                      className="block py-3.5 space-y-2 hover:bg-secondary/40 rounded-xl px-2 -mx-2 transition-colors"
                    >
                      <div className="grid grid-cols-[44px_1fr_auto] items-center gap-3">
                        <div className="h-11 w-11 rounded-full bg-secondary text-primary font-semibold text-[14px] flex items-center justify-center">
                          {initials}
                        </div>

                        <div className="min-w-0 flex items-center gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-[15px] font-semibold text-foreground truncate">
                              {c.name}
                            </p>
                            <p className="text-[12px] text-muted-foreground tabular-nums">
                              {maskPhone(c.phone, maskPii)} · Limit ₹{c.creditLimit}
                            </p>
                          </div>
                          <div className="hidden sm:block h-7 w-px bg-border" />
                          <div className="hidden sm:block min-w-[74px] text-center">
                            <Badge
                              variant={
                                c.syncStatus === 'conflict'
                                  ? 'danger'
                                  : c.syncStatus === 'synced'
                                    ? 'received'
                                    : 'default'
                              }
                            >
                              {c.syncStatus}
                            </Badge>
                          </div>
                          <div className="hidden sm:block h-7 w-px bg-border" />
                        </div>

                        <div className="flex items-center gap-1.5">
                          <p
                            className={`text-[15px] font-bold tabular-nums text-right ${
                              overLimit ? 'text-destructive' : 'text-foreground'
                            }`}
                          >
                            ₹{c.balance.toFixed(2)}
                          </p>
                          <ChevronRight className="h-4 w-4 text-muted-foreground" />
                        </div>
                      </div>

                      <div className="pl-[56px] pr-5">
                        <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              overLimit ? 'bg-destructive' : ratio >= 80 ? 'bg-warning' : 'bg-primary'
                            }`}
                            style={{ width: `${ratio}%` }}
                          />
                        </div>
                      </div>
                    </Link>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
