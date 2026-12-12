import { useEffect, useState } from 'react'
import { getDb, roundMoney, subscribeDbChanges } from './sqlite'
import type {
  AuditAction,
  AuditLog,
  Customer,
  LedgerEntry,
  Product,
  SyncMutation,
} from '../types/contract'

export interface ProductWithUsage extends Product {
  todayUsed: number
  todayOpeningStock: number
  isLowStock: boolean
}

export interface DashboardStats {
  totalReceivable: number
  todayCredit: number
  todayCash: number
  monthCredit: number
  monthCash: number
  lowStockProducts: ProductWithUsage[]
  pendingSyncCount: number
  conflictCount: number
}

function toLocalDateKey(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

async function computeTodayUsageMap(): Promise<Map<string, number>> {
  const db = await getDb()
  const todayKey = toLocalDateKey(new Date().toISOString())
  const [rawEntries, rawAdjustLogs] = await Promise.all([
    db.getAllAsync<Record<string, unknown>>('SELECT type, items, createdAt FROM ledger_entries'),
    db.getAllAsync<Record<string, unknown>>(
      "SELECT entityId, before, after, timestamp FROM audit_logs WHERE action = 'STOCK_ADJUST'",
    ),
  ])

  const usageMap = new Map<string, number>()

  for (const row of rawEntries) {
    const entryType = String(row.type)
    if (entryType !== 'CREDIT_SALE' && entryType !== 'CASH_SALE') continue
    if (toLocalDateKey(String(row.createdAt)) !== todayKey) continue
    const items = JSON.parse(String(row.items || '[]')) as LedgerEntry['items']
    for (const item of items) {
      const qty = Number(item.qty || 0)
      if (qty > 0 && item.productId) {
        usageMap.set(item.productId, (usageMap.get(item.productId) ?? 0) + qty)
      }
    }
  }

  for (const row of rawAdjustLogs) {
    if (toLocalDateKey(String(row.timestamp)) !== todayKey) continue
    const productId = String(row.entityId || '')
    if (!productId) continue
    const before = row.before ? (JSON.parse(String(row.before)) as Record<string, unknown>) : null
    const after = row.after ? (JSON.parse(String(row.after)) as Record<string, unknown>) : null
    const beforeQty = Number(before?.stockQty)
    const afterQty = Number(after?.stockQty)
    if (!Number.isNaN(beforeQty) && !Number.isNaN(afterQty)) {
      const delta = afterQty - beforeQty
      if (delta < 0) {
        usageMap.set(productId, (usageMap.get(productId) ?? 0) + Math.abs(delta))
      }
    }
  }

  return usageMap
}

function attachUsage(product: Product, usageMap: Map<string, number>): ProductWithUsage {
  const todayUsed = usageMap.get(product.id) ?? 0
  return {
    ...product,
    todayUsed,
    todayOpeningStock: product.stockQty + todayUsed,
    isLowStock: product.stockQty <= product.lowStockThreshold,
  }
}

export function useDbTick(): number {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    return subscribeDbChanges(() => setTick((prev) => prev + 1))
  }, [])
  return tick
}

function parseEntryRow(row: Record<string, unknown>): LedgerEntry {
  return {
    id: String(row.id),
    idempotencyKey: String(row.idempotencyKey),
    customerId: String(row.customerId),
    type: row.type as LedgerEntry['type'],
    amount: Number(row.amount),
    items: JSON.parse(String(row.items || '[]')) as LedgerEntry['items'],
    note: String(row.note || ''),
    createdAt: String(row.createdAt),
    syncStatus: row.syncStatus as LedgerEntry['syncStatus'],
  }
}

function parseAuditRow(row: Record<string, unknown>): AuditLog {
  return {
    id: String(row.id),
    action: row.action as AuditAction,
    entityType: row.entityType as AuditLog['entityType'],
    entityId: String(row.entityId),
    summary: String(row.summary),
    before: row.before ? (JSON.parse(String(row.before)) as Record<string, unknown>) : null,
    after: row.after ? (JSON.parse(String(row.after)) as Record<string, unknown>) : null,
    timestamp: String(row.timestamp),
    synced: Number(row.synced) === 1,
  }
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const db = await getDb()
  const [customers, products, entries, pendingRow, conflictRow, usageMap] = await Promise.all([
    db.getAllAsync<Customer>('SELECT * FROM customers'),
    db.getAllAsync<Product>('SELECT * FROM products'),
    db.getAllAsync<Record<string, unknown>>('SELECT * FROM ledger_entries'),
    db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) as count FROM sync_queue WHERE status = 'pending'",
    ),
    db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) as count FROM sync_queue WHERE status = 'conflict'",
    ),
    computeTodayUsageMap(),
  ])

  const now = new Date()
  const todayKey = toLocalDateKey(now.toISOString())
  const monthPrefix = todayKey.slice(0, 7)

  let totalReceivable = 0
  for (const c of customers) {
    if (c.balance > 0) totalReceivable += c.balance
  }

  let todayCredit = 0
  let todayCash = 0
  let monthCredit = 0
  let monthCash = 0

  for (const raw of entries) {
    const entry = parseEntryRow(raw)
    const entryKey = toLocalDateKey(entry.createdAt)
    const isToday = entryKey === todayKey
    const isMonth = entryKey.startsWith(monthPrefix)
    if (entry.type === 'CREDIT_SALE') {
      if (isToday) todayCredit += entry.amount
      if (isMonth) monthCredit += entry.amount
    } else {
      if (isToday) todayCash += entry.amount
      if (isMonth) monthCash += entry.amount
    }
  }

  const enrichedProducts = products.map((p) => attachUsage(p, usageMap))

  return {
    totalReceivable: roundMoney(totalReceivable),
    todayCredit: roundMoney(todayCredit),
    todayCash: roundMoney(todayCash),
    monthCredit: roundMoney(monthCredit),
    monthCash: roundMoney(monthCash),
    lowStockProducts: enrichedProducts.filter((p) => p.isLowStock),
    pendingSyncCount: pendingRow?.count ?? 0,
    conflictCount: conflictRow?.count ?? 0,
  }
}

export async function getCustomers(search: string): Promise<Customer[]> {
  const db = await getDb()
  const all = await db.getAllAsync<Customer>('SELECT * FROM customers ORDER BY balance DESC')
  const term = search.trim().toLowerCase()
  if (!term) return all
  return all.filter(
    (c) => c.name.toLowerCase().includes(term) || c.phone.toLowerCase().includes(term),
  )
}

export async function getCustomerDetail(
  id: string,
): Promise<{ customer: Customer | null; entries: LedgerEntry[] }> {
  const db = await getDb()
  const [customer, rawEntries] = await Promise.all([
    db.getFirstAsync<Customer>('SELECT * FROM customers WHERE id = ?', id),
    db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM ledger_entries WHERE customerId = ? ORDER BY createdAt DESC',
      id,
    ),
  ])
  return {
    customer: customer ?? null,
    entries: rawEntries.map(parseEntryRow),
  }
}

export async function getProducts(
  search: string,
  lowStockOnly: boolean,
): Promise<ProductWithUsage[]> {
  const db = await getDb()
  const [all, usageMap] = await Promise.all([
    db.getAllAsync<Product>('SELECT * FROM products ORDER BY name ASC'),
    computeTodayUsageMap(),
  ])
  const term = search.trim().toLowerCase()
  return all
    .map((p) => attachUsage(p, usageMap))
    .filter((p) => {
      if (lowStockOnly && !p.isLowStock) return false
      if (!term) return true
      return p.name.toLowerCase().includes(term) || p.sku.toLowerCase().includes(term)
    })
}

export async function getAuditLogs(filter: AuditAction | 'ALL'): Promise<AuditLog[]> {
  const db = await getDb()
  const rows =
    filter === 'ALL'
      ? await db.getAllAsync<Record<string, unknown>>(
          'SELECT * FROM audit_logs ORDER BY timestamp DESC',
        )
      : await db.getAllAsync<Record<string, unknown>>(
          'SELECT * FROM audit_logs WHERE action = ? ORDER BY timestamp DESC',
          filter,
        )
  return rows.map(parseAuditRow)
}

export interface LedgerHistoryItem extends LedgerEntry {
  customerName: string
}

export async function getAllLedgerHistory(): Promise<LedgerHistoryItem[]> {
  const db = await getDb()
  const [customers, rawEntries] = await Promise.all([
    db.getAllAsync<Customer>('SELECT id, name FROM customers'),
    db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM ledger_entries ORDER BY createdAt DESC',
    ),
  ])
  const nameMap = new Map(customers.map((c) => [c.id, c.name]))
  return rawEntries.map((raw) => {
    const entry = parseEntryRow(raw)
    return {
      ...entry,
      customerName: nameMap.get(entry.customerId) || 'Customer',
    }
  })
}

export async function getConflictMutations(): Promise<SyncMutation[]> {
  const db = await getDb()
  const rows = await db.getAllAsync<Record<string, unknown>>(
    "SELECT * FROM sync_queue WHERE status = 'conflict' ORDER BY createdAt DESC",
  )
  return rows.map((row) => ({
    idempotencyKey: String(row.idempotencyKey),
    entityType: row.entityType as SyncMutation['entityType'],
    entityId: String(row.entityId),
    mutationType: row.mutationType as SyncMutation['mutationType'],
    baseVersion: Number(row.baseVersion),
    payload: JSON.parse(String(row.payload || '{}')) as Record<string, unknown>,
    createdAt: String(row.createdAt),
    status: row.status as SyncMutation['status'],
    conflictData: row.conflictData
      ? (JSON.parse(String(row.conflictData)) as SyncMutation['conflictData'])
      : undefined,
  }))
}
