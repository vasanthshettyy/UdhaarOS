import type { Customer, LedgerEntry } from '../../types/contract'
import { getLocalTodayStr, type CustomerReminderRule } from '../reminders/reminderRules'
import { evaluateCustomerTrust, type TrustEvaluation } from './trustAdvisor'

export interface EnrichedCustomer {
  customer: Customer
  entryCount: number
  trust: TrustEvaluation
  utilizationPct: number
  reminderRule: CustomerReminderRule | null
  isOverdue: boolean
  isDueToday: boolean
  flagReason: string | null
}

export interface CustomerSegments {
  allCustomers: EnrichedCustomer[]
  reminderCustomers: EnrichedCustomer[]
  highRiskCustomers: EnrichedCustomer[]
}

export function buildCustomerSegments(
  customers: Customer[],
  entries: LedgerEntry[],
  reminderRules: Record<string, CustomerReminderRule> | CustomerReminderRule[],
): CustomerSegments {
  const today = getLocalTodayStr()
  const entriesByCustomer = new Map<string, LedgerEntry[]>()
  for (const entry of entries) {
    const arr = entriesByCustomer.get(entry.customerId) ?? []
    arr.push(entry)
    entriesByCustomer.set(entry.customerId, arr)
  }

  const rulesByCustomer: Record<string, CustomerReminderRule> = Array.isArray(reminderRules)
    ? Object.fromEntries(reminderRules.map((r) => [r.customerId, r]))
    : reminderRules

  const allCustomers: EnrichedCustomer[] = customers.map((customer) => {
    const custEntries = entriesByCustomer.get(customer.id) ?? []
    const trust = evaluateCustomerTrust(customer, custEntries)
    const utilizationPct = Math.round(trust.utilization * 100)
    const reminderRule = rulesByCustomer[customer.id] ?? null
    const isOverdue = Boolean(reminderRule && customer.balance > 0 && reminderRule.nextDueDate < today)
    const isDueToday = Boolean(reminderRule && customer.balance > 0 && reminderRule.nextDueDate === today)

    const reasons: string[] = []
    if (utilizationPct >= 80 && customer.creditLimit > 0) {
      reasons.push(`${utilizationPct}% limit used`)
    }
    if (trust.tier === 'High Risk' && custEntries.length > 0) {
      reasons.push('High Risk')
    }
    if (isOverdue) {
      reasons.push('Overdue balance')
    }
    const flagReason = reasons.length > 0 ? reasons.join(' · ') : null

    return {
      customer,
      entryCount: custEntries.length,
      trust,
      utilizationPct,
      reminderRule,
      isOverdue,
      isDueToday,
      flagReason,
    }
  })

  const reminderCustomers = allCustomers
    .filter((item) => item.reminderRule !== null || item.customer.balance > 0)
    .sort((a, b) => {
      const rank = (x: EnrichedCustomer) =>
        x.isOverdue ? 0 : x.isDueToday ? 1 : x.reminderRule ? 2 : 3
      const diff = rank(a) - rank(b)
      return diff !== 0 ? diff : b.customer.balance - a.customer.balance
    })

  const highRiskCustomers = allCustomers
    .filter(
      (item) =>
        (item.trust.tier === 'High Risk' && item.entryCount > 0) ||
        (item.utilizationPct >= 80 && item.customer.balance > 0) ||
        item.isOverdue,
    )
    .map((item) => ({
      ...item,
      flagReason: item.flagReason ?? 'Overdue balance',
    }))
    .sort((a, b) => {
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1
      if (a.utilizationPct !== b.utilizationPct) return b.utilizationPct - a.utilizationPct
      return b.customer.balance - a.customer.balance
    })

  return {
    allCustomers,
    reminderCustomers,
    highRiskCustomers,
  }
}

