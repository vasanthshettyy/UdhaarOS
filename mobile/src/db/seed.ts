import { getDb, newId, notifyDbChange } from './sqlite'
import type { Customer, LedgerEntry, Product } from '../types/contract'

const CUSTOMER_SEEDS: Array<[string, string, number, number]> = [
  ['Ramesh Kulkarni', '9845123401', 840, 5000],
  ['Basavaraj Patil', '9845123402', 420, 4000],
  ['Lakshmi Angadi', '9845123403', 265, 3000],
  ['Sharanappa Gouda', '9845123404', 0, 5000],
  ['Meenakshi Desai', '9845123405', 590, 6000],
  ['Iranna Hiremath', '9845123406', 150, 2500],
  ['Suresh Nadkarni', '9845123407', 1240, 7500],
  ['Kavita Joshi', '9845123408', 310, 4000],
  ['Manjunath Shetty', '9845123409', 1850, 10000],
  ['Geeta Biradar', '9845123410', 0, 3500],
  ['Prakash Deshpande', '9845123411', 675, 5000],
  ['Anitha Korawar', '9845123412', 490, 4500],
  ['Vinayak Hegde', '9845123413', 920, 6000],
  ['Sunita Savadi', '9845123414', 180, 3000],
  ['Mallikarjun Wali', '9845123415', 1420, 8000],
  ['Deepa Kulkarni', '9845123416', 0, 4000],
  ['Rajeshwarappa M.', '9845123417', 730, 5000],
  ['Padma Hosmani', '9845123418', 345, 3500],
  ['Nagaraj Kalburgi', '9845123419', 1110, 7000],
  ['Shobha Chougule', '9845123420', 225, 3000],
]

const PRODUCT_SEEDS: Array<[string, string, string, number, number, number]> = [
  ['Sona Masoori Rice', 'HBL-RICE-01', 'kg', 62, 45, 10],
  ['Byadgi Chilli Powder', 'HBL-CHIL-02', 'pkt', 85, 3, 5],
  ['Toor Dal Unpolished', 'HBL-DAL-03', 'kg', 155, 18, 5],
  ['Sunflower Cooking Oil', 'HBL-OIL-04', 'L', 140, 4, 6],
  ['Jaggery Cube Block', 'HBL-JAG-05', 'kg', 68, 22, 5],
  ['Nandini GoodLife Milk', 'HBL-MLK-06', 'L', 54, 16, 5],
  ['Ragi Flour Fresh', 'HBL-RGI-07', 'kg', 48, 30, 8],
  ['Urad Dal Split', 'HBL-URD-08', 'kg', 135, 14, 4],
  ['Rock Salt Crystal', 'HBL-SLT-09', 'kg', 28, 25, 5],
  ['Filter Coffee Powder', 'HBL-COF-10', 'pkt', 110, 12, 4],
  ['Aashirvaad Atta', 'HBL-ATT-11', 'kg', 52, 36, 10],
  ['Moong Dal Yellow', 'HBL-MNG-12', 'kg', 128, 15, 5],
  ['Mustard Seeds', 'HBL-MST-13', 'pkt', 35, 2, 5],
  ['Cumin Jeera Whole', 'HBL-JRA-14', 'pkt', 65, 19, 5],
  ['Turmeric Powder', 'HBL-TRM-15', 'pkt', 45, 24, 6],
  ['Groundnut Oil', 'HBL-GNO-16', 'L', 185, 11, 4],
  ['Poha Thick', 'HBL-POH-17', 'kg', 56, 20, 6],
  ['Rava Sooji', 'HBL-RAV-18', 'kg', 50, 17, 5],
  ['Sugar Fine', 'HBL-SUG-19', 'kg', 44, 40, 10],
  ['Red Label Tea', 'HBL-TEA-20', 'pkt', 145, 3, 5],
  ['Parle-G Family Pack', 'HBL-BSC-21', 'pkt', 30, 28, 8],
  ['Maggi 4-Pack', 'HBL-NDL-22', 'pkt', 56, 22, 6],
  ['Dettol Soap 4-Pack', 'HBL-SOP-23', 'box', 136, 9, 3],
  ['Surf Excel 1kg', 'HBL-DET-24', 'pkt', 132, 13, 4],
  ['Colgate Paste 200g', 'HBL-PST-25', 'pcs', 105, 16, 4],
]

export async function clearLocalDatabase(): Promise<void> {
  const db = await getDb()
  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      DELETE FROM customers;
      DELETE FROM products;
      DELETE FROM ledger_entries;
      DELETE FROM sync_queue;
      DELETE FROM audit_logs;
    `)
  })
  notifyDbChange()
}

export async function seedSampleKiranaStore(): Promise<void> {
  const db = await getDb()
  const now = new Date()
  const todayIso = now.toISOString()

  const customers: Customer[] = CUSTOMER_SEEDS.map(([name, phone, balance, creditLimit], i) => ({
    id: newId(),
    name,
    phone,
    balance,
    creditLimit,
    version: 0,
    updatedAt: i < 6 ? todayIso : new Date(now.getTime() - (i % 7) * 86400000).toISOString(),
    syncStatus: 'pending',
  }))

  const products: Product[] = PRODUCT_SEEDS.map(
    ([name, sku, unit, price, stockQty, lowStockThreshold], i) => ({
      id: newId(),
      name,
      sku,
      unit,
      price,
      stockQty,
      lowStockThreshold,
      version: 0,
      updatedAt: i < 8 ? todayIso : new Date(now.getTime() - (i % 5) * 86400000).toISOString(),
      syncStatus: 'pending',
    }),
  )

  const entries: LedgerEntry[] = Array.from({ length: 25 }, (_, i) => {
    const customer = customers[i % customers.length]
    const product = products[i % products.length]
    const isCash = i % 5 === 4
    const qty = (i % 4) + 1
    const amount = isCash ? 250 + (i % 3) * 150 : product.price * qty
    const createdAt =
      i < 8 ? todayIso : new Date(now.getTime() - ((i % 12) + 1) * 86400000).toISOString()

    return {
      id: newId(),
      idempotencyKey: newId(),
      customerId: customer.id,
      type: isCash ? 'CASH_PAYMENT' : 'CREDIT_SALE',
      amount,
      items: isCash
        ? []
        : [
            {
              productId: product.id,
              productName: product.name,
              qty,
              unitPrice: product.price,
              lineTotal: amount,
            },
          ],
      note: isCash ? 'Cash received at counter' : `${product.name} x${qty}`,
      createdAt,
      syncStatus: 'pending',
    }
  })

  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      DELETE FROM customers;
      DELETE FROM products;
      DELETE FROM ledger_entries;
      DELETE FROM sync_queue;
      DELETE FROM audit_logs;
    `)

    for (const c of customers) {
      await db.runAsync(
        'INSERT INTO customers (id, name, phone, balance, creditLimit, version, updatedAt, syncStatus) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        c.id,
        c.name,
        c.phone,
        c.balance,
        c.creditLimit,
        c.version,
        c.updatedAt,
        c.syncStatus,
      )
      await db.runAsync(
        'INSERT INTO sync_queue (idempotencyKey, entityType, entityId, mutationType, baseVersion, payload, createdAt, status, conflictData) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        newId(),
        'customer',
        c.id,
        'CUSTOMER_UPSERT',
        0,
        JSON.stringify({
          id: c.id,
          name: c.name,
          phone: c.phone,
          creditLimit: c.creditLimit,
          balance: c.balance,
        }),
        c.updatedAt,
        'pending',
        null,
      )
    }

    for (const p of products) {
      await db.runAsync(
        'INSERT INTO products (id, name, sku, unit, price, stockQty, lowStockThreshold, version, updatedAt, syncStatus) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        p.id,
        p.name,
        p.sku,
        p.unit,
        p.price,
        p.stockQty,
        p.lowStockThreshold,
        p.version,
        p.updatedAt,
        p.syncStatus,
      )
      await db.runAsync(
        'INSERT INTO sync_queue (idempotencyKey, entityType, entityId, mutationType, baseVersion, payload, createdAt, status, conflictData) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        newId(),
        'product',
        p.id,
        'PRODUCT_UPSERT',
        0,
        JSON.stringify({
          id: p.id,
          name: p.name,
          sku: p.sku,
          unit: p.unit,
          price: p.price,
          stockQty: p.stockQty,
          lowStockThreshold: p.lowStockThreshold,
        }),
        p.updatedAt,
        'pending',
        null,
      )
    }

    for (const e of entries) {
      await db.runAsync(
        'INSERT INTO ledger_entries (id, idempotencyKey, customerId, type, amount, items, note, createdAt, syncStatus) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        e.id,
        e.idempotencyKey,
        e.customerId,
        e.type,
        e.amount,
        JSON.stringify(e.items),
        e.note,
        e.createdAt,
        e.syncStatus,
      )
      await db.runAsync(
        'INSERT INTO audit_logs (id, action, entityType, entityId, summary, before, after, timestamp, synced) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        newId(),
        e.type,
        'ledger',
        e.id,
        `${e.type === 'CREDIT_SALE' ? 'Credit sale' : 'Cash payment'} ₹${e.amount.toFixed(2)}`,
        null,
        JSON.stringify({ amount: e.amount, customerId: e.customerId }),
        e.createdAt,
        0,
      )
    }
  })

  notifyDbChange()
}
