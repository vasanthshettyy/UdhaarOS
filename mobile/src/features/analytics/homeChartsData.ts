import type { Customer, LedgerEntry, Product } from '../../types/contract'
import { evaluateCustomerTrust } from '../credit/trustAdvisor'

export interface DailyCashflowPoint {
  dateKey: string
  dayIndex: number
  creditGiven: number
  cashCollected: number
  netFlow: number
  billCount: number
}

export interface TrustBucket {
  count: number
  totalDue: number
}

export interface TopMoverItem {
  id: string
  name: string
  unit: string
  unitsSold: number
  revenue: number
  stockQty: number
}

export interface HomeChartsData {
  last7Days: DailyCashflowPoint[]
  weekCreditTotal: number
  weekCashTotal: number
  collectionRatePct: number
  maxDailyValue: number
  trustBreakdown: {
    reliable: TrustBucket
    moderate: TrustBucket
    highRisk: TrustBucket
    totalReceivable: number
    totalCreditLimit: number
    overallUtilizationPct: number
  }
  stockOverview: {
    healthyCount: number
    lowCount: number
    emptyCount: number
    totalStockValue: number
    topProducts: TopMoverItem[]
  }
}

function toLocalDateKey(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function buildHomeChartsData(
  customers: Customer[],
  products: Product[],
  entries: LedgerEntry[],
): HomeChartsData {
  const now = new Date()
  const dayBuckets = new Map<string, DailyCashflowPoint>()
  const last7Days: DailyCashflowPoint[] = []

  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset)
    const key = toLocalDateKey(d.toISOString())
    const point: DailyCashflowPoint = {
      dateKey: key,
      dayIndex: d.getDay(),
      creditGiven: 0,
      cashCollected: 0,
      netFlow: 0,
      billCount: 0,
    }
    dayBuckets.set(key, point)
    last7Days.push(point)
  }

  const entriesByCustomer = new Map<string, LedgerEntry[]>()
  const soldByProduct = new Map<string, { unitsSold: number; revenue: number; name: string }>()

  for (const entry of entries) {
    const cList = entriesByCustomer.get(entry.customerId) ?? []
    cList.push(entry)
    entriesByCustomer.set(entry.customerId, cList)

    const dayPoint = dayBuckets.get(toLocalDateKey(entry.createdAt))
    if (dayPoint) {
      dayPoint.billCount += 1
      if (entry.type === 'CREDIT_SALE') {
        dayPoint.creditGiven += entry.amount
      } else {
        dayPoint.cashCollected += entry.amount
      }
    }

    if (entry.type === 'CREDIT_SALE') {
      for (const item of entry.items) {
        if (!item.productId) continue
        const cur = soldByProduct.get(item.productId) ?? {
          unitsSold: 0,
          revenue: 0,
          name: item.productName,
        }
        cur.unitsSold += Number(item.qty || 0)
        cur.revenue += Number(item.lineTotal || 0)
        soldByProduct.set(item.productId, cur)
      }
    }
  }

  let weekCreditTotal = 0
  let weekCashTotal = 0
  let maxDailyValue = 100

  for (const pt of last7Days) {
    pt.netFlow = pt.cashCollected - pt.creditGiven
    weekCreditTotal += pt.creditGiven
    weekCashTotal += pt.cashCollected
    maxDailyValue = Math.max(maxDailyValue, pt.creditGiven, pt.cashCollected)
  }

  const collectionRatePct =
    weekCreditTotal > 0 ? Math.round((weekCashTotal / weekCreditTotal) * 100) : 100

  const reliable: TrustBucket = { count: 0, totalDue: 0 }
  const moderate: TrustBucket = { count: 0, totalDue: 0 }
  const highRisk: TrustBucket = { count: 0, totalDue: 0 }
  let totalReceivable = 0
  let totalCreditLimit = 0

  for (const customer of customers) {
    const due = Math.max(0, customer.balance)
    totalReceivable += due
    totalCreditLimit += Math.max(0, customer.creditLimit)
    const trust = evaluateCustomerTrust(customer, entriesByCustomer.get(customer.id) ?? [])
    if (trust.tier === 'Reliable') {
      reliable.count += 1
      reliable.totalDue += due
    } else if (trust.tier === 'Moderate') {
      moderate.count += 1
      moderate.totalDue += due
    } else {
      highRisk.count += 1
      highRisk.totalDue += due
    }
  }

  const overallUtilizationPct =
    totalCreditLimit > 0 ? Math.min(100, Math.round((totalReceivable / totalCreditLimit) * 100)) : 0

  let healthyCount = 0
  let lowCount = 0
  let emptyCount = 0
  let totalStockValue = 0

  for (const p of products) {
    totalStockValue += Math.max(0, p.stockQty) * Math.max(0, p.price)
    if (p.stockQty <= 0) emptyCount += 1
    else if (p.stockQty <= p.lowStockThreshold) lowCount += 1
    else healthyCount += 1
  }

  const productMap = new Map(products.map((p) => [p.id, p]))
  const topProducts: TopMoverItem[] = Array.from(soldByProduct.entries())
    .map(([id, stat]) => {
      const p = productMap.get(id)
      return {
        id,
        name: p?.name ?? stat.name,
        unit: p?.unit ?? 'pcs',
        unitsSold: stat.unitsSold,
        revenue: stat.revenue,
        stockQty: p?.stockQty ?? 0,
      }
    })
    .filter((item) => item.unitsSold > 0)
    .sort((a, b) => b.unitsSold - a.unitsSold)
    .slice(0, 4)

  return {
    last7Days,
    weekCreditTotal,
    weekCashTotal,
    collectionRatePct,
    maxDailyValue,
    trustBreakdown: {
      reliable,
      moderate,
      highRisk,
      totalReceivable,
      totalCreditLimit,
      overallUtilizationPct,
    },
    stockOverview: {
      healthyCount,
      lowCount,
      emptyCount,
      totalStockValue,
      topProducts,
    },
  }
}

