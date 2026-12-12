import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/dexie'
import { recordCashPaymentLocal, recordCreditSaleLocal } from '../db/mutations'
import { seedSampleKiranaStore } from '../db/seed'

export default function Counter() {
  const customers = useLiveQuery(() => db.customers.orderBy('name').toArray(), [], [])
  const products = useLiveQuery(() => db.products.orderBy('name').toArray(), [], [])
  const entries = useLiveQuery(() => db.ledgerEntries.orderBy('createdAt').reverse().limit(20).toArray(), [], [])

  const [customerId, setCustomerId] = useState('')
  const [type, setType] = useState<'CREDIT_SALE' | 'CASH_PAYMENT'>('CREDIT_SALE')
  const [productId, setProductId] = useState('')
  const [qty, setQty] = useState('1')
  const [cashAmount, setCashAmount] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  const selectedProduct = products.find((p) => p.id === productId)
  const numericQty = Math.max(1, Number(qty) || 1)
  const computedTotal =
    type === 'CREDIT_SALE'
      ? Math.round(numericQty * (selectedProduct?.price ?? 0) * 100) / 100
      : Math.round((Number(cashAmount) || 0) * 100) / 100

  const customerMap = new Map(customers.map((c) => [c.id, c.name]))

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
          setError('Select a product for credit sale.')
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
    <section className="space-y-6">
      <div className="border-b border-border pb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] tracking-[0.14em] uppercase text-muted">COUNTER</p>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">
            Credit Sale &amp; Cash Payment
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void seedSampleKiranaStore()}
          className="min-h-10 px-3 bg-surface border border-border text-ink text-xs font-mono uppercase tracking-wider rounded-md hover:border-ink cursor-pointer"
        >
          Load Sample Store
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[0.9fr_1.1fr] gap-6">
        <form onSubmit={handleSubmit} className="border border-border bg-surface rounded-md p-5 space-y-4">
          <div className="grid grid-cols-2 p-1 bg-paper border border-border rounded-md">
            <button
              type="button"
              onClick={() => {
                setType('CREDIT_SALE')
                setError(null)
              }}
              className={`min-h-11 text-xs font-mono uppercase rounded-[4px] cursor-pointer ${
                type === 'CREDIT_SALE' ? 'bg-ink text-paper' : 'text-muted'
              }`}
            >
              Credit Sale
            </button>
            <button
              type="button"
              onClick={() => {
                setType('CASH_PAYMENT')
                setError(null)
              }}
              className={`min-h-11 text-xs font-mono uppercase rounded-[4px] cursor-pointer ${
                type === 'CASH_PAYMENT' ? 'bg-ink text-paper' : 'text-muted'
              }`}
            >
              Cash Payment
            </button>
          </div>

          <div>
            <label htmlFor="counter-customer" className="block text-xs font-medium text-ink mb-1">
              Customer
            </label>
            <select
              id="counter-customer"
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full min-h-11 px-3 bg-paper border border-border rounded-md text-sm"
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
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_100px] gap-3">
              <div>
                <label htmlFor="counter-product" className="block text-xs font-medium text-ink mb-1">
                  Product
                </label>
                <select
                  id="counter-product"
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="w-full min-h-11 px-3 bg-paper border border-border rounded-md text-sm"
                >
                  <option value="">Select product...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — ₹{p.price.toFixed(2)}/{p.unit} ({p.stockQty} left)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="counter-qty" className="block text-xs font-medium text-ink mb-1">
                  Qty
                </label>
                <input
                  id="counter-qty"
                  type="number"
                  min="1"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="w-full min-h-11 px-3 bg-paper border border-border rounded-md text-sm font-mono"
                />
              </div>
            </div>
          ) : (
            <div>
              <label htmlFor="counter-cash" className="block text-xs font-medium text-ink mb-1">
                Amount Received (₹)
              </label>
              <input
                id="counter-cash"
                type="number"
                min="0"
                step="0.01"
                placeholder="0.00"
                value={cashAmount}
                onChange={(e) => setCashAmount(e.target.value)}
                className="w-full min-h-11 px-3 bg-paper border border-border rounded-md text-sm font-mono"
              />
            </div>
          )}

          <div>
            <label htmlFor="counter-note" className="block text-xs font-medium text-ink mb-1">
              Note
            </label>
            <input
              id="counter-note"
              type="text"
              placeholder="Optional note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full min-h-11 px-3 bg-paper border border-border rounded-md text-sm"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs text-accent">
              {error}
            </p>
          )}

          <div className="pt-2 border-t border-border flex items-center justify-between font-mono text-sm">
            <span className="text-muted">TOTAL</span>
            <span className="font-semibold tabular-nums">₹{computedTotal.toFixed(2)}</span>
          </div>

          <button
            type="submit"
            className="w-full min-h-11 bg-accent text-white text-sm font-medium rounded-md hover:bg-[#BF3D0B] cursor-pointer"
          >
            {type === 'CREDIT_SALE' ? 'Record Credit Sale' : 'Record Cash Payment'}
          </button>
        </form>

        <div className="border border-border bg-surface rounded-md p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <span className="font-mono text-xs uppercase tracking-wider text-muted">
              RECENT COUNTER ENTRIES
            </span>
            <span className="font-mono text-xs text-muted">{entries.length}</span>
          </div>
          {entries.length === 0 ? (
            <p className="text-sm text-muted py-6">No entries recorded yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {entries.map((entry) => (
                <li key={entry.id} className="py-3 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium text-ink">
                      {customerMap.get(entry.customerId) || entry.customerId}
                    </p>
                    <p className="font-mono text-xs text-muted">
                      {entry.type} • {entry.syncStatus}
                    </p>
                  </div>
                  <span className="font-mono font-medium tabular-nums">
                    {entry.type === 'CREDIT_SALE' ? '+' : '-'}₹{entry.amount.toFixed(2)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}
