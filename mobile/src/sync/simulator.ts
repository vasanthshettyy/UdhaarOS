import { getAppMeta, getDb, newId, notifyDbChange, setAppMeta } from '../db/sqlite'
import { simulateConflict, syncPush } from '../lib/api'
import { runSync } from './engine'
import type { Customer, Product, SyncMutation, SyncPushResultItem } from '../types/contract'

export async function toggleSimulateOffline(): Promise<boolean> {
  const current = await getAppMeta<boolean>('simulateOffline')
  const nextValue = current !== true
  await setAppMeta('simulateOffline', nextValue)
  return nextValue
}

export async function replayLastSyncedPacket(): Promise<SyncPushResultItem> {
  const db = await getDb()
  const row = await db.getFirstAsync<Record<string, unknown>>(
    "SELECT * FROM sync_queue WHERE status = 'synced' ORDER BY createdAt DESC LIMIT 1",
  )
  if (!row) {
    throw new Error('No synced packet available to replay.')
  }

  const mutation: Omit<SyncMutation, 'status' | 'conflictData'> = {
    idempotencyKey: String(row.idempotencyKey),
    entityType: row.entityType as SyncMutation['entityType'],
    entityId: String(row.entityId),
    mutationType: row.mutationType as SyncMutation['mutationType'],
    baseVersion: Number(row.baseVersion),
    payload: JSON.parse(String(row.payload || '{}')) as Record<string, unknown>,
    createdAt: String(row.createdAt),
  }

  const response = await syncPush({
    mutations: [mutation],
    auditLogs: [],
  })

  const result = response.results[0]
  if (!result) {
    throw new Error('Server did not return a replay result.')
  }

  await db.runAsync(
    'INSERT INTO audit_logs (id, action, entityType, entityId, summary, before, after, timestamp, synced) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    newId(),
    'DUPLICATE_IGNORED',
    'sync',
    mutation.idempotencyKey,
    'Replayed last synced packet (duplicate ignored)',
    null,
    JSON.stringify({ idempotencyKey: mutation.idempotencyKey, status: result.status }),
    new Date().toISOString(),
    0,
  )
  notifyDbChange()

  return result
}

export async function triggerDemoConflict(): Promise<void> {
  const db = await getDb()
  const syncedCustomer = await db.getFirstAsync<Customer>(
    "SELECT * FROM customers WHERE syncStatus = 'synced' LIMIT 1",
  )
  if (!syncedCustomer) {
    throw new Error('Sync at least one customer first before injecting a conflict.')
  }

  await simulateConflict({
    entityType: 'customer',
    entityId: syncedCustomer.id,
    patch: { creditLimit: syncedCustomer.creditLimit + 500 },
  })

  const now = new Date().toISOString()
  const conflictingLimit = syncedCustomer.creditLimit + 250

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE customers SET creditLimit = ?, updatedAt = ?, syncStatus = ? WHERE id = ?',
      conflictingLimit,
      now,
      'pending',
      syncedCustomer.id,
    )

    await db.runAsync(
      'INSERT INTO sync_queue (idempotencyKey, entityType, entityId, mutationType, baseVersion, payload, createdAt, status, conflictData) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      newId(),
      'customer',
      syncedCustomer.id,
      'CUSTOMER_UPSERT',
      syncedCustomer.version,
      JSON.stringify({
        id: syncedCustomer.id,
        name: syncedCustomer.name,
        phone: syncedCustomer.phone,
        creditLimit: conflictingLimit,
        balance: syncedCustomer.balance,
      }),
      now,
      'pending',
      null,
    )
  })

  notifyDbChange()
  await runSync()
}

export async function seedDemoSyncConflicts(): Promise<number> {
  const db = await getDb()
  const customer = await db.getFirstAsync<Customer>('SELECT * FROM customers LIMIT 1')
  const product = await db.getFirstAsync<Product>('SELECT * FROM products LIMIT 1')
  const now = new Date().toISOString()
  let inserted = 0

  await db.withTransactionAsync(async () => {
    if (customer) {
      const localSnapshot = {
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        balance: customer.balance + 250,
        creditLimit: customer.creditLimit + 500,
      }
      const serverSnapshot = {
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        balance: customer.balance + 100,
        creditLimit: customer.creditLimit + 1000,
      }
      await db.runAsync(
        'INSERT INTO sync_queue (idempotencyKey, entityType, entityId, mutationType, baseVersion, payload, createdAt, status, conflictData) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        newId(),
        'customer',
        customer.id,
        'CUSTOMER_UPSERT',
        customer.version,
        JSON.stringify(localSnapshot),
        now,
        'conflict',
        JSON.stringify({
          serverVersion: customer.version + 1,
          localSnapshot,
          serverSnapshot,
        }),
      )
      await db.runAsync(
        'UPDATE customers SET syncStatus = ? WHERE id = ?',
        'conflict',
        customer.id,
      )
      inserted += 1
    }

    if (product) {
      const localSnapshot = {
        id: product.id,
        name: product.name,
        sku: product.sku,
        price: product.price,
        stockQty: Math.max(0, product.stockQty - 3),
      }
      const serverSnapshot = {
        id: product.id,
        name: product.name,
        sku: product.sku,
        price: product.price + 5,
        stockQty: Math.max(0, product.stockQty + 10),
      }
      await db.runAsync(
        'INSERT INTO sync_queue (idempotencyKey, entityType, entityId, mutationType, baseVersion, payload, createdAt, status, conflictData) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        newId(),
        'product',
        product.id,
        'PRODUCT_UPSERT',
        product.version,
        JSON.stringify(localSnapshot),
        now,
        'conflict',
        JSON.stringify({
          serverVersion: product.version + 1,
          localSnapshot,
          serverSnapshot,
        }),
      )
      await db.runAsync(
        'UPDATE products SET syncStatus = ? WHERE id = ?',
        'conflict',
        product.id,
      )
      inserted += 1
    }
  })

  notifyDbChange()
  return inserted
}
