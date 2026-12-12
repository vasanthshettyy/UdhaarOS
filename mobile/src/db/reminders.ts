import { getAppMeta, setAppMeta } from './sqlite'
import type { Customer } from '../types/contract'

export interface CustomerReminderRule {
  customerId: string
  dueDate: string | null
  minBalanceTrigger: number | null
  note: string
  updatedAt: string
}

const REMINDERS_KEY = 'customer_reminders'

export function getLocalTodayDate(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function addDaysDate(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

async function readRemindersMap(): Promise<Record<string, CustomerReminderRule>> {
  const map = await getAppMeta<Record<string, CustomerReminderRule>>(REMINDERS_KEY)
  return map && typeof map === 'object' ? map : {}
}

export async function getCustomerReminder(
  customerId: string,
): Promise<CustomerReminderRule | null> {
  const map = await readRemindersMap()
  return map[customerId] ?? null
}

export async function saveCustomerReminder(rule: CustomerReminderRule): Promise<void> {
  const map = await readRemindersMap()
  map[rule.customerId] = rule
  await setAppMeta(REMINDERS_KEY, map)
}

export async function clearCustomerReminder(customerId: string): Promise<void> {
  const map = await readRemindersMap()
  delete map[customerId]
  await setAppMeta(REMINDERS_KEY, map)
}

export function getReminderStatus(
  customer: Customer,
  rule: CustomerReminderRule | null,
): { label: string; isDue: boolean } | null {
  if (!rule || customer.balance <= 0) return null
  const today = getLocalTodayDate()
  if (rule.dueDate) {
    if (rule.dueDate < today) return { label: 'OVERDUE', isDue: true }
    if (rule.dueDate === today) return { label: 'DUE TODAY', isDue: true }
  }
  if (rule.minBalanceTrigger !== null && customer.balance >= rule.minBalanceTrigger) {
    return { label: 'THRESHOLD REACHED', isDue: true }
  }
  if (rule.dueDate) {
    return { label: `SCHEDULED FOR ${rule.dueDate}`, isDue: false }
  }
  return null
}

export async function getDueReminders(
  customers: Customer[],
): Promise<Array<{ customer: Customer; rule: CustomerReminderRule; reason: string }>> {
  const map = await readRemindersMap()
  const due: Array<{ customer: Customer; rule: CustomerReminderRule; reason: string }> = []

  for (const customer of customers) {
    if (customer.balance <= 0) continue
    const rule = map[customer.id]
    if (!rule) continue
    const status = getReminderStatus(customer, rule)
    if (status?.isDue) {
      due.push({ customer, rule, reason: status.label })
    }
  }

  return due
}
