import { getAppMeta, getDb, newId, notifyDbChange, setAppMeta } from '../../db/sqlite'
import type { Customer, LedgerEntry } from '../../types/contract'

export type ReminderFrequency = 'ONCE' | 'WEEKLY' | 'MONTHLY'

export interface CustomerReminderRule {
  customerId: string
  frequency: ReminderFrequency
  nextDueDate: string
  dayOfWeek?: number
  dayOfMonth?: number
  minBalanceTrigger?: number | null
  customTemplate?: string
  lastSentAt?: string | null
  updatedAt: string
}

export type SuggestedReminderStatus =
  | 'OVERDUE'
  | 'DUE_TODAY'
  | 'UPCOMING'
  | 'THRESHOLD'
  | 'SUGGESTED'

export interface SuggestedReminder {
  customer: Customer
  rule: CustomerReminderRule | null
  status: SuggestedReminderStatus
  daysUntilDue: number | null
}

const REMINDERS_KEY = 'customer_reminders'
const SENT_REMINDERS_KEY = 'sent_reminders_log'

export interface SentReminderRecord {
  id: string
  customerId: string
  customerName: string
  customerPhone: string
  channel: 'WHATSAPP' | 'SMS' | 'SHARE'
  amount: number
  message: string
  upiId?: string
  sentAt: string
}

export async function getSentReminders(): Promise<SentReminderRecord[]> {
  const saved = await getAppMeta<SentReminderRecord[]>(SENT_REMINDERS_KEY)
  return Array.isArray(saved) ? saved : []
}

export function getLocalTodayStr(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function addDaysStr(days: number, baseStr?: string): string {
  const d = baseStr ? new Date(`${baseStr}T00:00:00`) : new Date()
  d.setDate(d.getDate() + days)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function getNextSundayStr(): string {
  const d = new Date()
  const diff = (7 - d.getDay()) % 7 || 7
  d.setDate(d.getDate() + diff)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function getFirstOfNextMonthStr(): string {
  const d = new Date()
  d.setMonth(d.getMonth() + 1, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
}

export async function getAllReminderRules(): Promise<Record<string, CustomerReminderRule>> {
  const map = await getAppMeta<Record<string, CustomerReminderRule>>(REMINDERS_KEY)
  return map && typeof map === 'object' ? map : {}
}

export async function saveReminderRules(rules: CustomerReminderRule[]): Promise<void> {
  const map = await getAllReminderRules()
  for (const rule of rules) {
    map[rule.customerId] = rule
  }
  await setAppMeta(REMINDERS_KEY, map)
}

export async function deleteReminderRule(customerId: string): Promise<void> {
  const map = await getAllReminderRules()
  delete map[customerId]
  await setAppMeta(REMINDERS_KEY, map)
}

export function advanceNextDueDate(
  rule: CustomerReminderRule,
  fromDate?: string,
): CustomerReminderRule | null {
  if (rule.frequency === 'ONCE') {
    return null
  }

  const base = fromDate || rule.nextDueDate || getLocalTodayStr()
  const nowIso = new Date().toISOString()

  if (rule.frequency === 'WEEKLY') {
    return {
      ...rule,
      nextDueDate: addDaysStr(7, base),
      lastSentAt: nowIso,
      updatedAt: nowIso,
    }
  }

  const parts = base.split('-').map(Number)
  const year = parts[0] || new Date().getFullYear()
  const month = (parts[1] || new Date().getMonth() + 1) - 1
  const targetDay = rule.dayOfMonth ?? parts[2] ?? 1
  const nextMonth = new Date(year, month + 1, 1)
  const lastDayOfNextMonth = new Date(
    nextMonth.getFullYear(),
    nextMonth.getMonth() + 1,
    0,
  ).getDate()
  const clampedDay = Math.min(Math.max(1, targetDay), lastDayOfNextMonth)
  const nextDueDate = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`

  return {
    ...rule,
    nextDueDate,
    lastSentAt: nowIso,
    updatedAt: nowIso,
  }
}

export async function markReminderSent(
  customer: Customer,
  channel: 'WHATSAPP' | 'SMS' | 'SHARE',
  details?: { message?: string; upiId?: string },
): Promise<void> {
  const map = await getAllReminderRules()
  const existing = map[customer.id]
  if (existing) {
    const advanced = advanceNextDueDate(existing, getLocalTodayStr())
    if (advanced) {
      map[customer.id] = advanced
    } else {
      delete map[customer.id]
    }
    await setAppMeta(REMINDERS_KEY, map)
  }

  const nowIso = new Date().toISOString()
  if (details?.message?.trim()) {
    const prev = await getSentReminders()
    const record: SentReminderRecord = {
      id: newId(),
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone,
      channel,
      amount: customer.balance,
      message: details.message.trim(),
      upiId: details.upiId,
      sentAt: nowIso,
    }
    await setAppMeta(SENT_REMINDERS_KEY, [record, ...prev].slice(0, 200))
  }

  const db = await getDb()
  await db.runAsync(
    'INSERT INTO audit_logs (id, action, entityType, entityId, summary, before, after, timestamp, synced) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    newId(),
    'REMINDER_SENT',
    'customer',
    customer.id,
    `Sent ${channel} payment reminder to ${customer.name} (₹${customer.balance.toFixed(2)})`,
    null,
    JSON.stringify({ channel, balance: customer.balance }),
    nowIso,
    0,
  )
  notifyDbChange()
}

function diffDays(dateA: string, dateB: string): number {
  const a = new Date(`${dateA}T00:00:00`).getTime()
  const b = new Date(`${dateB}T00:00:00`).getTime()
  return Math.round((a - b) / 86400000)
}

export function getSuggestedReminders(
  customers: Customer[],
  rules: Record<string, CustomerReminderRule>,
  todayStr: string,
  entries: LedgerEntry[] = [],
): SuggestedReminder[] {
  const upcomingCutoff = addDaysStr(2, todayStr)
  const lastPaymentMap = new Map<string, string>()

  for (const entry of entries) {
    if (entry.type === 'CASH_PAYMENT') {
      const prev = lastPaymentMap.get(entry.customerId)
      if (!prev || entry.createdAt > prev) {
        lastPaymentMap.set(entry.customerId, entry.createdAt)
      }
    }
  }

  const results: SuggestedReminder[] = []

  for (const customer of customers) {
    if (customer.balance <= 0) continue
    const rule = rules[customer.id] ?? null

    if (rule) {
      const daysUntilDue = diffDays(rule.nextDueDate, todayStr)
      if (rule.nextDueDate < todayStr) {
        results.push({ customer, rule, status: 'OVERDUE', daysUntilDue })
        continue
      }
      if (rule.nextDueDate === todayStr) {
        results.push({ customer, rule, status: 'DUE_TODAY', daysUntilDue: 0 })
        continue
      }
      if (rule.nextDueDate <= upcomingCutoff) {
        results.push({ customer, rule, status: 'UPCOMING', daysUntilDue })
        continue
      }
      if (
        rule.minBalanceTrigger != null &&
        customer.balance >= rule.minBalanceTrigger
      ) {
        results.push({ customer, rule, status: 'THRESHOLD', daysUntilDue })
        continue
      }
    }

    const highUtilization =
      customer.creditLimit > 0 && customer.balance / customer.creditLimit >= 0.75
    const lastPayIso = lastPaymentMap.get(customer.id) ?? customer.updatedAt
    const daysSinceActivity = Math.floor(
      (Date.now() - new Date(lastPayIso).getTime()) / 86400000,
    )

    if (highUtilization || daysSinceActivity >= 7) {
      results.push({ customer, rule, status: 'SUGGESTED', daysUntilDue: null })
    }
  }

  const priority: Record<SuggestedReminderStatus, number> = {
    OVERDUE: 0,
    DUE_TODAY: 1,
    THRESHOLD: 2,
    UPCOMING: 3,
    SUGGESTED: 4,
  }

  return results.sort((a, b) => priority[a.status] - priority[b.status])
}
