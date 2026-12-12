import {
  getAllLedgerHistory,
  getAuditLogs,
  getCustomers,
  getDashboardStats,
  getProducts,
  type ProductWithUsage,
} from '../../db/queries'
import type { AppLanguage } from '../../i18n/translations'
import { formatINR, formatTime } from '../../lib/format'
import type { AuditLog, Customer, LedgerEntry } from '../../types/contract'
import { evaluateCustomerTrust, type TrustEvaluation, type TrustTier } from '../credit/trustAdvisor'
import {
  getAllReminderRules,
  getLocalTodayStr,
  type CustomerReminderRule,
} from '../reminders/reminderRules'

export interface AssistantFormatContext {
  lang: AppLanguage
  displayName: (name: string) => string
  displayProduct: (name: string) => string
  displayUnit: (unit: string) => string
}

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

const DEFAULT_FMT: AssistantFormatContext = {
  lang: 'en',
  displayName: (n) => n,
  displayProduct: (n) => n,
  displayUnit: (u) => u,
}

const FILLER_WORDS = new Set([
  'show', 'me', 'tell', 'what', 'is', 'the', 'all', 'give', 'list', 'how',
  'many', 'much', 'please', 'find', 'check', 'can', 'you', 'of', 'for',
  'in', 'a', 'an', 'are', 'with', 'my',
  'दिखाओ', 'बताओ', 'क्या', 'है', 'सभी', 'लिस्ट', 'कितना', 'कितने', 'कृपया', 'मेरा', 'मेरे',
  'ತೋರಿಸಿ', 'ಹೇಳಿ', 'ಏನು', 'ಎಲ್ಲಾ', 'ಪಟ್ಟಿ', 'ಎಷ್ಟು', 'ದಯವಿಟ್ಟು', 'ನನ್ನ',
])

const COMMAND_TEMPLATES_EN = [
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

const COMMAND_TEMPLATES_HI = [
  'आज का हिसाब',
  'आज बनाम कल',
  'कम स्टॉक',
  'स्टॉक मूल्य',
  'बेकार स्टॉक',
  'बकाया सूची',
  '1000 से ज्यादा बकाया',
  'अधिक जोखिम',
  'लिमिट सलाह',
  'सबसे ज्यादा बिक्री',
  'सिंक और पीओएस',
]

const COMMAND_TEMPLATES_KN = [
  'ಇಂದಿನ ಲೆಕ್ಕ',
  'ಇಂದು vs ನಿನ್ನೆ',
  'ಕಡಿಮೆ ಸ್ಟಾಕ್',
  'ಸ್ಟಾಕ್ ಮೌಲ್ಯ',
  'ಮಾರಾಟವಾಗದ ಸ್ಟಾಕ್',
  'ಬಾಕಿ ಪಟ್ಟಿ',
  '1000 ಕ್ಕಿಂತ ಹೆಚ್ಚು ಬಾಕಿ',
  'ಹೆಚ್ಚು ಅಪಾಯ',
  'ಮಿತಿ ಸಲಹೆ',
  'ಹೆಚ್ಚು ಮಾರಾಟ',
  'ಸಿಂಕ್ ಮತ್ತು ಪಿಒಎಸ್',
]

function tr(lang: AppLanguage, en: string, kn: string, hi: string): string {
  if (lang === 'kn') return kn
  if (lang === 'hi') return hi
  return en
}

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

function localTier(tier: TrustTier, lang: AppLanguage): string {
  if (lang === 'kn') {
    if (tier === 'Reliable') return 'ವಿಶ್ವಾಸಾರ್ಹ'
    if (tier === 'Moderate') return 'ಸಾಧಾರಣ'
    return 'ಹೆಚ್ಚು ಅಪಾಯ'
  }
  if (lang === 'hi') {
    if (tier === 'Reliable') return 'भरोसेमंद'
    if (tier === 'Moderate') return 'साधारण'
    return 'अधिक जोखिम'
  }
  return tier
}

export function parseQueryContext(rawQuery: string): QueryContext {
  const lower = rawQuery.trim().toLowerCase()

  let timeWindow: TimeWindow = 'all'
  if (/\byesterday\b|कल|\bkal\b|ನಿನ್ನೆ|\bninne\b/.test(lower)) timeWindow = 'yesterday'
  else if (/\btoday\b|आज|\baaj\b|ಇಂದು|ಇಂದಿನ|\bindu\b|\bindina\b/.test(lower)) timeWindow = 'today'
  else if (/\b(week|7\s*days)\b|हफ्ता|सप्ताह|ವಾರ/.test(lower)) timeWindow = 'week'
  else if (/\b(month|30\s*days)\b|महीना|ತಿಂಗಳು/.test(lower)) timeWindow = 'month'

  let range: NumericRange | null = null
  const betweenMatch =
    lower.match(/\bbetween\s+(\d+(?:\.\d+)?)\s+and\s+(\d+(?:\.\d+)?)\b/) ??
    lower.match(/(\d+(?:\.\d+)?)\s+से\s+(\d+(?:\.\d+)?)\s+तक/) ??
    lower.match(/(\d+(?:\.\d+)?)\s+ರಿಂದ\s+(\d+(?:\.\d+)?)\s+ವರೆಗೆ/)
  if (betweenMatch) {
    const a = Number(betweenMatch[1])
    const b = Number(betweenMatch[2])
    range = { min: Math.min(a, b), max: Math.max(a, b) }
  } else {
    const minMatch =
      lower.match(/(?:>=|>|above|more than|over|greater than|at least)\s*₹?\s*(\d+(?:\.\d+)?)/) ??
      lower.match(/(\d+(?:\.\d+)?)\s*(?:से ज्यादा|से अधिक|ऊपर|ಕ್ಕಿಂತ ಹೆಚ್ಚು|ಮೇಲ್ಪಟ್ಟು)/)
    const maxMatch =
      lower.match(/(?:<=|<|below|less than|under)\s*₹?\s*(\d+(?:\.\d+)?)/) ??
      lower.match(/(\d+(?:\.\d+)?)\s*(?:से कम|नीचे|ಕ್ಕಿಂತ ಕಡಿಮೆ|ಕೆಳಗೆ)/)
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
    .replace(/[?.,!।]+/g, ' ')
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

function windowLabel(window: TimeWindow, lang: AppLanguage): string {
  if (window === 'today') return tr(lang, 'Today', 'ಇಂದು', 'आज')
  if (window === 'yesterday') return tr(lang, 'Yesterday', 'ನಿನ್ನೆ', 'कल')
  if (window === 'week') return tr(lang, 'Last 7 Days', 'ಕಳೆದ 7 ದಿನ', 'पिछले 7 दिन')
  if (window === 'month') return tr(lang, 'Last 30 Days', 'ಕಳೆದ 30 ದಿನ', 'पिछले 30 दिन')
  return tr(lang, 'All-Time', 'ಒಟ್ಟು ಅವಧಿ', 'कुल समय')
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

function rankProducts(
  term: string,
  list: ProductKnowledge[],
  fmt: AssistantFormatContext,
): Array<{ item: ProductKnowledge; score: number }> {
  return list
    .map((item) => ({
      item,
      score: Math.max(
        fuzzyScore(term, item.product.name),
        fuzzyScore(term, fmt.displayProduct(item.product.name)),
        fuzzyScore(term, item.product.sku),
      ),
    }))
    .filter((x) => x.score >= 45)
    .sort((a, b) => b.score - a.score)
}

function rankCustomers(
  term: string,
  list: CustomerKnowledge[],
  fmt: AssistantFormatContext,
): Array<{ item: CustomerKnowledge; score: number }> {
  return list
    .map((item) => ({
      item,
      score: Math.max(
        fuzzyScore(term, item.customer.name),
        fuzzyScore(term, fmt.displayName(item.customer.name)),
        fuzzyScore(term, item.customer.phone),
      ),
    }))
    .filter((x) => x.score >= 45)
    .sort((a, b) => b.score - a.score)
}

function makeId(): string {
  return `ast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

function buildProductBriefing(
  match: ProductKnowledge,
  fmt: AssistantFormatContext,
  runnerUps: string[] = [],
): AssistantReply {
  const { lang } = fmt
  const p = match.product
  const pName = fmt.displayProduct(p.name)
  const pUnit = fmt.displayUnit(p.unit)
  const statusLabel =
    p.stockQty <= 0
      ? tr(lang, 'OUT OF STOCK', 'ಸ್ಟಾಕ್ ಖಾಲಿಯಾಗಿದೆ', 'स्टॉक खत्म')
      : p.isLowStock
        ? tr(lang, 'LOW STOCK', 'ಕಡಿಮೆ ಸ್ಟಾಕ್', 'कम स्टॉक')
        : tr(lang, 'HEALTHY', 'ಸಾಕಷ್ಟಿದೆ', 'पर्याप्त')
  const statusTone = p.stockQty <= 0 ? 'danger' : p.isLowStock ? 'warning' : 'positive'
  const topBuyer = match.buyers[0]

  return {
    id: makeId(),
    title: tr(lang, `Stock Briefing: ${pName}`, `ಸ್ಟಾಕ್ ಮಾಹಿತಿ: ${pName}`, `स्टॉक जानकारी: ${pName}`),
    summary: `${p.sku} · ${formatINR(p.price)}/${pUnit}`,
    facts: [
      {
        label: tr(lang, 'Remaining Stock', 'ಉಳಿದ ಸ್ಟಾಕ್', 'बचा हुआ स्टॉक'),
        value: `${p.stockQty} ${pUnit} ${tr(lang, 'left', 'ಉಳಿದಿದೆ', 'बाकी')}`,
        tone: statusTone,
      },
      {
        label: tr(lang, 'Used Today', 'ಇಂದು ಮಾರಾಟ', 'आज बिका'),
        value: p.todayUsed > 0 ? `-${p.todayUsed} ${pUnit}` : `0 ${pUnit}`,
      },
      { label: tr(lang, 'Unit Price', 'ಪ್ರತಿ ಘಟಕದ ಬೆಲೆ', 'इकाई कीमत'), value: formatINR(p.price) },
      { label: tr(lang, 'Stock Value', 'ಸ್ಟಾಕ್ ಮೌಲ್ಯ', 'स्टॉक मूल्य'), value: formatINR(match.stockValue) },
      { label: tr(lang, 'Status', 'ಸ್ಥಿತಿ', 'स्थिति'), value: statusLabel, tone: statusTone },
      { label: tr(lang, 'Total Units Sold', 'ಒಟ್ಟು ಮಾರಾಟ', 'कुल बिक्री'), value: `${match.totalSold} ${pUnit}` },
      {
        label: tr(lang, 'Top Buyer', 'ಪ್ರಮುಖ ಗ್ರಾಹಕ', 'शीर्ष ग्राहक'),
        value: topBuyer
          ? `${fmt.displayName(topBuyer.customerName)} (${topBuyer.totalQty} ${pUnit})`
          : tr(lang, 'No sales yet', 'ಇನ್ನೂ ಮಾರಾಟವಾಗಿಲ್ಲ', 'अभी कोई बिक्री नहीं'),
      },
    ],
    followUpChips: [
      tr(lang, `Who bought ${pName}?`, `${pName} ಯಾರು ಖರೀದಿಸಿದ್ದಾರೆ?`, `किसने खरीदा ${pName}?`),
      tr(lang, 'Low Stock', 'ಕಡಿಮೆ ಸ್ಟಾಕ್', 'कम स्टॉक'),
      ...runnerUps,
    ],
    actionRoute: {
      label: tr(lang, 'View Inventory', 'ದಾಸ್ತಾನು ನೋಡಿ', 'स्टॉक देखें'),
      route: '/(tabs)/inventory',
    },
  }
}

function buildCustomerBriefing(
  match: CustomerKnowledge,
  fmt: AssistantFormatContext,
  runnerUps: string[] = [],
): AssistantReply {
  const { lang } = fmt
  const c = match.customer
  const cName = fmt.displayName(c.name)
  const recent3 = match.entries.slice(0, 3)
  const trustTone =
    match.trust.tier === 'Reliable'
      ? 'positive'
      : match.trust.tier === 'Moderate'
        ? 'warning'
        : 'danger'

  return {
    id: makeId(),
    title: tr(lang, `Khata Briefing: ${cName}`, `ಖಾತೆ ಮಾಹಿತಿ: ${cName}`, `खाता जानकारी: ${cName}`),
    summary:
      lang === 'en'
        ? match.trust.reason
        : `${localTier(match.trust.tier, lang)} · ${match.utilizationPct}% ${tr(lang, 'used', 'ಬಳಕೆ', 'सीमा उपयोग')}`,
    facts: [
      {
        label: tr(lang, 'Pending Due', 'ಒಟ್ಟು ಬಾಕಿ', 'कुल बकाया'),
        value: c.balance > 0 ? formatINR(c.balance) : tr(lang, formatINR(0), 'ಯಾವುದೇ ಬಾಕಿ ಇಲ್ಲ', 'कोई बकाया नहीं'),
        tone: c.balance > 0 ? 'warning' : 'positive',
      },
      {
        label: tr(lang, 'Credit Limit', 'ಉದ್ರಿ ಮಿತಿ', 'उधार सीमा'),
        value: `${formatINR(c.creditLimit)} (${match.utilizationPct}%)`,
      },
      {
        label: tr(lang, 'Trust Score', 'ವಿಶ್ವಾಸ ಅಂಕ', 'विश्वास स्कोर'),
        value: `${match.trust.score}/100 · ${localTier(match.trust.tier, lang)}`,
        tone: trustTone,
      },
      {
        label: tr(lang, 'Next Reminder', 'ಮುಂದಿನ ಜ್ಞಾಪನೆ ದಿನಾಂಕ', 'अगली याद दिलाने की तारीख'),
        value: match.rule
          ? `${match.rule.frequency} · ${match.rule.nextDueDate}`
          : tr(lang, 'Not scheduled', 'ನಿಗದಿಯಾಗಿಲ್ಲ', 'सेट नहीं है'),
      },
      ...recent3.map((tx) => ({
        label:
          tx.type === 'CREDIT_SALE'
            ? tr(lang, 'Credit Bill', 'ಉದ್ರಿ ಬಿಲ್', 'उधार बिल')
            : tr(lang, 'Cash Paid', 'ನಗದು ಜಮಾ', 'नकद जमा'),
        value: `${formatINR(tx.amount)} · ${formatTime(tx.createdAt)}`,
        tone: (tx.type === 'CASH_PAYMENT' ? 'positive' : 'default') as AssistantFactRow['tone'],
      })),
    ],
    followUpChips: [
      tr(lang, `What did ${cName} buy?`, `${cName} ಏನು ಖರೀದಿಸಿದ್ದಾರೆ?`, `${cName} ने क्या खरीदा?`),
      tr(lang, 'Pending Dues', 'ಬಾಕಿ ಪಟ್ಟಿ', 'बकाया सूची'),
      ...runnerUps,
    ],
    actionRoute: {
      label: tr(lang, 'Open Khata', 'ಖಾತೆ ತೆರೆಯಿರಿ', 'खाता खोलें'),
      route: `/customer/${c.id}`,
    },
  }
}

export async function getAssistantSuggestions(
  partialInput: string,
  fmt: AssistantFormatContext = DEFAULT_FMT,
): Promise<string[]> {
  const q = partialInput.trim().toLowerCase()
  if (q.length < 2) return []

  const [customers, products] = await Promise.all([getCustomers(''), getProducts('', false)])
  const out: string[] = []
  const templates =
    fmt.lang === 'kn'
      ? COMMAND_TEMPLATES_KN
      : fmt.lang === 'hi'
        ? COMMAND_TEMPLATES_HI
        : COMMAND_TEMPLATES_EN

  for (const cmd of templates) {
    if (cmd.toLowerCase().includes(q)) out.push(cmd)
    if (out.length >= 3) break
  }

  for (const c of customers) {
    const loc = fmt.displayName(c.name)
    if (c.name.toLowerCase().includes(q) || loc.toLowerCase().includes(q) || c.phone.includes(q)) {
      out.push(loc)
      if (out.length >= 6) return out
    }
  }

  for (const p of products) {
    const loc = fmt.displayProduct(p.name)
    if (p.name.toLowerCase().includes(q) || loc.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)) {
      out.push(loc)
      if (out.length >= 6) return out
    }
  }

  return out
}

export async function queryOfflineStore(
  rawQuery: string,
  fmt: AssistantFormatContext = DEFAULT_FMT,
): Promise<AssistantReply> {
  const { lang } = fmt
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
    q.match(/^(?:who bought|buyers of|who purchased|किसने खरीदा|kisne kharida|ಯಾರು ಖರೀದಿಸಿದ್ದಾರೆ|yaru kharidisidare)\s+(.+)$/) ??
    q.match(/^(.+?)\s+(?:buyers|sold to|खरीददार|ಯಾರು ಖರೀದಿಸಿದ್ದಾರೆ|ಖರೀದಿದಾರರು|yaru kharidisidare)$/)
  if (whoBoughtMatch) {
    const target = whoBoughtMatch[1].replace(/[?।]+$/, '').trim()
    const match = rankProducts(target, productIndex, fmt)[0]?.item
    if (match) {
      const pName = fmt.displayProduct(match.product.name)
      const pUnit = fmt.displayUnit(match.product.unit)
      return {
        id: makeId(),
        title: tr(lang, `Buyers of ${pName}`, `${pName} ಖರೀದಿದಾರರು`, `${pName} के खरीदार`),
        summary:
          match.buyers.length > 0
            ? tr(
                lang,
                `${match.buyers.length} customer(s) bought ${match.totalSold} ${pUnit} total.`,
                `${match.buyers.length} ಗ್ರಾಹಕರು ಒಟ್ಟು ${match.totalSold} ${pUnit} ಖರೀದಿಸಿದ್ದಾರೆ.`,
                `${match.buyers.length} ग्राहक(ों) ने कुल ${match.totalSold} ${pUnit} खरीदा।`,
              )
            : tr(
                lang,
                `No credit sale records found for ${pName} yet.`,
                `${pName} ಇನ್ನೂ ಉದ್ರಿ ಮಾರಾಟವಾಗಿಲ್ಲ.`,
                `${pName} की अभी कोई उधार बिक्री नहीं है।`,
              ),
        facts:
          match.buyers.length > 0
            ? match.buyers.slice(0, 6).map((b) => ({
                label: fmt.displayName(b.customerName),
                value: `${b.totalQty} ${pUnit} · ${formatTime(b.lastDate)}`,
              }))
            : [{ label: tr(lang, 'Remaining Stock', 'ಉಳಿದ ಸ್ಟಾಕ್', 'बचा हुआ स्टॉक'), value: `${match.product.stockQty} ${pUnit}` }],
        followUpChips: [
          pName,
          tr(lang, 'Top Selling', 'ಹೆಚ್ಚು ಮಾರಾಟ', 'सबसे ज्यादा बिक्री'),
          tr(lang, 'Low Stock', 'ಕಡಿಮೆ ಸ್ಟಾಕ್', 'कम स्टॉक'),
        ],
        actionRoute: { label: tr(lang, 'View Inventory', 'ದಾಸ್ತಾನು ನೋಡಿ', 'स्टॉक देखें'), route: '/(tabs)/inventory' },
      }
    }
  }

  const whatBoughtMatch =
    q.match(/^(?:what did)\s+(.+?)\s+(?:buy|bought|purchase)$/) ??
    q.match(/^(.+?)\s+(?:ने क्या खरीदा|kya kharida|ಏನು ಖರೀದಿಸಿದ್ದಾರೆ|enu kharidisidare|items|purchases|bought)$/)
  if (whatBoughtMatch) {
    const target = whatBoughtMatch[1].replace(/[?।]+$/, '').trim()
    const match = rankCustomers(target, customerIndex, fmt)[0]?.item
    if (match) {
      const cName = fmt.displayName(match.customer.name)
      const sales = match.entries.filter((e) => e.type === 'CREDIT_SALE').slice(0, 6)
      return {
        id: makeId(),
        title: tr(lang, `Purchases by ${cName}`, `${cName} ಖರೀದಿ ವಿವರ`, `${cName} की खरीदारी`),
        summary:
          sales.length > 0
            ? tr(
                lang,
                `${sales.length} recent credit bill(s) · Pending ${formatINR(match.customer.balance)}.`,
                `${sales.length} ಇತ್ತೀಚಿನ ಉದ್ರಿ ಬಿಲ್ · ಬಾಕಿ ${formatINR(match.customer.balance)}`,
                `${sales.length} हालिया उधार बिल · बाकी ${formatINR(match.customer.balance)}`,
              )
            : tr(
                lang,
                `No itemized credit purchases recorded for ${cName}.`,
                `${cName} ಅವರ ಯಾವುದೇ ಉದ್ರಿ ಖರೀದಿ ದಾಖಲಾಗಿಲ್ಲ.`,
                `${cName} के नाम कोई उधार खरीदारी नहीं है।`,
              ),
        facts:
          sales.length > 0
            ? sales.map((s) => ({
                label: formatTime(s.createdAt),
                value:
                  s.items.length > 0
                    ? `${s.items.map((i) => `${fmt.displayProduct(i.productName)}×${i.qty}`).join(', ')} (${formatINR(s.amount)})`
                    : `${s.note || tr(lang, 'Credit Sale', 'ಉದ್ರಿ ಮಾರಾಟ', 'उधार बिक्री')} (${formatINR(s.amount)})`,
              }))
            : [{ label: tr(lang, 'Pending Due', 'ಒಟ್ಟು ಬಾಕಿ', 'कुल बकाया'), value: formatINR(match.customer.balance) }],
        followUpChips: [
          cName,
          tr(lang, 'Pending Dues', 'ಬಾಕಿ ಪಟ್ಟಿ', 'बकाया सूची'),
          tr(lang, 'Today Summary', 'ಇಂದಿನ ಲೆಕ್ಕ', 'आज का हिसाब'),
        ],
        actionRoute: { label: tr(lang, 'Open Khata', 'ಖಾತೆ ತೆರೆಯಿರಿ', 'खाता खोलें'), route: `/customer/${match.customer.id}` },
      }
    }
  }

  if (/\b(compare|vs)\b|बनाम|तुलना|\btulna\b|ಹೋಲಿಕೆ|\bholike\b/.test(q)) {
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
      title: tr(lang, 'Today vs Yesterday Comparison', 'ಇಂದು ಮತ್ತು ನಿನ್ನೆ ಹೋಲಿಕೆ', 'आज बनाम कल'),
      summary: tr(
        lang,
        `Comparing ${todayKey} against ${getOffsetDateKey(1)} from local SQLite.`,
        'ಸ್ಥಳೀಯ ಡೇಟಾದಿಂದ ಇಂದಿನ ಮತ್ತು ನಿನ್ನೆಯ ವ್ಯಾಪಾರ ಹೋಲಿಕೆ.',
        'स्थानीय डेटा से आज और कल की तुलना।',
      ),
      facts: [
        { label: tr(lang, 'Credit (Today vs Yest)', 'ಉದ್ರಿ (ಇಂದು vs ನಿನ್ನೆ)', 'उधार (आज बनाम कल)'), value: `${formatINR(tCredit)} vs ${formatINR(yCredit)}`, tone: 'warning' },
        { label: tr(lang, 'Cash (Today vs Yest)', 'ಜಮಾ (ಇಂದು vs ನಿನ್ನೆ)', 'जमा (आज बनाम कल)'), value: `${formatINR(tCash)} vs ${formatINR(yCash)}`, tone: 'positive' },
        { label: tr(lang, 'Net Today', 'ಇಂದಿನ ನಿವ್ವಳ ಲೆಕ್ಕ', 'आज का शुद्ध हिसाब'), value: `${tCash - tCredit >= 0 ? '+' : '-'}${formatINR(Math.abs(tCash - tCredit))}` },
        { label: tr(lang, 'Net Yesterday', 'ನಿನ್ನೆಯ ನಿವ್ವಳ ಲೆಕ್ಕ', 'कल का शुद्ध हिसाब'), value: `${yCash - yCredit >= 0 ? '+' : '-'}${formatINR(Math.abs(yCash - yCredit))}` },
        { label: tr(lang, 'Bills (Today vs Yest)', 'ಬಿಲ್ ಸಂಖ್ಯೆ (ಇಂದು vs ನಿನ್ನೆ)', 'बिल संख्या (आज बनाम कल)'), value: `${todayEntries.length} vs ${yestEntries.length}` },
      ],
      followUpChips: [
        tr(lang, 'Today Summary', 'ಇಂದಿನ ಲೆಕ್ಕ', 'आज का हिसाब'),
        tr(lang, 'Stock Value', 'ಸ್ಟಾಕ್ ಮೌಲ್ಯ', 'स्टॉक मूल्य'),
        tr(lang, 'Pending Dues', 'ಬಾಕಿ ಪಟ್ಟಿ', 'बकाया सूची'),
      ],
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
    const totalLimit = customers.reduce((s, c) => s + Math.max(0, c.creditLimit), 0)
    const storeUtilPct = totalLimit > 0 ? Math.round((stats.totalReceivable / totalLimit) * 100) : 0

    return {
      id: makeId(),
      title: `${tr(lang, 'Financial Analytics', 'ಆರ್ಥಿಕ ವಿಶ್ಲೇಷಣೆ', 'वित्तीय विश्लेषण')} (${windowLabel(ctx.timeWindow, lang)})`,
      summary: tr(lang, `${winEntries.length} ledger transaction(s) analyzed.`, `${winEntries.length} ವಹಿವಾಟುಗಳ ವಿಶ್ಲೇಷಣೆ.`, `${winEntries.length} लेनदेन का विश्लेषण।`),
      facts: [
        { label: tr(lang, 'Credit Issued', 'ನೀಡಿದ ಉದ್ರಿ', 'दिया गया उधार'), value: formatINR(creditSum), tone: 'warning' },
        { label: tr(lang, 'Cash Collected', 'ಸಂಗ್ರಹಿಸಿದ ಜಮಾ', 'जमा हुई राशि'), value: formatINR(cashSum), tone: 'positive' },
        { label: tr(lang, 'Net Cashflow', 'ನಿವ್ವಳ ನಗದು ಹರಿವು', 'शुद्ध नकद प्रवाह'), value: `${net >= 0 ? '+' : '-'}${formatINR(Math.abs(net))}`, tone: net >= 0 ? 'positive' : 'warning' },
        { label: tr(lang, 'Recovery Rate', 'ವಸೂಲಾತಿ ದರ', 'वसूली दर'), value: `${recoveryPct}%` },
        { label: tr(lang, 'Average Credit Bill', 'ಸರಾಸರಿ ಉದ್ರಿ ಬಿಲ್', 'औसत उधार बिल'), value: formatINR(avgBill) },
        { label: tr(lang, 'Store Limit Utilization', 'ಒಟ್ಟು ಮಿತಿ ಬಳಕೆ', 'स्टोर सीमा उपयोग'), value: `${storeUtilPct}% (${formatINR(totalLimit)})` },
      ],
      followUpChips: [
        tr(lang, 'Compare today vs yesterday', 'ಇಂದು vs ನಿನ್ನೆ', 'आज बनाम कल'),
        tr(lang, 'Stock Value', 'ಸ್ಟಾಕ್ ಮೌಲ್ಯ', 'स्टॉक मूल्य'),
        tr(lang, 'Limit Advice', 'ಮಿತಿ ಸಲಹೆ', 'लिमिट सलाह'),
      ],
    }
  }

  if (
    (/\b(today|summary|report|sales|cash)\b/.test(q) ||
      /आज|सारांश|हिसाब|रिपोर्ट|बिक्री|जमा|\baaj\b|\bhisab\b|\bbikri\b|\bjama\b/.test(q) ||
      /ಇಂದು|ಇಂದಿನ|ಸಾರಾಂಶ|ಲೆಕ್ಕ|ವರದಿ|ಮಾರಾಟ|ಜಮಾ|\bindu\b|\bindina\b|\blekka\b|\bmarata\b/.test(q)) &&
    !/बकाया|उधार|कम|स्टॉक|सिंक|पीओएस|ಬಾಕಿ|ಉದ್ರಿ|ಕಡಿಮೆ|ಸ್ಟಾಕ್|ಸಿಂಕ್|ಪಿಒಎಸ್/.test(q) &&
    rankCustomers(q, customerIndex, fmt).length === 0
  ) {
    const netToday = stats.todayCash - stats.todayCredit
    return {
      id: makeId(),
      title: tr(lang, "Today's Counter Summary", 'ಇಂದಿನ ವ್ಯಾಪಾರ ಸಾರಾಂಶ', 'आज का हिसाब'),
      summary: tr(lang, `Live snapshot from local SQLite for ${todayKey}.`, `ಇಂದಿನ (${todayKey}) ಕೌಂಟರ್ ಲೆಕ್ಕ.`, `आज (${todayKey}) का काउंटर सारांश।`),
      facts: [
        { label: tr(lang, "Today's Credit Given", 'ಇಂದಿನ ಉದ್ರಿ', 'आज का उधार'), value: formatINR(stats.todayCredit), tone: 'warning' },
        { label: tr(lang, "Today's Cash Collected", 'ಇಂದಿನ ಜಮಾ', 'आज की जमा राशि'), value: formatINR(stats.todayCash), tone: 'positive' },
        {
          label: tr(lang, 'Net Today', 'ಇಂದಿನ ನಿವ್ವಳ ವ್ಯತ್ಯಾಸ', 'आज का शुद्ध अंतर'),
          value: `${netToday >= 0 ? '+' : '-'}${formatINR(Math.abs(netToday))}`,
          tone: netToday >= 0 ? 'positive' : 'warning',
        },
        { label: tr(lang, 'Bills Recorded Today', 'ಇಂದಿನ ಬಿಲ್‌ಗಳು', 'आज के बिल'), value: String(todayBillCount) },
        {
          label: tr(lang, 'Top Item Sold Today', 'ಇಂದು ಹೆಚ್ಚು ಮಾರಾಟವಾದ ಸಾಮಾನು', 'आज सबसे ज़्यादा बिका'),
          value: topTodayItem
            ? `${fmt.displayProduct(topTodayItem.name)} (${topTodayItem.qty})`
            : tr(lang, 'None today', 'ಇಂದು ಮಾರಾಟವಿಲ್ಲ', 'आज कोई बिक्री नहीं'),
        },
        { label: tr(lang, 'Total Store Receivable', 'ಒಟ್ಟು ಬರಬೇಕಾದ ಬಾಕಿ', 'कुल स्टोर बकाया'), value: formatINR(stats.totalReceivable), tone: 'danger' },
      ],
      followUpChips: [
        tr(lang, 'Compare today vs yesterday', 'ಇಂದು vs ನಿನ್ನೆ', 'आज बनाम कल'),
        tr(lang, 'Low Stock', 'ಕಡಿಮೆ ಸ್ಟಾಕ್', 'कम स्टॉक'),
        tr(lang, 'Pending Dues', 'ಬಾಕಿ ಪಟ್ಟಿ', 'बकाया सूची'),
        tr(lang, 'Sync & POS', 'ಸಿಂಕ್ ಮತ್ತು ಪಿಒಎಸ್', 'सिंक और पीओएस'),
      ],
    }
  }

  if (/\b(value|valuation|worth|dead|unsold|slow|burn|days left|at risk)\b|कीमत|मूल्य|बेकार|बंद|\bkimat\b|\bbekar\b|ಮೌಲ್ಯ|ಬೆಲೆ|ಮಾರಾಟವಾಗದ|ಹಳೆಯ|\bmoulya\b|\bbele\b/.test(q)) {
    const totalValuation = productIndex.reduce((s, p) => s + p.stockValue, 0)
    const lowStockVal = productIndex.filter((p) => p.product.isLowStock).reduce((s, p) => s + p.stockValue, 0)
    const deadItems = productIndex.filter((p) => p.totalSold === 0)

    if (/\b(dead|unsold|slow)\b|बेकार|बंद|\bbekar\b|ಮಾರಾಟವಾಗದ|ಹಳೆಯ/.test(q)) {
      return {
        id: makeId(),
        title: tr(lang, `Dead / Slow-Moving Stock (${deadItems.length})`, `ಮಾರಾಟವಾಗದ ಸ್ಟಾಕ್ (${deadItems.length})`, `बेकार / कम बिकने वाला स्टॉक (${deadItems.length})`),
        summary: tr(
          lang,
          `${deadItems.length} item(s) have 0 recorded sales in SQLite.`,
          `${deadItems.length} ಸಾಮಾನುಗಳು ಇನ್ನೂ ಮಾರಾಟವಾಗಿಲ್ಲ.`,
          `${deadItems.length} सामान की कोई बिक्री दर्ज नहीं हुई है।`,
        ),
        facts:
          deadItems.length > 0
            ? deadItems.slice(0, ctx.topN).map((p) => ({
                label: fmt.displayProduct(p.product.name),
                value: `${p.product.stockQty} ${fmt.displayUnit(p.product.unit)} · ${formatINR(p.stockValue)}`,
                tone: 'warning',
              }))
            : [{ label: tr(lang, 'Inventory Turnover', 'ಸ್ಟಾಕ್ ಸ್ಥಿತಿ', 'स्टॉक स्थिति'), value: tr(lang, 'All items have recorded sales', 'ಎಲ್ಲಾ ಸಾಮಾನುಗಳು ಮಾರಾಟವಾಗುತ್ತಿವೆ', 'सभी सामान बिक रहे हैं'), tone: 'positive' }],
        followUpChips: [
          tr(lang, 'Stock Value', 'ಸ್ಟಾಕ್ ಮೌಲ್ಯ', 'स्टॉक मूल्य'),
          tr(lang, 'Top Selling', 'ಹೆಚ್ಚು ಮಾರಾಟ', 'सबसे ज्यादा बिक्री'),
          tr(lang, 'Low Stock', 'ಕಡಿಮೆ ಸ್ಟಾಕ್', 'कम स्टॉक'),
        ],
        actionRoute: { label: tr(lang, 'View Inventory', 'ದಾಸ್ತಾನು ನೋಡಿ', 'स्टॉक देखें'), route: '/(tabs)/inventory' },
      }
    }

    return {
      id: makeId(),
      title: tr(lang, 'Inventory Valuation & Burn Rate', 'ಸ್ಟಾಕ್ ಮೌಲ್ಯ ಮತ್ತು ಮಾರಾಟ', 'स्टॉक मूल्य और बिक्री'),
      summary: tr(lang, `${products.length} SKU(s) · ${deadItems.length} slow-moving item(s).`, `${products.length} ಸಾಮಾನು · ${deadItems.length} ಮಾರಾಟವಾಗದ ಸಾಮಾನು`, `${products.length} सामान · ${deadItems.length} बिना बिका सामान`),
      facts: [
        { label: tr(lang, 'Total Retail Value', 'ಒಟ್ಟು ಸ್ಟಾಕ್ ಮೌಲ್ಯ', 'कुल स्टॉक मूल्य'), value: formatINR(totalValuation), tone: 'positive' },
        { label: tr(lang, 'Low-Stock Value at Risk', 'ಕಡಿಮೆ ಸ್ಟಾಕ್ ಮೌಲ್ಯ', 'कम स्टॉक का मूल्य'), value: formatINR(lowStockVal), tone: lowStockVal > 0 ? 'warning' : 'positive' },
        { label: tr(lang, 'Dead / Unsold Items', 'ಮಾರಾಟವಾಗದ ಸಾಮಾನು', 'बिना बिका सामान'), value: `${deadItems.length}` },
      ],
      followUpChips: [
        tr(lang, 'Dead stock', 'ಮಾರಾಟವಾಗದ ಸ್ಟಾಕ್', 'बेकार स्टॉक'),
        tr(lang, 'Low Stock', 'ಕಡಿಮೆ ಸ್ಟಾಕ್', 'कम स्टॉक'),
        tr(lang, 'Top Selling', 'ಹೆಚ್ಚು ಮಾರಾಟ', 'सबसे ज्यादा बिक्री'),
      ],
      actionRoute: { label: tr(lang, 'View Inventory', 'ದಾಸ್ತಾನು ನೋಡಿ', 'स्टॉक देखें'), route: '/(tabs)/inventory' },
    }
  }

  if (/\b(low|short|empty|restock)\b|कम|खत्म|खाली|मंगवाना|\bkam\b|\bkhatam\b|\bkhali\b|ಕಡಿಮೆ|ಖಾಲಿ|ಮುಗಿದಿದೆ|ತರಿಸಬೇಕು|\bkadime\b|\bmugidide\b/.test(q) || q === 'low stock' || q === 'stock' || q === 'स्टॉक' || q === 'ಸ್ಟಾಕ್') {
    const lowItems = productIndex.filter((p) => p.product.isLowStock)
    return {
      id: makeId(),
      title: tr(lang, `Low Stock Alert (${lowItems.length})`, `ಕಡಿಮೆ ಮತ್ತು ಖಾಲಿ ಸ್ಟಾಕ್ (${lowItems.length})`, `कम और खत्म स्टॉक (${lowItems.length})`),
      summary:
        lowItems.length > 0
          ? tr(lang, `${lowItems.length} item(s) at or below their minimum alert threshold.`, `${lowItems.length} ಸಾಮಾನುಗಳು ಕನಿಷ್ಠ ಮಿತಿಗಿಂತ ಕಡಿಮೆ ಇವೆ.`, `${lowItems.length} सामान न्यूनतम सीमा से कम हैं।`)
          : tr(lang, 'All items well stocked above their minimum threshold.', 'ಎಲ್ಲಾ ಸಾಮಾನುಗಳು ಸಾಕಷ್ಟು ಸ್ಟಾಕ್‌ನಲ್ಲಿವೆ.', 'सभी सामान पर्याप्त स्टॉक में हैं।'),
      facts:
        lowItems.length > 0
          ? lowItems.slice(0, 8).map((p) => ({
              label: fmt.displayProduct(p.product.name),
              value: `${p.product.stockQty} ${fmt.displayUnit(p.product.unit)} ${tr(lang, 'left', 'ಉಳಿದಿದೆ', 'बाकी')} · ${tr(lang, 'Alert', 'ಎಚ್ಚರಿಕೆ', 'अलर्ट')} ≤ ${p.product.lowStockThreshold}`,
              tone: p.product.stockQty <= 0 ? 'danger' : 'warning',
            }))
          : [{ label: tr(lang, 'Inventory Status', 'ಸ್ಟಾಕ್ ಸ್ಥಿತಿ', 'स्टॉक स्थिति'), value: `${products.length} ${tr(lang, 'items healthy', 'ಸಾಮಾನುಗಳು ಸರಿಯಿವೆ', 'सामान सही हैं')}`, tone: 'positive' }],
      followUpChips: [
        tr(lang, 'Stock Value', 'ಸ್ಟಾಕ್ ಮೌಲ್ಯ', 'स्टॉक मूल्य'),
        tr(lang, 'Top Selling', 'ಹೆಚ್ಚು ಮಾರಾಟ', 'सबसे ज्यादा बिक्री'),
        tr(lang, 'Today Summary', 'ಇಂದಿನ ಲೆಕ್ಕ', 'आज का हिसाब'),
      ],
      actionRoute: { label: tr(lang, 'View Inventory', 'ದಾಸ್ತಾನು ನೋಡಿ', 'स्टॉक देखें'), route: '/(tabs)/inventory' },
    }
  }

  if (/\b(top|best|selling)\b|सबसे ज्यादा|तेज|\bsabse zyada\b|ಹೆಚ್ಚು ಮಾರಾಟ|ವೇಗವಾಗಿ|\bhechu marata\b/.test(q)) {
    const totalValuation = productIndex.reduce((sum, p) => sum + p.stockValue, 0)
    const topList = [...productIndex].sort((a, b) => b.totalSold - a.totalSold).slice(0, ctx.topN)
    return {
      id: makeId(),
      title: tr(lang, `Top ${ctx.topN} Best Sellers`, `ಅತಿ ಹೆಚ್ಚು ಮಾರಾಟವಾಗುವ ${ctx.topN} ಸಾಮಾನುಗಳು`, `शीर्ष ${ctx.topN} सबसे ज्यादा बिक्री`),
      summary: tr(lang, `Total inventory value is ${formatINR(totalValuation)}.`, `ಒಟ್ಟು ಸ್ಟಾಕ್ ಮೌಲ್ಯ ${formatINR(totalValuation)}.`, `कुल स्टॉक मूल्य ${formatINR(totalValuation)}.`),
      facts: topList.map((p, i) => ({
        label: `#${i + 1} ${fmt.displayProduct(p.product.name)}`,
        value: `${p.totalSold} ${fmt.displayUnit(p.product.unit)} ${tr(lang, 'sold', 'ಮಾರಾಟ', 'बिका')} · ${p.product.stockQty} ${tr(lang, 'left', 'ಉಳಿದಿದೆ', 'बाकी')}`,
      })),
      followUpChips: [
        tr(lang, 'Stock Value', 'ಸ್ಟಾಕ್ ಮೌಲ್ಯ', 'स्टॉक मूल्य'),
        tr(lang, 'Low Stock', 'ಕಡಿಮೆ ಸ್ಟಾಕ್', 'कम स्टॉक'),
        ...(topList[0]
          ? [
              tr(
                lang,
                `Who bought ${topList[0].product.name}?`,
                `${fmt.displayProduct(topList[0].product.name)} ಯಾರು ಖರೀದಿಸಿದ್ದಾರೆ?`,
                `किसने खरीदा ${fmt.displayProduct(topList[0].product.name)}?`,
              ),
            ]
          : []),
      ],
      actionRoute: { label: tr(lang, 'View Inventory', 'ದಾಸ್ತಾನು ನೋಡಿ', 'स्टॉक देखें'), route: '/(tabs)/inventory' },
    }
  }

  const isCompoundCustomerFilter =
    /\b(reliable|moderate|risk|trust|cibil|limit|freeze|advice|near|inactive|overdue|due|pending|unpaid|zero|0 balance)\b/.test(q) ||
    /जोखिम|भरोसा|विश्वास|लिमिट|सीमा|रोक|सलाह|बाकी|बकाया|उधार|उधारी|\bjokhim\b|\bbharosa\b|\bseema\b|\bbaki\b|\bbakaya\b|\budhaar\b|\budhari\b/.test(q) ||
    /ಅಪಾಯ|ವಿಶ್ವಾಸ|ನಂಬಿಕೆ|ಮಿತಿ|ತಡೆ|ಸಲಹೆ|ಬಾಕಿ|ಉದ್ರಿ|ಸಾಲ|ಬರಬೇಕಾದ|\bapaya\b|\bvishwasa\b|\bmiti\b|\bbaki\b|\budri\b|\bsala\b/.test(q) ||
    ctx.range !== null

  if (isCompoundCustomerFilter) {
    const wantReliable = /\breliable\b|भरोसेमंद|ವಿಶ್ವಾಸಾರ್ಹ/.test(q)
    const wantModerate = /\bmoderate\b|साधारण|ಸಾಧಾರಣ/.test(q)
    const wantHighRisk = /\b(high risk|risk)\b|जोखिम|\bjokhim\b|ಅಪಾಯ|\bapaya\b/.test(q)
    const wantOverdue = /\boverdue\b|देरी|ಅವಧಿ/.test(q)
    const wantInactive = /\binactive\b/.test(q)
    const wantNearLimit = /\b(near limit|freeze)\b|सीमा|रोक|\bseema\b|ತಡೆ/.test(q)
    const wantAdvice = /\b(advice|limit advice)\b|सलाह|ಸಲಹೆ/.test(q)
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
      if (!wantZero && !wantInactive && !wantReliable && !wantAdvice && ctx.range === null && (/\b(due|pending|unpaid)\b|बाकी|बकाया|उधार|ಬಾಕಿ|ಉದ್ರಿ|ಸಾಲ|\bbaki\b|\budri\b/.test(q))) {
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
        ? tr(lang, `Credit Limit Advisor (${sorted.length})`, `ಮಿತಿ ಸಲಹೆ (${sorted.length})`, `लिमिट सलाह (${sorted.length})`)
        : wantHighRisk
          ? tr(lang, `High Risk & Near-Limit (${sorted.length})`, `ಹೆಚ್ಚು ಅಪಾಯದ ಗ್ರಾಹಕರು (${sorted.length})`, `अधिक जोखिम वाले ग्राहक (${sorted.length})`)
          : tr(lang, `Matching Customers (${sorted.length})`, `ಬಾಕಿ ಮೊತ್ತದ ಪಟ್ಟಿ (${sorted.length})`, `बकाया राशि सूची (${sorted.length})`),
      summary:
        sorted.length > 0
          ? tr(lang, `Combined pending balance: ${formatINR(combinedDue)}.`, `ಒಟ್ಟು ಬಾಕಿ ಮೊತ್ತ: ${formatINR(combinedDue)}`, `कुल बकाया: ${formatINR(combinedDue)}`)
          : tr(lang, 'No customers matched all selected filters.', 'ಈ ಶರತ್ತಿಗೆ ಯಾವುದೇ ಗ್ರಾಹಕರು ಕಂಡುಬಂದಿಲ್ಲ.', 'कोई ग्राहक इस शर्त से मेल नहीं खाता।'),
      facts:
        sorted.length > 0
          ? sorted.slice(0, 7).map((c) => {
              const dueFlag = c.rule && c.rule.nextDueDate <= todayKey ? tr(lang, ' · OVERDUE', ' · ಬಾಕಿ ಇದೆ', ' · देय') : ''
              return {
                label: `${fmt.displayName(c.customer.name)} (${localTier(c.trust.tier, lang)})`,
                value: `${formatINR(c.customer.balance)} · ${c.trust.score}/100${dueFlag}`,
                tone:
                  c.trust.tier === 'High Risk' || dueFlag
                    ? 'danger'
                    : c.trust.tier === 'Reliable'
                      ? 'positive'
                      : 'warning',
              }
            })
          : [{ label: tr(lang, 'Filter Result', 'ಫಲಿತಾಂಶ', 'परिणाम'), value: tr(lang, '0 matching accounts', '0 ಗ್ರಾಹಕರು', '0 ग्राहक'), tone: 'positive' }],
      followUpChips: [
        tr(lang, 'Limit Advice', 'ಮಿತಿ ಸಲಹೆ', 'लिमिट सलाह'),
        tr(lang, 'High Risk', 'ಹೆಚ್ಚು ಅಪಾಯ', 'अधिक जोखिम'),
        tr(lang, 'Pending Dues', 'ಬಾಕಿ ಪಟ್ಟಿ', 'बकाया सूची'),
        ...(sorted[0] ? [fmt.displayName(sorted[0].customer.name)] : []),
      ],
    }
  }

  if (/\b(sync|offline|queue|audit|pos|pos-1|pos-2|history|edits|deleted|conflict)\b|सिंक|ऑफलाइन|ऑडिट|इतिहास|पीओएस|\bitihas\b|ಸಿಂಕ್|ಆಫ್‌ಲೈನ್|ಲೆಕ್ಕಪತ್ರ|ಇತಿಹಾಸ|ಪಿಒಎಸ್|\bitihasa\b/.test(q)) {
    const latestLogs: AuditLog[] = auditLogs.slice(0, 4)
    return {
      id: makeId(),
      title: tr(lang, 'Sync & Audit Status', 'ಸಿಂಕ್ ಮತ್ತು ಪಿಒಎಸ್ ಸ್ಥಿತಿ', 'सिंक और पीओएस स्थिति'),
      summary: tr(
        lang,
        `${stats.pendingSyncCount} pending mutation(s), ${stats.conflictCount} conflict(s).`,
        `${stats.pendingSyncCount} ಸಿಂಕ್ ಬಾಕಿ, ${stats.conflictCount} ಸಂಘರ್ಷ.`,
        `${stats.pendingSyncCount} सिंक बाकी, ${stats.conflictCount} टकराव।`,
      ),
      facts: [
        {
          label: tr(lang, 'Offline Queue', 'ಆಫ್‌ಲೈನ್ ಸರದಿ', 'ऑफलाइन कतार'),
          value: `${stats.pendingSyncCount} ${tr(lang, 'pending', 'ಬಾಕಿ', 'बाकी')}`,
          tone: stats.pendingSyncCount > 0 ? 'warning' : 'positive',
        },
        {
          label: tr(lang, 'Sync Conflicts', 'ಸಿಂಕ್ ಸಂಘರ್ಷ', 'सिंक टकराव'),
          value: String(stats.conflictCount),
          tone: stats.conflictCount > 0 ? 'danger' : 'positive',
        },
        ...latestLogs.map((log) => ({
          label: `${log.action} · ${log.entityType.toUpperCase()}`,
          value: `${log.summary.slice(0, 32)} (${formatTime(log.timestamp)})`,
        })),
      ],
      followUpChips: [
        tr(lang, 'Today Summary', 'ಇಂದಿನ ಲೆಕ್ಕ', 'आज का हिसाब'),
        tr(lang, 'Low Stock', 'ಕಡಿಮೆ ಸ್ಟಾಕ್', 'कम स्टॉक'),
        tr(lang, 'Pending Dues', 'ಬಾಕಿ ಪಟ್ಟಿ', 'बकाया सूची'),
      ],
      actionRoute: { label: tr(lang, 'Open History', 'ಇತಿಹಾಸ ನೋಡಿ', 'इतिहास देखें'), route: '/(tabs)/audit' },
    }
  }

  const prodMatches = rankProducts(ctx.cleaned || q, productIndex, fmt)
  const custMatches = rankCustomers(ctx.cleaned || q, customerIndex, fmt)
  const topProd = prodMatches[0]
  const topCust = custMatches[0]

  if (topProd && (!topCust || topProd.score >= topCust.score)) {
    const runnerUps = prodMatches.slice(1, 3).map((m) => fmt.displayProduct(m.item.product.name))
    return buildProductBriefing(topProd.item, fmt, runnerUps)
  }

  if (topCust) {
    const runnerUps = custMatches.slice(1, 3).map((m) => fmt.displayName(m.item.customer.name))
    return buildCustomerBriefing(topCust.item, fmt, runnerUps)
  }

  const sampleCustomers = customers.slice(0, 2).map((c) => fmt.displayName(c.name))
  const sampleProducts = products.slice(0, 2).map((p) => fmt.displayProduct(p.name))
  return {
    id: makeId(),
    title: tr(lang, 'Chotu Commands', 'ಅಂಗಡಿ ಸಹಾಯಕ ಮಾರ್ಗದರ್ಶಿ', 'छोटू कमांड गाइड'),
    summary: tr(
      lang,
      'No matching customer, product, or report keyword found. Try a 1-word lookup or pick a quick chip below.',
      'ಯಾವುದೇ ಗ್ರಾಹಕರು ಅಥವಾ ಸಾಮಾನು ಕಂಡುಬಂದಿಲ್ಲ. ಕೆಳಗಿನ ಬಟನ್ ಒತ್ತಿ ಅಥವಾ 1 ಪದ ಬರೆಯಿರಿ.',
      'कोई मेल नहीं मिला। नीचे दिए गए बटन दबाएं या ग्राहक/सामान का नाम लिखें।',
    ),
    facts: [
      { label: tr(lang, 'Reports', 'ವರದಿಗಳು', 'रिपोर्ट'), value: tr(lang, 'today, compare, low stock, stock value, sync', 'ಇಂದಿನ ಲೆಕ್ಕ, ಕಡಿಮೆ ಸ್ಟಾಕ್, ಸ್ಟಾಕ್ ಮೌಲ್ಯ, ಸಿಂಕ್', 'आज का हिसाब, कम स्टॉक, स्टॉक मूल्य, सिंक') },
      { label: tr(lang, 'Filters', 'ಫಿಲ್ಟರ್‌ಗಳು', 'ग्राहक फ़िल्टर'), value: tr(lang, 'pending dues, high risk, limit advice', 'ಬಾಕಿ ಪಟ್ಟಿ, ಹೆಚ್ಚು ಅಪಾಯ, ಮಿತಿ ಸಲಹೆ', 'बकाया सूची, अधिक जोखिम, लिमिट सलाह') },
      { label: tr(lang, '1-Word Lookup', 'ತ್ವರಿತ ಹುಡುಕಾಟ', 'तुरंत खोज'), value: tr(lang, 'Type any customer or product name', 'ಯಾವುದೇ ಗ್ರಾಹಕರು ಅಥವಾ ಸಾಮಾನು ಹೆಸರು ಬರೆಯಿರಿ', 'किसी भी ग्राहक या सामान का नाम लिखें') },
    ],
    followUpChips: [
      tr(lang, 'Today Summary', 'ಇಂದಿನ ಲೆಕ್ಕ', 'आज का हिसाब'),
      tr(lang, 'Compare today vs yesterday', 'ಇಂದು vs ನಿನ್ನೆ', 'आज बनाम कल'),
      tr(lang, 'Low Stock', 'ಕಡಿಮೆ ಸ್ಟಾಕ್', 'कम स्टॉक'),
      tr(lang, 'Limit Advice', 'ಮಿತಿ ಸಲಹೆ', 'लिमिट सलाह'),
      ...sampleCustomers,
      ...sampleProducts,
    ],
  }
}
