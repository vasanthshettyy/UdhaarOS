import type { ProductWithUsage } from '../../db/queries'
import { getAppMeta, setAppMeta } from '../../db/sqlite'
import type { LedgerEntry } from '../../types/contract'

export const CATEGORY_PRESETS = [
  'Grains & Dal',
  'Oil & Ghee',
  'Dairy & Tea',
  'Spices & Masala',
  'Snacks & Biscuits',
  'Soap & Home',
  'General',
] as const

const CATEGORY_META_KEY = 'product_categories'

export interface InventoryInsightItem {
  product: ProductWithUsage
  unitsSold: number
  revenue: number
  stockValue: number
  status: 'DEAD STOCK' | 'SLOW MOVING' | 'ACTIVE'
}

export interface InventoryInsights {
  highestSelling: InventoryInsightItem[]
  lowestAndDeadStock: InventoryInsightItem[]
  outOfStock: ProductWithUsage[]
  lowStock: ProductWithUsage[]
}

export async function getProductCategoryMap(): Promise<Record<string, string>> {
  const map = await getAppMeta<Record<string, string>>(CATEGORY_META_KEY)
  return map ?? {}
}

export async function saveProductCategory(productId: string, category: string): Promise<void> {
  const map = await getProductCategoryMap()
  map[productId] = category
  await setAppMeta(CATEGORY_META_KEY, map)
}

export function inferProductCategory(
  name: string,
  sku: string,
  customMap?: Record<string, string>,
  productId?: string,
): string {
  if (productId && customMap?.[productId]) return customMap[productId]
  const text = `${name} ${sku}`.toLowerCase()
  if (/(rice|atta|flour|rava|sooji|maida|wheat|poha|dal|pulses|moong|toor|chana|urad)/.test(text)) {
    return 'Grains & Dal'
  }
  if (/(oil|ghee|butter|sunflower)/.test(text)) return 'Oil & Ghee'
  if (/(milk|curd|paneer|dairy|cheese|tea|chai|coffee)/.test(text)) return 'Dairy & Tea'
  if (/(masala|turmeric|haldi|chilli|jeera|cumin|salt|sugar|jaggery|spice)/.test(text)) {
    return 'Spices & Masala'
  }
  if (/(biscuit|noodles|maggi|snack|chips|parle|britannia|drink|juice|cola)/.test(text)) {
    return 'Snacks & Biscuits'
  }
  if (/(soap|shampoo|detergent|surf|toothpaste|colgate|lifebuoy|dove|wash)/.test(text)) {
    return 'Soap & Home'
  }
  return 'General'
}

export function computeInventoryInsights(
  products: ProductWithUsage[],
  entries: LedgerEntry[],
): InventoryInsights {
  const byId = new Map<string, { unitsSold: number; revenue: number }>()
  const nameToId = new Map(products.map((p) => [p.name.trim().toLowerCase(), p.id]))

  for (const entry of entries) {
    if (entry.type !== 'CREDIT_SALE') continue
    for (const item of entry.items) {
      const targetId =
        (item.productId && products.some((p) => p.id === item.productId) ? item.productId : null) ??
        nameToId.get(item.productName.trim().toLowerCase())
      if (!targetId) continue
      const cur = byId.get(targetId) ?? { unitsSold: 0, revenue: 0 }
      cur.unitsSold += Number(item.qty || 0)
      cur.revenue += Number(item.lineTotal || 0)
      byId.set(targetId, cur)
    }
  }

  const enriched: InventoryInsightItem[] = products.map((product) => {
    const stat = byId.get(product.id) ?? { unitsSold: 0, revenue: 0 }
    return {
      product,
      unitsSold: stat.unitsSold,
      revenue: stat.revenue,
      stockValue: product.stockQty * product.price,
      status: stat.unitsSold === 0 ? 'DEAD STOCK' : stat.unitsSold <= 3 ? 'SLOW MOVING' : 'ACTIVE',
    }
  })

  const highestSelling = enriched
    .filter((item) => item.unitsSold > 0)
    .sort((a, b) => b.unitsSold - a.unitsSold)

  const lowestAndDeadStock = [...enriched]
    .sort((a, b) => a.unitsSold - b.unitsSold || b.stockValue - a.stockValue)
    .map((item) => ({
      ...item,
      status: (item.unitsSold === 0 ? 'DEAD STOCK' : 'SLOW MOVING') as InventoryInsightItem['status'],
    }))

  return {
    highestSelling,
    lowestAndDeadStock,
    outOfStock: products.filter((p) => p.stockQty <= 0),
    lowStock: products.filter((p) => p.stockQty > 0 && p.stockQty <= p.lowStockThreshold),
  }
}

