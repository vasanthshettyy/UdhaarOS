import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Sheet } from '@/components/ui/sheet'
import VoiceEntryButton from '@/features/voice/VoiceEntryButton'
import { db } from '@/db/dexie'
import { recordCashPaymentLocal, recordCreditSaleLocal } from '@/db/mutations'

interface NewBillSheetProps {
  open: boolean
  onClose: () => void
  initialCustomerId?: string
  initialMode?: 'CREDIT_SALE' | 'CASH_PAYMENT'
}

export function NewBillSheet({
  open,
  onClose,
  initialCustomerId = '',
  initialMode = 'CREDIT_SALE',
}: NewBillSheetProps) {
  const customers = useLiveQuery(() => db.customers.orderBy('name').toArray(), [], [])
  const products = useLiveQuery(() => db.products.orderBy('name').toArray(), [], [])

  const [mode, setMode] = useState<'CREDIT_SALE' | 'CASH_PAYMENT'>(initialMode)
  const [customerId, setCustomerId] = useState(initialCustomerId)
  const [cart, setCart] = useState<Record<string, number>>({})
  const [cashAmount, setCashAmount] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setMode(initialMode)
      setCustomerId(initialCustomerId)
      setCart({})
      setCashAmount('')
      setNote('')
      setError(null)
    }
  }, [open, initialCustomerId, initialMode])

  const selectedCustomer = customers.find((c) => c.id === customerId)

  const cartItems = Object.entries(cart)
    .filter(([, qty]) => qty > 0)
    .map(([productId, qty]) => {
      const product = products.find((p) => p.id === productId)
      if (!product) return null
      const lineTotal = Math.round(product.price * qty * 100) / 100
      return {
        productId: product.id,
        productName: product.name,
        qty,
        unitPrice: product.price,
        lineTotal,
      }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)

  const billTotal =
    mode === 'CREDIT_SALE'
      ? Math.round(cartItems.reduce((sum, item) => sum + item.lineTotal, 0) * 100) / 100
      : Math.round((Number(cashAmount) || 0) * 100) / 100

  const balanceBefore = selectedCustomer?.balance ?? 0
  const balanceAfter =
    mode === 'CREDIT_SALE'
      ? Math.round((balanceBefore + billTotal) * 100) / 100
      : Math.round((balanceBefore - billTotal) * 100) / 100

  const updateCartQty = (productId: string, maxStock: number, delta: number) => {
    setCart((prev) => {
      const next = Math.max(0, Math.min(maxStock, (prev[productId] || 0) + delta))
      return { ...prev, [productId]: next }
    })
  }

  const handleConfirm = async () => {
    setError(null)
    if (!customerId) {
      setError('Select a customer first.')
      return
    }
    if (mode === 'CREDIT_SALE' && cartItems.length === 0) {
      setError('Tap at least one product to add to the bill.')
      return
    }
    if (mode === 'CASH_PAYMENT' && billTotal <= 0) {
      setError('Enter an amount greater than zero.')
      return
    }

    setSaving(true)
    try {
      if (mode === 'CREDIT_SALE') {
        await recordCreditSaleLocal({
          customerId,
          items: cartItems,
          note,
        })
      } else {
        await recordCashPaymentLocal({
          customerId,
          amount: billTotal,
          note,
        })
      }
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save entry.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={open} title={mode === 'CREDIT_SALE' ? 'New bill' : 'Take payment'} onClose={onClose}>
      <div className="space-y-4">
        <SegmentedControl
          value={mode}
          onChange={(next) => {
            setMode(next)
            setError(null)
          }}
          options={[
            { value: 'CREDIT_SALE', label: 'Udhaar' },
            { value: 'CASH_PAYMENT', label: 'Cash payment' },
          ]}
        />

        <VoiceEntryButton
          customers={customers}
          products={products}
          onParsed={(result) => {
            if (result.customerId) setCustomerId(result.customerId)
            if (result.productId) {
              setMode('CREDIT_SALE')
              const prod = products.find((p) => p.id === result.productId)
              if (prod) {
                setCart((prev) => ({
                  ...prev,
                  [prod.id]: Math.min(prod.stockQty, Math.max(1, result.qty || 1)),
                }))
              }
            }
          }}
        />

        <div className="space-y-1.5">
          <Label htmlFor="sheet-customer" className="px-1">
            Customer
          </Label>
          <select
            id="sheet-customer"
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

        {mode === 'CREDIT_SALE' ? (
          <div className="space-y-2">
            <Label className="px-1">Tap products to add</Label>
            <div className="max-h-56 overflow-y-auto rounded-2xl border border-border/60 divide-y divide-border/60">
              {products.length === 0 ? (
                <p className="p-4 text-[14px] text-muted-foreground text-center">
                  No products in stock yet.
                </p>
              ) : (
                products.map((p) => {
                  const qty = cart[p.id] || 0
                  const outOfStock = p.stockQty <= 0
                  return (
                    <div
                      key={p.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        disabled={outOfStock}
                        onClick={() => updateCartQty(p.id, p.stockQty, 1)}
                        className="flex-1 min-w-0 text-left disabled:opacity-45 cursor-pointer"
                      >
                        <p className="text-[14px] font-semibold text-foreground truncate">
                          {p.name}
                        </p>
                        <p className="text-[12px] text-muted-foreground tabular-nums">
                          ₹{p.price}/{p.unit} · {p.stockQty} left
                        </p>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {qty > 0 && (
                          <button
                            type="button"
                            onClick={() => updateCartQty(p.id, p.stockQty, -1)}
                            aria-label={`Remove one ${p.name}`}
                            className="h-9 w-9 rounded-full bg-secondary flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                        )}
                        {qty > 0 && (
                          <span className="w-6 text-center text-[14px] font-bold tabular-nums">
                            {qty}
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={outOfStock || qty >= p.stockQty}
                          onClick={() => updateCartQty(p.id, p.stockQty, 1)}
                          aria-label={`Add one ${p.name}`}
                          className="h-9 w-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="sheet-cash" className="px-1">
              Amount received (₹)
            </Label>
            <Input
              id="sheet-cash"
              type="number"
              min="0"
              step="0.01"
              placeholder="0.00"
              value={cashAmount}
              onChange={(e) => setCashAmount(e.target.value)}
              className="text-[18px] font-bold tabular-nums"
            />
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="sheet-note" className="px-1">
            Note (optional)
          </Label>
          <Input
            id="sheet-note"
            type="text"
            placeholder="Morning groceries"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <div className="rounded-2xl bg-secondary p-3.5 space-y-1.5">
          <div className="flex items-center justify-between text-[13px] text-muted-foreground">
            <span>Balance before</span>
            <span className="tabular-nums">₹{balanceBefore.toFixed(2)}</span>
          </div>
          <div className="flex items-center justify-between text-[13px] text-muted-foreground">
            <span>{mode === 'CREDIT_SALE' ? 'Bill total' : 'Payment'}</span>
            <span className="tabular-nums font-semibold text-foreground">
              {mode === 'CREDIT_SALE' ? '+' : '-'}₹{billTotal.toFixed(2)}
            </span>
          </div>
          <div className="h-px bg-border my-1" />
          <div className="flex items-center justify-between text-[15px] font-bold text-foreground">
            <span>Balance after</span>
            <span className="tabular-nums">₹{balanceAfter.toFixed(2)}</span>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-[13px] text-destructive px-1">
            {error}
          </p>
        )}

        <Button
          type="button"
          size="lg"
          disabled={saving}
          onClick={() => void handleConfirm()}
          className="w-full"
        >
          {saving
            ? 'Saving...'
            : mode === 'CREDIT_SALE'
              ? `Confirm bill · ₹${billTotal.toFixed(2)}`
              : `Confirm payment · ₹${billTotal.toFixed(2)}`}
        </Button>
      </div>
    </Sheet>
  )
}
