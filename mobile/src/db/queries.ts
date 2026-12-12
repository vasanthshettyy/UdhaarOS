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

export interface DashboardStats {
  totalReceivable: number
  todayCredit: number
  todayCash: number
  monthCredit: number
  monthCash: number
  lowStockProducts: Product[]
  pendingSyncCount: number
  conflictCount: number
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
  const [customers, products, entries, pendingRow, conflictRow] = await Promise.all([
    db.getAllAsync<Customer>('SELECT * FROM customers'),
    db.getAllAsync<Product>('SELECT * FROM products'),
    db.getAllAsync<Record<string, unknown>>('SELECT * FROM ledger_entries'),
    db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) as count FROM sync_queue WHERE status = 'pending'",
    ),
    db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) as count FROM sync_queue WHERE status = 'conflict'",
    ),
  ])

  const now = new Date()
  const todayPrefix = now.toISOString().slice(0, 10)
  const monthPrefix = now.toISOString().slice(0, 7)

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
    const isToday = entry.createdAt.startsWith(todayPrefix)
    const isMonth = entry.createdAt.startsWith(monthPrefix)
    if (entry.type === 'CREDIT_SALE') {
      if (isToday) todayCredit += entry.amount
      if (isMonth) monthCredit += entry.amount
    } else {
      if (isToday) todayCash += entry.amount
      if (isMonth) monthCash += entry.amount
    }
  }

  return {
    totalReceivable: roundMoney(totalReceivable),
    todayCredit: roundMoney(todayCredit),
    todayCash: roundMoney(todayCash),
    monthCredit: roundMoney(monthCredit),
    monthCash: roundMoney(monthCash),
    lowStockProducts: products.filter((p) => p.stockQty <= p.lowStockThreshold),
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

export async function getProducts(search: string, lowStockOnly: boolean): Promise<Product[]> {
  const db = await getDb()
  const all = await db.getAllAsync<Product>('SELECT * FROM products ORDER BY name ASC')
  const term = search.trim().toLowerCase()
  return all.filter((p) => {
    if (lowStockOnly && p.stockQty > p.lowStockThreshold) return false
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
