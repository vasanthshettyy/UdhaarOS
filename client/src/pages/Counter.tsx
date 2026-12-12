import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Package, ReceiptText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { db } from '@/db/dexie'
import { adjustStockLocal, recordCashPaymentLocal, recordCreditSaleLocal } from '@/db/mutations'
import { seedSampleKiranaStore } from '@/db/seed'

export default function Counter() {
  const customers = useLiveQuery(() => db.customers.orderBy('name').toArray(), [], [])
  const products = useLiveQuery(() => db.products.orderBy('name').toArray(), [], [])
  const entries = useLiveQuery(() => db.ledgerEntries.orderBy('createdAt').reverse().toArray(), [], [])

  const [customerId, setCustomerId] = useState('')
  const [type, setType] = useState<'CREDIT_SALE' | 'CASH_PAYMENT'>('CREDIT_SALE')
  const [productId, setProductId] = useState('')
  const [qty, setQty] = useState('1')
  const [cashAmount, setCashAmount] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [seeding, setSeeding] = useState(false)

  const selectedProduct = products.find((p) => p.id === productId)
  const numericQty = Math.max(1, Number(qty) || 1)
  const computedTotal =
    type === 'CREDIT_SALE'
      ? Math.round(numericQty * (selectedProduct?.price ?? 0) * 100) / 100
      : Math.round((Number(cashAmount) || 0) * 100) / 100

  const customerMap = new Map(customers.map((c) => [c.id, c.name]))
  const totalToCollect = customers.reduce((sum, c) => sum + (c.balance > 0 ? c.balance : 0), 0)
  const totalLimit = customers.reduce((sum, c) => sum + (c.creditLimit > 0 ? c.creditLimit : 0), 0)
  const utilizationPct = totalLimit > 0 ? Math.min(100, Math.round((totalToCollect / totalLimit) * 100)) : 0

  const now = new Date()
  const todayStr = now.toISOString().slice(0, 10)
  const monthStr = now.toISOString().slice(0, 7)

  const todayCredit = entries
    .filter((e) => e.type === 'CREDIT_SALE' && e.createdAt.startsWith(todayStr))
    .reduce((sum, e) => sum + e.amount, 0)
  const todayCash = entries
    .filter((e) => e.type === 'CASH_PAYMENT' && e.createdAt.startsWith(todayStr))
    .reduce((sum, e) => sum + e.amount, 0)
  const monthCredit = entries
    .filter((e) => e.type === 'CREDIT_SALE' && e.createdAt.startsWith(monthStr))
    .reduce((sum, e) => sum + e.amount, 0)
  const monthCash = entries
    .filter((e) => e.type === 'CASH_PAYMENT' && e.createdAt.startsWith(monthStr))
    .reduce((sum, e) => sum + e.amount, 0)

  const lowStockProducts = products.filter((p) => p.stockQty <= p.lowStockThreshold)
  const topCustomers = [...customers]
    .filter((c) => c.balance > 0)
    .sort((a, b) => b.balance - a.balance)
    .slice(0, 5)

  const isEmpty = customers.length === 0 && products.length === 0 && entries.length === 0

  const handleLoadSample = async () => {
    setSeeding(true)
    try {
      await seedSampleKiranaStore()
    } finally {
      setSeeding(false)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!customerId) {
      setError('Select a customer first.')
      return
    }
    try {
      if (type === 'CREDIT_SALE') {
        if (!selectedProduct) {
          setError('Select a product for the bill.')
          return
        }
        await recordCreditSaleLocal({
          customerId,
          items: [
            {
              productId: selectedProduct.id,
              productName: selectedProduct.name,
              qty: numericQty,
              unitPrice: selectedProduct.price,
              lineTotal: computedTotal,
            },
          ],
          note,
        })
        setQty('1')
      } else {
        await recordCashPaymentLocal({
          customerId,
          amount: computedTotal,
          note,
        })
        setCashAmount('')
      }
      setNote('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record entry.')
    }
  }

  return (
    <section className="flex flex-col">
      <div className="bg-primary text-primary-foreground px-4 lg:px-8 pt-2 pb-10 space-y-5">
        <div className="max-w-5xl mx-auto space-y-5">
          <div className="flex items-end justify-between gap-4">
            <div className="space-y-0.5">
              <h1 className="text-[26px] lg:text-[30px] font-bold tracking-tight">Home</h1>
              <p className="text-[13px] text-white/75">Counter summary</p>
            </div>
            {isEmpty && (
              <Button
                size="sm"
                disabled={seeding}
                onClick={() => void handleLoadSample()}
                className="bg-white text-primary hover:bg-white/90"
              >
                {seeding ? 'Loading...' : 'Load sample store'}
              </Button>
            )}
          </div>

          <div className="grid grid-cols-[1fr_1px_1fr] items-center gap-4 lg:gap-8">
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 text-[12px] text-white/80">
                <ArrowUpRight className="h-3.5 w-3.5" />
                <span>Total to collect</span>
              </div>
              <p className="text-[24px] lg:text-[30px] font-bold tabular-nums">
                ₹{totalToCollect.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>
            <div className="h-10 bg-white/25" />
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 text-[12px] text-white/80">
                <ArrowDownLeft className="h-3.5 w-3.5" />
                <span>This month received</span>
              </div>
              <p className="text-[24px] lg:text-[30px] font-bold tabular-nums">
                ₹{monthCash.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>
          </div>

          <div className="h-7 rounded-full bg-white flex items-center overflow-hidden p-0.5">
            <div
              className="h-full min-w-[52px] rounded-full bg-[#1D1D1F] text-white text-[11px] font-semibold flex items-center justify-center px-2.5 tabular-nums transition-all"
              style={{ width: `${Math.max(12, utilizationPct)}%` }}
            >
              {utilizationPct}%
            </div>
            <span className="ml-auto pr-3 text-[12px] font-medium text-foreground tabular-nums">
              ₹{totalLimit.toLocaleString('en-IN')} limit
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="rounded-2xl bg-white text-foreground p-3">
              <p className="text-[11px] text-muted-foreground">Today udhaar</p>
              <p className="text-[16px] font-bold tabular-nums">₹{todayCredit.toFixed(2)}</p>
            </div>
            <div className="rounded-2xl bg-white/15 text-white p-3">
              <p className="text-[11px] text-white/80">Today cash</p>
              <p className="text-[16px] font-bold tabular-nums">₹{todayCash.toFixed(2)}</p>
            </div>
            <div className="rounded-2xl bg-white/15 text-white p-3">
              <p className="text-[11px] text-white/80">Month udhaar</p>
              <p className="text-[16px] font-bold tabular-nums">₹{monthCredit.toFixed(2)}</p>
            </div>
            <div className="rounded-2xl bg-white/15 text-white p-3">
              <p className="text-[11px] text-white/80">Month cash</p>
              <p className="text-[16px] font-bold tabular-nums">₹{monthCash.toFixed(2)}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="-mt-6 rounded-t-[32px] bg-card flex-1 px-4 lg:px-8 pt-6 pb-8">
        <div className="max-w-5xl mx-auto space-y-6">
          {isEmpty && (
            <Card className="p-6 text-center rounded-2xl border-border/60 space-y-3">
              <h2 className="text-[17px] font-semibold text-foreground">No store data yet</h2>
              <p className="text-[14px] text-muted-foreground">
                Load sample customers, products, and ledger entries to try Udhaar OS.
              </p>
              <Button disabled={seeding} onClick={() => void handleLoadSample()}>
                {seeding ? 'Loading...' : 'Load sample store'}
              </Button>
            </Card>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-[0.95fr_1.05fr] gap-6">
            <form onSubmit={handleSubmit} className="space-y-3">
              <h2 className="text-[17px] font-semibold text-foreground">Quick entry</h2>
              <Card className="p-4 space-y-4 rounded-2xl border-border/60">
                <SegmentedControl
                  value={type}
                  onChange={(next) => {
                    setType(next)
                    setError(null)
                  }}
                  options={[
                    { value: 'CREDIT_SALE', label: 'Udhaar' },
                    { value: 'CASH_PAYMENT', label: 'Cash payment' },
                  ]}
                />

                <div className="space-y-1.5">
                  <Label htmlFor="counter-customer" className="px-1">
                    Customer
                  </Label>
                  <select
                    id="counter-customer"
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    className="flex min-h-11 w-full rounded-full bg-secondary px-4 text-[15px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">Select customer...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} (₹{c.balance.toFixed(2)})
                      </option>
                    ))}
                  </select>
                </div>

                {type === 'CREDIT_SALE' ? (
                  <div className="grid grid-cols-[1fr_92px] gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="counter-product" className="px-1">
                        Product
                      </Label>
                      <select
                        id="counter-product"
                        value={productId}
                        onChange={(e) => setProductId(e.target.value)}
                        className="flex min-h-11 w-full rounded-full bg-secondary px-4 text-[15px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <option value="">Select item...</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} — ₹{p.price}/{p.unit} ({p.stockQty} left)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="counter-qty" className="px-1">
                        Qty
                      </Label>
                      <Input
                        id="counter-qty"
                        type="number"
                        min="1"
                        max={selectedProduct?.stockQty || undefined}
                        value={qty}
                        onChange={(e) => setQty(e.target.value)}
                        className="tabular-nums text-center"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="counter-cash" className="px-1">
                      Amount received (₹)
                    </Label>
                    <Input
                      id="counter-cash"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={cashAmount}
                      onChange={(e) => setCashAmount(e.target.value)}
                      className="text-[17px] font-semibold tabular-nums"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="counter-note" className="px-1">
                    Note (optional)
                  </Label>
                  <Input
                    id="counter-note"
                    type="text"
                    placeholder="Morning groceries"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </div>

                <div className="flex items-center justify-between pt-1 px-1">
                  <span className="text-[14px] text-muted-foreground">Total</span>
                  <span className="text-[22px] font-bold text-foreground tabular-nums">
                    ₹{computedTotal.toFixed(2)}
                  </span>
                </div>

                {error && (
                  <p role="alert" className="text-[13px] text-destructive px-1">
                    {error}
                  </p>
                )}

                <Button type="submit" size="lg" className="w-full">
                  {type === 'CREDIT_SALE' ? 'Save credit bill' : 'Record payment'}
                </Button>
              </Card>
            </form>

            <div className="space-y-6">
              {topCustomers.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h2 className="text-[17px] font-semibold text-foreground">Top balances</h2>
                    <Link to="/customers" className="text-[13px] font-medium text-primary">
                      See all
                    </Link>
                  </div>
                  <div className="divide-y divide-border/60">
                    {topCustomers.map((c) => (
                      <Link
                        key={c.id}
                        to={`/customers/${c.id}`}
                        className="py-2.5 flex items-center justify-between gap-3 hover:bg-secondary/40 px-2 -mx-2 rounded-xl"
                      >
                        <div className="min-w-0">
                          <p className="text-[15px] font-semibold text-foreground truncate">
                            {c.name}
                          </p>
                          <p className="text-[12px] text-muted-foreground">{c.syncStatus}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[15px] font-bold tabular-nums text-foreground">
                            ₹{c.balance.toFixed(2)}
                          </span>
                          <ChevronRight className="h-4 w-4 text-muted-foreground" />
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {lowStockProducts.length > 0 && (
                <div className="space-y-2">
                  <h2 className="text-[17px] font-semibold text-foreground">
                    Low stock ({lowStockProducts.length})
                  </h2>
                  <div className="divide-y divide-border/60">
                    {lowStockProducts.map((p) => (
                      <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="h-9 w-9 rounded-full bg-warning-soft text-warning flex items-center justify-center shrink-0">
                            <Package className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-[14px] font-semibold text-foreground truncate">
                              {p.name}
                            </p>
                            <p className="text-[12px] text-warning tabular-nums">
                              {p.stockQty} {p.unit} left (min {p.lowStockThreshold})
                            </p>
                          </div>
                        </div>
                        <Button
                          variant="tinted"
                          size="sm"
                          onClick={() =>
                            void adjustStockLocal({
                              productId: p.id,
                              deltaQty: 10,
                              reason: 'Quick restock',
                            })
                          }
                        >
                          Restock +10
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <h2 className="text-[17px] font-semibold text-foreground">
                  Recent transactions ({entries.slice(0, 6).length})
                </h2>
                {entries.length === 0 ? (
                  <Card className="p-6 text-center rounded-2xl border-border/60 text-[14px] text-muted-foreground">
                    No entries recorded yet.
                  </Card>
                ) : (
                  <div className="divide-y divide-border/60">
                    {entries.slice(0, 6).map((entry) => {
                      const isPayment = entry.type === 'CASH_PAYMENT'
                      return (
                        <div
                          key={entry.id}
                          className="py-2.5 grid grid-cols-[40px_1fr_auto] items-center gap-3"
                        >
                          <div
                            className={`h-10 w-10 rounded-full flex items-center justify-center ${
                              isPayment
                                ? 'bg-success-soft text-success'
                                : 'bg-secondary text-primary'
                            }`}
                          >
                            {isPayment ? (
                              <ArrowDownLeft className="h-4 w-4" />
                            ) : (
                              <ReceiptText className="h-4 w-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-[14px] font-semibold text-foreground truncate">
                              {customerMap.get(entry.customerId) || 'Customer'}
                            </p>
                            <p className="text-[12px] text-muted-foreground tabular-nums">
                              {new Date(entry.createdAt).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                              })}{' '}
                              · {entry.syncStatus}
                            </p>
                          </div>
                          <span
                            className={`text-[14px] font-bold tabular-nums ${
                              isPayment ? 'text-success' : 'text-foreground'
                            }`}
                          >
                            {isPayment ? '-' : '+'}₹{entry.amount.toFixed(2)}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
