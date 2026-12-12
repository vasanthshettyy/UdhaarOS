import {
  getAllLedgerHistory,
  getAuditLogs,
  getCustomers,
  getDashboardStats,
  getProducts,
  type ProductWithUsage,
} from '../../db/queries'
import { formatINR, formatTime } from '../../lib/format'
import type { AuditLog, Customer, LedgerEntry } from '../../types/contract'
import { evaluateCustomerTrust, type TrustEvaluation } from '../credit/trustAdvisor'
import {
  getAllReminderRules,
  getLocalTodayStr,
  type CustomerReminderRule,
} from '../reminders/reminderRules'

export interface AssistantFactRow {
  label: string
  value: string
  tone?: 'default' | 'positive' | 'warning' | 'danger'
}

export interface AssistantReply {
  id: string
  title: string
  summary: string
  facts: AssistantFactRow[]
  followUpChips: string[]
  actionRoute?: { label: string; route: string }
}

interface ProductBuyerStat {
  customerId: string
  customerName: string
  totalQty: number
  lastDate: string
}

interface ProductKnowledge {
  product: ProductWithUsage
  category: string
  stockValue: number
  totalSold: number
  buyers: ProductBuyerStat[]
}

interface CustomerKnowledge {
  customer: Customer
  utilizationPct: number
  trust: TrustEvaluation
  rule: CustomerReminderRule | null
  totalCredit: number
  totalPaid: number
  lastActivityDays: number | null
  entries: LedgerEntry[]
}

type TimeWindow = 'today' | 'yesterday' | 'week' | 'month' | 'all'

interface NumericRange {
  min?: number
  max?: number
}

interface QueryContext {
  raw: string
  lower: string
  cleaned: string
  timeWindow: TimeWindow
  range: NumericRange | null
  topN: number
}

const FILLER_WORDS = new Set([
  'show',
  'me',
  'tell',
  'what',
  'is',
  'the',
  'all',
  'give',
  'list',
  'how',
  'many',
  'much',
  'please',
  'find',
  'check',
  'can',
  'you',
  'of',
  'for',
  'in',
  'a',
  'an',
  'are',
  'with',
  'my',
])

const COMMAND_TEMPLATES = [
  'Today Summary',
  'Compare today vs yesterday',
  'Low Stock',
  'Stock Value',
  'Stock value at risk',
  'Dead stock',
  'Pending Dues',
  'Dues above 1000',
  'High Risk',
  'High risk with overdue',
  'Reliable customers with due > 500',
  'Customers with 0 balance',
  'Inactive customers',
  'Near limit',
  'Limit Advice',
  'Top Selling',
  'Category breakdown',
  'Sync & POS',
]

function toLocalDateKey(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function getOffsetDateKey(daysAgo: number): string {
  const d = new Date()
  d.setDate(d.getDate() - daysAgo)
  return toLocalDateKey(d.toISOString())
}

function daysSinceIso(iso: string): number {
  const ms = Date.now() - new Date(iso).getTime()
  if (Number.isNaN(ms) || ms < 0) return 0
  return Math.floor(ms / 86400000)
}

function inferProductCategory(name: string, sku: string): string {
  const text = `${name} ${sku}`.toLowerCase()
  if (/(rice|atta|flour|rava|sooji|maida|wheat|poha)/.test(text)) return 'Grains'
  if (/(dal|pulses|moong|toor|chana|urad|rajma)/.test(text)) return 'Pulses'
  if (/(oil|ghee|butter|sunflower)/.test(text)) return 'Oils & Ghee'
  if (/(milk|curd|paneer|dairy|cheese)/.test(text)) return 'Dairy'
  if (/(masala|turmeric|haldi|chilli|jeera|cumin|salt|sugar|jaggery|spice)/.test(text)) return 'Spices & Staples'
  if (/(tea|chai|coffee|drink|juice|cola)/.test(text)) return 'Beverages'
  if (/(biscuit|noodles|maggi|snack|chips|parle|britannia)/.test(text)) return 'Snacks'
  if (/(soap|shampoo|detergent|surf|toothpaste|colgate|lifebuoy|dove)/.test(text)) return 'Personal & Home Care'
  return 'General'
}

export function parseQueryContext(rawQuery: string): QueryContext {
  const lower = rawQuery.trim().toLowerCase()

  let timeWindow: TimeWindow = 'all'
  if (/\byesterday\b/.test(lower)) timeWindow = 'yesterday'
  else if (/\btoday\b/.test(lower)) timeWindow = 'today'
  else if (/\b(week|7\s*days)\b/.test(lower)) timeWindow = 'week'
  else if (/\b(month|30\s*days)\b/.test(lower)) timeWindow = 'month'

  let range: NumericRange | null = null
  const betweenMatch = lower.match(/\bbetween\s+(\d+(?:\.\d+)?)\s+and\s+(\d+(?:\.\d+)?)\b/)
  if (betweenMatch) {
    const a = Number(betweenMatch[1])
    const b = Number(betweenMatch[2])
    range = { min: Math.min(a, b), max: Math.max(a, b) }
  } else {
    const minMatch = lower.match(/(?:>=|>|above|more than|over|greater than|at least)\s*₹?\s*(\d+(?:\.\d+)?)/)
    const maxMatch = lower.match(/(?:<=|<|below|less than|under)\s*₹?\s*(\d+(?:\.\d+)?)/)
    if (minMatch || maxMatch) {
      range = {
        ...(minMatch ? { min: Number(minMatch[1]) } : {}),
        ...(maxMatch ? { max: Number(maxMatch[1]) } : {}),
      }
    }
  }

  const topMatch = lower.match(/\btop\s+(\d+)\b/)
  const topN = topMatch ? Math.min(15, Math.max(1, Number(topMatch[1]))) : 5

  const cleaned = lower
    .replace(/[?.,!]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !FILLER_WORDS.has(w))
    .join(' ')

  return { raw: rawQuery, lower, cleaned, timeWindow, range, topN }
}

function isEntryInWindow(createdAt: string, window: TimeWindow): boolean {
  if (window === 'all') return true
  const key = toLocalDateKey(createdAt)
  if (window === 'today') return key === getLocalTodayStr()
  if (window === 'yesterday') return key === getOffsetDateKey(1)
  if (window === 'week') return key >= getOffsetDateKey(6)
  return key >= getOffsetDateKey(29)
}

function windowLabel(window: TimeWindow): string {
  if (window === 'today') return 'Today'
  if (window === 'yesterday') return 'Yesterday'
  if (window === 'week') return 'Last 7 Days'
  if (window === 'month') return 'Last 30 Days'
  return 'All-Time'
}

function matchesRange(val: number, range: NumericRange | null): boolean {
  if (!range) return true
  if (range.min !== undefined && val < range.min) return false
  if (range.max !== undefined && val > range.max) return false
  return true
}

function editDistance(a: string, b: string): number {
  const m = a.length
  const n = b.length
  if (Math.abs(m - n) > 3) return 4
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= n; j++) {
      const temp = dp[j]
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1])
      prev = temp
    }
  }
  return dp[n]
}

function fuzzyScore(query: string, target: string): number {
  const q = query.trim().toLowerCase()
  const t = target.trim().toLowerCase()
  if (!q || !t) return 0
  if (t === q) return 100
  if (t.includes(q)) return 85
  const qWords = q.split(/\s+/).filter(Boolean)
  const tWords = t.split(/\s+/).filter(Boolean)
  let best = 0
  for (const qw of qWords) {
    if (qw.length < 2) continue
    for (const tw of tWords) {
      if (tw.startsWith(qw)) best = Math.max(best, 75)
      else if (tw.includes(qw)) best = Math.max(best, 65)
      else if (qw.length >= 4 && editDistance(qw, tw) <= 2) {
        best = Math.max(best, 55 - editDistance(qw, tw) * 10)
      }
    }
  }
  if (qWords.length > 1 && qWords.every((qw) => t.includes(qw))) {
    best = Math.max(best, 80)
  }
  return best
}

function rankProducts(term: string, list: ProductKnowledge[]): Array<{ item: ProductKnowledge; score: number }> {
  return list
    .map((item) => ({
      item,
      score: Math.max(fuzzyScore(term, item.product.name), fuzzyScore(term, item.product.sku)),
    }))
    .filter((x) => x.score >= 45)
    .sort((a, b) => b.score - a.score)
}

function rankCustomers(term: string, list: CustomerKnowledge[]): Array<{ item: CustomerKnowledge; score: number }> {
  return list
    .map((item) => ({
      item,
      score: Math.max(fuzzyScore(term, item.customer.name), fuzzyScore(term, item.customer.phone)),
    }))
    .filter((x) => x.score >= 45)
    .sort((a, b) => b.score - a.score)
}

function makeId(): string {
  return `ast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

function buildProductBriefing(match: ProductKnowledge, runnerUps: string[] = []): AssistantReply {
  const p = match.product
  const statusLabel = p.stockQty <= 0 ? 'OUT OF STOCK' : p.isLowStock ? 'LOW STOCK' : 'HEALTHY'
  const statusTone = p.stockQty <= 0 ? 'danger' : p.isLowStock ? 'warning' : 'positive'
  const topBuyer = match.buyers[0]
  return {
    id: makeId(),
    title: `Stock Briefing: ${p.name}`,
    summary: `${match.category} · ${p.sku} · ${formatINR(p.price)}/${p.unit}`,
    facts: [
      { label: 'Remaining Stock', value: `${p.stockQty} ${p.unit} left`, tone: statusTone },
      { label: 'Used Today', value: p.todayUsed > 0 ? `-${p.todayUsed} ${p.unit}` : `0 ${p.unit}` },
      { label: 'Unit Price', value: formatINR(p.price) },
      { label: 'Stock Value', value: formatINR(match.stockValue) },
      { label: 'Status', value: statusLabel, tone: statusTone },
      { label: 'Total Units Sold', value: `${match.totalSold} ${p.unit}` },
      {
        label: 'Top Buyer',
        value: topBuyer ? `${topBuyer.customerName} (${topBuyer.totalQty} ${p.unit})` : 'No sales yet',
      },
    ],
    followUpChips: [`Who bought ${p.name}?`, 'Low Stock', ...runnerUps],
    actionRoute: { label: 'View Inventory', route: '/(tabs)/inventory' },
  }
}

function buildCustomerBriefing(match: CustomerKnowledge, runnerUps: string[] = []): AssistantReply {
  const c = match.customer
  const recent3 = match.entries.slice(0, 3)
  const trustTone =
    match.trust.tier === 'Reliable'
      ? 'positive'
      : match.trust.tier === 'Moderate'
        ? 'warning'
        : 'danger'
  return {
    id: makeId(),
    title: `Khata Briefing: ${c.name}`,
    summary: match.trust.reason,
    facts: [
      {
        label: 'Pending Due',
        value: formatINR(c.balance),
        tone: c.balance > 0 ? 'warning' : 'positive',
      },
      {
        label: 'Credit Limit',
        value: `${formatINR(c.creditLimit)} (${match.utilizationPct}% used)`,
      },
      {
        label: 'Trust Score',
        value: `${match.trust.score}/100 · ${match.trust.tier}`,
        tone: trustTone,
      },
      {
        label: 'Next Reminder',
        value: match.rule
          ? `${match.rule.frequency} · ${match.rule.nextDueDate}`
          : 'Not scheduled',
      },
      ...recent3.map((tx) => ({
        label: tx.type === 'CREDIT_SALE' ? 'Credit Bill' : 'Cash Paid',
        value: `${formatINR(tx.amount)} · ${formatTime(tx.createdAt)}`,
        tone: (tx.type === 'CASH_PAYMENT' ? 'positive' : 'default') as AssistantFactRow['tone'],
      })),
    ],
    followUpChips: [`What did ${c.name} buy?`, 'Pending Dues', ...runnerUps],
    actionRoute: { label: 'Open Khata', route: `/customer/${c.id}` },
  }
}

export async function getAssistantSuggestions(partialInput: string): Promise<string[]> {
  const q = partialInput.trim().toLowerCase()
  if (q.length < 2) return []

  const [customers, products] = await Promise.all([getCustomers(''), getProducts('', false)])
  const out: string[] = []

  for (const cmd of COMMAND_TEMPLATES) {
    if (cmd.toLowerCase().includes(q)) out.push(cmd)
    if (out.length >= 3) break
  }

  for (const c of customers) {
    if (c.name.toLowerCase().includes(q) || c.phone.includes(q)) {
      out.push(c.name)
      if (out.length >= 6) return out
    }
  }

  for (const p of products) {
    if (p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)) {
      out.push(p.name)
      if (out.length >= 6) return out
    }
  }

  return out
}

export async function queryOfflineStore(rawQuery: string): Promise<AssistantReply> {
  const [products, customers, ledger, auditLogs, stats, rulesMap] = await Promise.all([
    getProducts('', false),
    getCustomers(''),
    getAllLedgerHistory(),
    getAuditLogs('ALL'),
    getDashboardStats(),
    getAllReminderRules(),
  ])

  const ctx = parseQueryContext(rawQuery)
  const todayKey = getLocalTodayStr()
  const customerNameMap = new Map(customers.map((c) => [c.id, c.name]))
  const entriesByCustomer = new Map<string, LedgerEntry[]>()
  const productSoldMap = new Map<string, number>()
  const productBuyersMap = new Map<string, Map<string, ProductBuyerStat>>()
  const todayItemQtyMap = new Map<string, { name: string; qty: number }>()
  let todayBillCount = 0

  for (const entry of ledger) {
    const list = entriesByCustomer.get(entry.customerId) ?? []
    list.push(entry)
    entriesByCustomer.set(entry.customerId, list)

    const isToday = toLocalDateKey(entry.createdAt) === todayKey
    if (isToday) todayBillCount += 1

    if (entry.type === 'CREDIT_SALE') {
      for (const item of entry.items) {
        productSoldMap.set(item.productId, (productSoldMap.get(item.productId) ?? 0) + item.qty)
        if (isToday) {
          const cur = todayItemQtyMap.get(item.productId) ?? { name: item.productName, qty: 0 }
          cur.qty += item.qty
          todayItemQtyMap.set(item.productId, cur)
        }
        const buyers = productBuyersMap.get(item.productId) ?? new Map<string, ProductBuyerStat>()
        const prev = buyers.get(entry.customerId) ?? {
          customerId: entry.customerId,
          customerName: customerNameMap.get(entry.customerId) || entry.customerName || 'Customer',
          totalQty: 0,
          lastDate: entry.createdAt,
        }
        prev.totalQty += item.qty
        if (entry.createdAt > prev.lastDate) prev.lastDate = entry.createdAt
        buyers.set(entry.customerId, prev)
        productBuyersMap.set(item.productId, buyers)
      }
    }
  }

  const productIndex: ProductKnowledge[] = products.map((p) => {
    const buyers = Array.from(productBuyersMap.get(p.id)?.values() ?? []).sort(
      (a, b) => b.totalQty - a.totalQty,
    )
    return {
      product: p,
      category: inferProductCategory(p.name, p.sku),
      stockValue: p.stockQty * p.price,
      totalSold: productSoldMap.get(p.id) ?? 0,
      buyers,
    }
  })

  const customerIndex: CustomerKnowledge[] = customers.map((c) => {
    const cEntries = entriesByCustomer.get(c.id) ?? []
    let totalCredit = 0
    let totalPaid = 0
    for (const e of cEntries) {
      if (e.type === 'CREDIT_SALE') totalCredit += e.amount
      else totalPaid += e.amount
    }
    const latestEntry = cEntries[0]
    const utilizationPct =
      c.creditLimit > 0 ? Math.round((Math.max(0, c.balance) / c.creditLimit) * 100) : 0
    return {
      customer: c,
      utilizationPct,
      trust: evaluateCustomerTrust(c, cEntries),
      rule: rulesMap[c.id] ?? null,
      totalCredit,
      totalPaid,
      lastActivityDays: latestEntry ? daysSinceIso(latestEntry.createdAt) : null,
      entries: cEntries,
    }
  })

  const topTodayItem = Array.from(todayItemQtyMap.values()).sort((a, b) => b.qty - a.qty)[0] ?? null
  const q = ctx.lower

  const whoBoughtMatch =
    q.match(/^(?:who bought|buyers of|who purchased)\s+(.+)$/) ??
    q.match(/^(.+?)\s+(?:buyers|sold to)$/)
  if (whoBoughtMatch) {
    const target = whoBoughtMatch[1].replace(/[?]+$/, '').trim()
    const match = rankProducts(target, productIndex)[0]?.item
    if (match) {
      return {
        id: makeId(),
        title: `Buyers of ${match.product.name}`,
        summary:
          match.buyers.length > 0
            ? `${match.buyers.length} customer(s) bought ${match.totalSold} ${match.product.unit} total.`
            : `No credit sale records found for ${match.product.name} yet.`,
        facts:
          match.buyers.length > 0
            ? match.buyers.slice(0, 6).map((b) => ({
                label: b.customerName,
                value: `${b.totalQty} ${match.product.unit} · ${formatTime(b.lastDate)}`,
              }))
            : [{ label: 'Remaining Stock', value: `${match.product.stockQty} ${match.product.unit}` }],
        followUpChips: [match.product.name, 'Top Selling', 'Low Stock'],
        actionRoute: { label: 'View Inventory', route: '/(tabs)/inventory' },
      }
    }
  }

  const whatBoughtMatch =
    q.match(/^(?:what did)\s+(.+?)\s+(?:buy|bought|purchase)$/) ??
    q.match(/^(.+?)\s+(?:items|purchases|bought)$/)
  if (whatBoughtMatch) {
    const target = whatBoughtMatch[1].replace(/[?]+$/, '').trim()
    const match = rankCustomers(target, customerIndex)[0]?.item
    if (match) {
      const sales = match.entries.filter((e) => e.type === 'CREDIT_SALE').slice(0, 6)
      return {
        id: makeId(),
        title: `Purchases by ${match.customer.name}`,
        summary:
          sales.length > 0
            ? `${sales.length} recent credit bill(s) · Pending ${formatINR(match.customer.balance)}.`
            : `No itemized credit purchases recorded for ${match.customer.name}.`,
        facts:
          sales.length > 0
            ? sales.map((s) => ({
                label: formatTime(s.createdAt),
                value:
                  s.items.length > 0
                    ? `${s.items.map((i) => `${i.productName}×${i.qty}`).join(', ')} (${formatINR(s.amount)})`
                    : `${s.note || 'Credit Sale'} (${formatINR(s.amount)})`,
              }))
            : [{ label: 'Pending Due', value: formatINR(match.customer.balance) }],
        followUpChips: [match.customer.name, 'Pending Dues', 'Today Summary'],
        actionRoute: { label: 'Open Khata', route: `/customer/${match.customer.id}` },
      }
    }
  }

  if (/\b(compare|vs)\b/.test(q)) {
    const todayEntries = ledger.filter((e) => isEntryInWindow(e.createdAt, 'today'))
    const yestEntries = ledger.filter((e) => isEntryInWindow(e.createdAt, 'yesterday'))
    const sumBy = (arr: typeof ledger, type: 'CREDIT_SALE' | 'CASH_PAYMENT') =>
      arr.filter((e) => e.type === type).reduce((s, e) => s + e.amount, 0)
    const tCredit = sumBy(todayEntries, 'CREDIT_SALE')
    const tCash = sumBy(todayEntries, 'CASH_PAYMENT')
    const yCredit = sumBy(yestEntries, 'CREDIT_SALE')
    const yCash = sumBy(yestEntries, 'CASH_PAYMENT')
    return {
      id: makeId(),
      title: 'Today vs Yesterday Comparison',
      summary: `Comparing ${todayKey} against ${getOffsetDateKey(1)} from local SQLite.`,
      facts: [
        { label: 'Credit (Today vs Yest)', value: `${formatINR(tCredit)} vs ${formatINR(yCredit)}`, tone: 'warning' },
        { label: 'Cash (Today vs Yest)', value: `${formatINR(tCash)} vs ${formatINR(yCash)}`, tone: 'positive' },
        { label: 'Net Today', value: `${tCash - tCredit >= 0 ? '+' : '-'}${formatINR(Math.abs(tCash - tCredit))}` },
        { label: 'Net Yesterday', value: `${yCash - yCredit >= 0 ? '+' : '-'}${formatINR(Math.abs(yCash - yCredit))}` },
        { label: 'Bills (Today vs Yest)', value: `${todayEntries.length} vs ${yestEntries.length}` },
      ],
      followUpChips: ['Today Summary', 'Stock Value', 'Pending Dues'],
    }
  }

  if (/\b(total|revenue|cashflow|collection|recovery|average|avg|ratio|overview|business)\b/.test(q)) {
    const winEntries = ledger.filter((e) => isEntryInWindow(e.createdAt, ctx.timeWindow))
    const creditEntries = winEntries.filter((e) => e.type === 'CREDIT_SALE')
    const cashEntries = winEntries.filter((e) => e.type === 'CASH_PAYMENT')
    const creditSum = creditEntries.reduce((s, e) => s + e.amount, 0)
    const cashSum = cashEntries.reduce((s, e) => s + e.amount, 0)
    const net = cashSum - creditSum
    const recoveryPct = creditSum > 0 ? Math.round((cashSum / creditSum) * 100) : 0
    const avgBill = creditEntries.length > 0 ? creditSum / creditEntries.length : 0
    const largestCredit = [...creditEntries].sort((a, b) => b.amount - a.amount)[0]
    const largestCash = [...cashEntries].sort((a, b) => b.amount - a.amount)[0]
    const totalLimit = customers.reduce((s, c) => s + Math.max(0, c.creditLimit), 0)
    const storeUtilPct = totalLimit > 0 ? Math.round((stats.totalReceivable / totalLimit) * 100) : 0

    return {
      id: makeId(),
      title: `Financial Analytics (${windowLabel(ctx.timeWindow)})`,
      summary: `${winEntries.length} ledger transaction(s) analyzed.`,
      facts: [
        { label: 'Credit Issued', value: formatINR(creditSum), tone: 'warning' },
        { label: 'Cash Collected', value: formatINR(cashSum), tone: 'positive' },
        { label: 'Net Cashflow', value: `${net >= 0 ? '+' : '-'}${formatINR(Math.abs(net))}`, tone: net >= 0 ? 'positive' : 'warning' },
        { label: 'Recovery Rate', value: `${recoveryPct}%` },
        { label: 'Average Credit Bill', value: formatINR(avgBill) },
        {
          label: 'Largest Credit Bill',
          value: largestCredit ? `${formatINR(largestCredit.amount)} (${largestCredit.customerName})` : 'None',
        },
        {
          label: 'Largest Repayment',
          value: largestCash ? `${formatINR(largestCash.amount)} (${largestCash.customerName})` : 'None',
        },
        { label: 'Store Limit Utilization', value: `${storeUtilPct}% of ${formatINR(totalLimit)}` },
      ],
      followUpChips: ['Compare today vs yesterday', 'Stock Value', 'Limit Advice'],
    }
  }

  if (/\b(today|summary|report|sales|cash)\b/.test(q) && !/\bcategory\b/.test(q) && rankCustomers(q, customerIndex).length === 0) {
    const netToday = stats.todayCash - stats.todayCredit
    return {
      id: makeId(),
      title: "Today's Counter Summary",
      summary: `Live snapshot from local SQLite for ${todayKey}.`,
      facts: [
        { label: "Today's Credit Given", value: formatINR(stats.todayCredit), tone: 'warning' },
        { label: "Today's Cash Collected", value: formatINR(stats.todayCash), tone: 'positive' },
        {
          label: 'Net Today',
          value: `${netToday >= 0 ? '+' : '-'}${formatINR(Math.abs(netToday))}`,
          tone: netToday >= 0 ? 'positive' : 'warning',
        },
        { label: 'Bills Recorded Today', value: String(todayBillCount) },
        {
          label: 'Top Item Sold Today',
          value: topTodayItem ? `${topTodayItem.name} (${topTodayItem.qty})` : 'None today',
        },
        { label: 'Total Store Receivable', value: formatINR(stats.totalReceivable), tone: 'danger' },
      ],
      followUpChips: ['Compare today vs yesterday', 'Low Stock', 'Pending Dues', 'Sync & POS'],
    }
  }

  if (/\b(value|valuation|worth|dead|unsold|slow|burn|days left|at risk)\b/.test(q)) {
    const totalValuation = productIndex.reduce((s, p) => s + p.stockValue, 0)
    const lowStockVal = productIndex.filter((p) => p.product.isLowStock).reduce((s, p) => s + p.stockValue, 0)
    const deadItems = productIndex.filter((p) => p.totalSold === 0)
    const fastItems = [...productIndex]
      .filter((p) => p.totalSold > 0 && p.product.stockQty > 0)
      .map((p) => {
        const avgDaily = Math.max(0.2, p.totalSold / 7)
        const daysLeft = Math.round(p.product.stockQty / avgDaily)
        return { p, daysLeft }
      })
      .sort((a, b) => a.daysLeft - b.daysLeft)

    if (/\b(dead|unsold|slow)\b/.test(q)) {
      return {
        id: makeId(),
        title: `Dead / Slow-Moving Stock (${deadItems.length})`,
        summary: `${deadItems.length} item(s) have 0 recorded sales in SQLite.`,
        facts:
          deadItems.length > 0
            ? deadItems.slice(0, ctx.topN).map((p) => ({
                label: p.product.name,
                value: `${p.product.stockQty} ${p.product.unit} · ${formatINR(p.stockValue)}`,
                tone: 'warning',
              }))
            : [{ label: 'Inventory Turnover', value: 'All items have recorded sales', tone: 'positive' }],
        followUpChips: ['Stock Value', 'Top Selling', 'Low Stock'],
        actionRoute: { label: 'View Inventory', route: '/(tabs)/inventory' },
      }
    }

    return {
      id: makeId(),
      title: 'Inventory Valuation & Burn Rate',
      summary: `${products.length} SKU(s) · ${deadItems.length} slow-moving item(s).`,
      facts: [
        { label: 'Total Retail Value', value: formatINR(totalValuation), tone: 'positive' },
        { label: 'Low-Stock Value at Risk', value: formatINR(lowStockVal), tone: lowStockVal > 0 ? 'warning' : 'positive' },
        { label: 'Dead / Unsold Items', value: `${deadItems.length} item(s)` },
        ...fastItems.slice(0, 3).map(({ p, daysLeft }) => ({
          label: `${p.product.name} (Est. Cover)`,
          value: `~${daysLeft}d left (${p.product.stockQty} ${p.product.unit})`,
          tone: (daysLeft <= 5 ? 'danger' : 'default') as AssistantFactRow['tone'],
        })),
      ],
      followUpChips: ['Dead stock', 'Low Stock', 'Top Selling'],
      actionRoute: { label: 'View Inventory', route: '/(tabs)/inventory' },
    }
  }

  if (/\b(low|short|empty|restock)\b/.test(q) || q === 'low stock' || q === 'stock') {
    const lowItems = productIndex.filter((p) => p.product.isLowStock)
    return {
      id: makeId(),
      title: `Low Stock Alert (${lowItems.length})`,
      summary:
        lowItems.length > 0
          ? `${lowItems.length} item(s) at or below their minimum alert threshold.`
          : 'All items well stocked above their minimum threshold.',
      facts:
        lowItems.length > 0
          ? lowItems.slice(0, 8).map((p) => ({
              label: p.product.name,
              value: `${p.product.stockQty} ${p.product.unit} left${p.product.todayUsed > 0 ? ` (-${p.product.todayUsed} today)` : ''} · Alert ≤ ${p.product.lowStockThreshold}`,
              tone: p.product.stockQty <= 0 ? 'danger' : 'warning',
            }))
          : [{ label: 'Inventory Status', value: `${products.length} items healthy`, tone: 'positive' }],
      followUpChips: ['Stock Value', 'Top Selling', 'Today Summary'],
      actionRoute: { label: 'View Inventory', route: '/(tabs)/inventory' },
    }
  }

  if (/\b(top|best|selling)\b/.test(q)) {
    const totalValuation = productIndex.reduce((sum, p) => sum + p.stockValue, 0)
    const topList = [...productIndex].sort((a, b) => b.totalSold - a.totalSold).slice(0, ctx.topN)
    return {
      id: makeId(),
      title: `Top ${ctx.topN} Best Sellers`,
      summary: `Total inventory value is ${formatINR(totalValuation)} across ${products.length} product(s).`,
      facts: topList.map((p, i) => ({
        label: `#${i + 1} ${p.product.name}`,
        value: `${p.totalSold} ${p.product.unit} sold · ${p.product.stockQty} left`,
      })),
      followUpChips: ['Stock Value', 'Low Stock', ...(topList[0] ? [`Who bought ${topList[0].product.name}?`] : [])],
      actionRoute: { label: 'View Inventory', route: '/(tabs)/inventory' },
    }
  }

  const wantsCategory = /\b(category|breakdown|grains|pulses|dairy|spices|snacks|beverages|oils)\b/.test(q)
  if (wantsCategory) {
    const catMap = new Map<string, { items: number; stockValue: number; sold: number }>()
    for (const p of productIndex) {
      const cur = catMap.get(p.category) ?? { items: 0, stockValue: 0, sold: 0 }
      cur.items += 1
      cur.stockValue += p.stockValue
      cur.sold += p.totalSold
      catMap.set(p.category, cur)
    }
    const matchedCat = Array.from(catMap.keys()).find((c) => q.includes(c.toLowerCase().split(' ')[0]))
    const rows = matchedCat ? [[matchedCat, catMap.get(matchedCat)!] as const] : Array.from(catMap.entries())
    return {
      id: makeId(),
      title: matchedCat ? `Category: ${matchedCat}` : 'Category Stock & Sales Breakdown',
      summary: `${rows.length} category group(s) across ${products.length} product(s).`,
      facts: rows
        .sort((a, b) => b[1].stockValue - a[1].stockValue)
        .map(([cat, stat]) => ({
          label: `${cat} (${stat.items})`,
          value: `${formatINR(stat.stockValue)} · ${stat.sold} sold`,
        })),
      followUpChips: ['Stock Value', 'Top Selling', 'Low Stock'],
      actionRoute: { label: 'View Inventory', route: '/(tabs)/inventory' },
    }
  }

  const isCompoundCustomerFilter =
    /\b(reliable|moderate|risk|trust|cibil|limit|freeze|advice|near|inactive|overdue|due|pending|unpaid|zero|0 balance)\b/.test(
      q,
    ) || ctx.range !== null

  if (isCompoundCustomerFilter) {
    const wantReliable = /\breliable\b/.test(q)
    const wantModerate = /\bmoderate\b/.test(q)
    const wantHighRisk = /\b(high risk|risk)\b/.test(q)
    const wantOverdue = /\boverdue\b/.test(q)
    const wantInactive = /\binactive\b/.test(q)
    const wantNearLimit = /\b(near limit|freeze)\b/.test(q)
    const wantAdvice = /\b(advice|limit advice)\b/.test(q)
    const wantZero = /\b(0 balance|zero balance|no balance|paid up)\b/.test(q)

    const filtered = customerIndex.filter((c) => {
      if (wantReliable && c.trust.tier !== 'Reliable') return false
      if (wantModerate && c.trust.tier !== 'Moderate') return false
      if (wantHighRisk && c.trust.tier !== 'High Risk' && c.utilizationPct < 80) return false
      if (wantOverdue && !(c.rule && c.rule.nextDueDate <= todayKey && c.customer.balance > 0)) return false
      if (wantInactive && !(c.lastActivityDays === null || c.lastActivityDays >= 14)) return false
      if (wantNearLimit && c.utilizationPct < 80) return false
      if (wantAdvice && c.trust.suggestion === null) return false
      if (wantZero && c.customer.balance > 0) return false
      if (!wantZero && !wantInactive && !wantReliable && !wantAdvice && ctx.range === null && /\b(due|pending|unpaid)\b/.test(q)) {
        if (c.customer.balance <= 0) return false
      }
      if (ctx.range && !matchesRange(c.customer.balance, ctx.range)) return false
      return true
    })

    const sorted = [...filtered].sort((a, b) =>
      wantHighRisk || wantAdvice ? a.trust.score - b.trust.score : b.customer.balance - a.customer.balance,
    )
    const combinedDue = sorted.reduce((s, c) => s + Math.max(0, c.customer.balance), 0)

    return {
      id: makeId(),
      title: wantAdvice
        ? `Credit Limit Advisor (${sorted.length})`
        : wantHighRisk
          ? `High Risk & Near-Limit (${sorted.length})`
          : `Matching Customers (${sorted.length})`,
      summary:
        sorted.length > 0
          ? `Combined pending balance: ${formatINR(combinedDue)}.`
          : 'No customers matched all selected filters.',
      facts:
        sorted.length > 0
          ? sorted.slice(0, 7).map((c) => {
              const dueFlag = c.rule && c.rule.nextDueDate <= todayKey ? ' · OVERDUE' : ''
              const val = wantAdvice && c.trust.suggestion
                ? `${formatINR(c.customer.balance)} · ${c.trust.suggestion.label}`
                : `${formatINR(c.customer.balance)} · ${c.trust.score}/100${dueFlag}`
              return {
                label: `${c.customer.name} (${c.trust.tier})`,
                value: val,
                tone:
                  c.trust.tier === 'High Risk' || dueFlag
                    ? 'danger'
                    : c.trust.tier === 'Reliable'
                      ? 'positive'
                      : 'warning',
              }
            })
          : [{ label: 'Filter Result', value: '0 matching accounts', tone: 'positive' }],
      followUpChips: ['Limit Advice', 'High Risk', 'Pending Dues', ...(sorted[0] ? [sorted[0].customer.name] : [])],
    }
  }

  if (/\b(sync|offline|queue|audit|pos|pos-1|pos-2|history|edits|deleted|conflict)\b/.test(q)) {
    const posMatch = q.match(/\b(pos-?\d)\b/)
    const actionMatch = q.match(/\b(credit_sale|cash_payment|stock_adjust|customer_edit|conflict_resolved)\b/)
    const filteredLogs = auditLogs.filter((log) => {
      if (posMatch && !log.summary.toLowerCase().includes(posMatch[1])) return false
      if (actionMatch && log.action.toLowerCase() !== actionMatch[1]) return false
      return true
    })
    const latestLogs: AuditLog[] = filteredLogs.slice(0, 4)
    return {
      id: makeId(),
      title: posMatch ? `Audit Trail (${posMatch[1].toUpperCase()})` : 'Sync & Audit Status',
      summary: `${stats.pendingSyncCount} pending mutation(s), ${stats.conflictCount} conflict(s) · ${filteredLogs.length} log(s).`,
      facts: [
        {
          label: 'Offline Queue',
          value: `${stats.pendingSyncCount} pending`,
          tone: stats.pendingSyncCount > 0 ? 'warning' : 'positive',
        },
        {
          label: 'Sync Conflicts',
          value: `${stats.conflictCount} conflict(s)`,
          tone: stats.conflictCount > 0 ? 'danger' : 'positive',
        },
        ...latestLogs.map((log) => ({
          label: `${log.action} · ${log.entityType.toUpperCase()}`,
          value: `${log.summary.slice(0, 34)} (${formatTime(log.timestamp)})`,
        })),
      ],
      followUpChips: ['Today Summary', 'Low Stock', 'Pending Dues'],
      actionRoute: { label: 'Open History', route: '/(tabs)/audit' },
    }
  }

  const prodMatches = rankProducts(ctx.cleaned || q, productIndex)
  const custMatches = rankCustomers(ctx.cleaned || q, customerIndex)
  const topProd = prodMatches[0]
  const topCust = custMatches[0]

  if (topProd && (!topCust || topProd.score >= topCust.score)) {
    const runnerUps = prodMatches.slice(1, 3).map((m) => m.item.product.name)
    return buildProductBriefing(topProd.item, runnerUps)
  }

  if (topCust) {
    const runnerUps = custMatches.slice(1, 3).map((m) => m.item.customer.name)
    return buildCustomerBriefing(topCust.item, runnerUps)
  }

  const sampleCustomers = customers.slice(0, 2).map((c) => c.name)
  const sampleProducts = products.slice(0, 2).map((p) => p.name)
  return {
    id: makeId(),
    title: 'Chotu Commands',
    summary:
      'No matching customer, product, or report keyword found. Try a 1-word lookup or pick a quick chip below.',
    facts: [
      { label: 'Reports', value: 'today, compare, low stock, stock value, dead stock, sync' },
      { label: 'Filters', value: 'reliable with due > 500, high risk overdue, limit advice' },
      { label: 'Relations', value: 'who bought <item>, what did <customer> buy, category' },
    ],
    followUpChips: [
      'Today Summary',
      'Today vs Yesterday',
      'Low Stock',
      'Limit Advice',
      ...sampleCustomers,
      ...sampleProducts,
    ],
  }
}
