import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Package } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { db } from '@/db/dexie'
import { adjustStockLocal, upsertProductLocal } from '@/db/mutations'

export default function Inventory() {
  const products = useLiveQuery(() => db.products.orderBy('updatedAt').reverse().toArray(), [], [])
  const [name, setName] = useState('')
  const [sku, setSku] = useState('')
  const [unit, setUnit] = useState('kg')
  const [price, setPrice] = useState('')
  const [stockQty, setStockQty] = useState('')
  const [lowStockThreshold, setLowStockThreshold] = useState('5')
  const [filter, setFilter] = useState<'all' | 'low'>('all')
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)

  const lowCount = products.filter((p) => p.stockQty <= p.lowStockThreshold).length
  const filtered = products.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.sku.toLowerCase().includes(search.toLowerCase())
    const matchesFilter = filter === 'all' || p.stockQty <= p.lowStockThreshold
    return matchesSearch && matchesFilter
  })

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!name.trim() || !sku.trim()) {
      setError('Enter product name and SKU.')
      return
    }
    try {
      await upsertProductLocal({
        name,
        sku,
        unit,
        price: Number(price) || 0,
        stockQty: Number(stockQty) || 0,
        lowStockThreshold: Number(lowStockThreshold) || 5,
      })
      setName('')
      setSku('')
      setPrice('')
      setStockQty('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save product.')
    }
  }

  return (
    <section className="flex flex-col">
      <div className="bg-primary text-primary-foreground px-4 lg:px-8 pt-2 pb-10">
        <div className="max-w-5xl mx-auto flex items-end justify-between gap-4">
          <div className="space-y-0.5">
            <h1 className="text-[26px] lg:text-[30px] font-bold tracking-tight">Stock</h1>
            <p className="text-[13px] text-white/75">{products.length} products</p>
          </div>
          <div className="text-right">
            <p className="text-[12px] text-white/75">Low stock</p>
            <p className="text-[22px] font-bold tabular-nums">{lowCount} items</p>
          </div>
        </div>
      </div>

      <div className="-mt-6 rounded-t-[32px] bg-card flex-1 px-4 lg:px-8 pt-6 pb-8">
        <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-[0.85fr_1.15fr] gap-6">
          <form onSubmit={handleSubmit} className="space-y-3">
            <h2 className="text-[17px] font-semibold text-foreground">Add product</h2>
            <Card className="p-4 space-y-3 rounded-2xl border-border/60">
              <div className="space-y-1.5">
                <Label htmlFor="prod-name" className="px-1">
                  Product name
                </Label>
                <Input
                  id="prod-name"
                  type="text"
                  placeholder="Sona Masoori Rice"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="prod-sku" className="px-1">
                    SKU
                  </Label>
                  <Input
                    id="prod-sku"
                    type="text"
                    placeholder="RICE-SM-01"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="prod-unit" className="px-1">
                    Unit
                  </Label>
                  <Input
                    id="prod-unit"
                    type="text"
                    placeholder="kg"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="prod-price" className="px-1">
                    Price (₹)
                  </Label>
                  <Input
                    id="prod-price"
                    type="number"
                    min="0"
                    step="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="prod-qty" className="px-1">
                    Qty
                  </Label>
                  <Input
                    id="prod-qty"
                    type="number"
                    value={stockQty}
                    onChange={(e) => setStockQty(e.target.value)}
                    className="tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="prod-threshold" className="px-1">
                    Min alert
                  </Label>
                  <Input
                    id="prod-threshold"
                    type="number"
                    value={lowStockThreshold}
                    onChange={(e) => setLowStockThreshold(e.target.value)}
                    className="tabular-nums"
                  />
                </div>
              </div>
              {error && (
                <p role="alert" className="text-[13px] text-destructive px-1">
                  {error}
                </p>
              )}
              <Button type="submit" size="lg" className="w-full">
                Save product
              </Button>
            </Card>
          </form>

          <div className="space-y-3">
            <SegmentedControl
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: 'All items' },
                { value: 'low', label: `Low stock (${lowCount})` },
              ]}
            />

            <Input
              type="search"
              placeholder="Search product or SKU"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            {filtered.length === 0 ? (
              <Card className="p-8 text-center rounded-2xl border-border/60 text-[15px] text-muted-foreground">
                No products match.
              </Card>
            ) : (
              <div className="divide-y divide-border/60">
                {filtered.map((p) => {
                  const isLow = p.stockQty <= p.lowStockThreshold
                  return (
                    <div
                      key={p.id}
                      className="py-3 grid grid-cols-[44px_1fr_auto] items-center gap-3"
                    >
                      <div
                        className={`h-11 w-11 rounded-full flex items-center justify-center ${
                          p.stockQty <= 0
                            ? 'bg-danger-soft text-destructive'
                            : isLow
                              ? 'bg-warning-soft text-warning'
                              : 'bg-secondary text-primary'
                        }`}
                      >
                        <Package className="h-5 w-5" />
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <p className="text-[15px] font-semibold text-foreground truncate">
                          {p.name}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[12px] text-muted-foreground tabular-nums">
                            {p.sku} · ₹{p.price}/{p.unit}
                          </span>
                          <Badge
                            variant={p.stockQty <= 0 ? 'danger' : isLow ? 'lowStock' : 'received'}
                            className="tabular-nums"
                          >
                            {p.stockQty} {p.unit} {isLow ? 'low' : 'ok'}
                          </Badge>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          variant="secondary"
                          size="icon"
                          onClick={() =>
                            void adjustStockLocal({ productId: p.id, deltaQty: -1, reason: 'Counter adjust' })
                          }
                        >
                          -1
                        </Button>
                        <Button
                          variant="tinted"
                          size="icon"
                          onClick={() =>
                            void adjustStockLocal({ productId: p.id, deltaQty: 5, reason: 'Restock' })
                          }
                        >
                          +5
                        </Button>
                      </div>
                    </div>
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
