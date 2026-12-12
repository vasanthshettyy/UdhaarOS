import type { Customer, LedgerEntry } from '../../types/contract'

export type TrustTier = 'Reliable' | 'Moderate' | 'High Risk'

export interface LimitSuggestion {
  action: 'FREEZE' | 'INCREASE'
  label: string
  recommendedLimit: number
  note: string
}

export interface TrustEvaluation {
  score: number
  tier: TrustTier
  utilization: number
  reason: string
  suggestion: LimitSuggestion | null
}

function daysBetween(isoStart: string, isoEnd: string): number {
  const start = new Date(isoStart).getTime()
  const end = new Date(isoEnd).getTime()
  if (Number.isNaN(start) || Number.isNaN(end)) return 0
  return Math.max(0, Math.round((end - start) / 86400000))
}

export function evaluateCustomerTrust(
  customer: Customer,
  entries: LedgerEntry[],
): TrustEvaluation {
  const utilization =
    customer.creditLimit > 0
      ? Math.min(1.5, Math.max(0, customer.balance) / customer.creditLimit)
      : customer.balance > 0
        ? 1
        : 0

  if (entries.length === 0) {
    if (customer.balance <= 0) {
      return {
        score: 0,
        tier: 'Moderate',
        utilization,
        reason: 'No credit or purchase history yet',
        suggestion: null,
      }
    }
    const utilScore = utilization >= 0.9 ? 35 : utilization >= 0.7 ? 55 : 70
    const utilTier: TrustTier = utilScore >= 75 ? 'Reliable' : utilScore >= 45 ? 'Moderate' : 'High Risk'
    return {
      score: utilScore,
      tier: utilTier,
      utilization,
      reason: `Existing balance · ${Math.round(utilization * 100)}% limit used`,
      suggestion: null,
    }
  }

  const sorted = [...entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const creditSales = sorted.filter((e) => e.type === 'CREDIT_SALE')
  const payments = sorted.filter((e) => e.type === 'CASH_PAYMENT')
  const nowIso = new Date().toISOString()

  let avgSettleDays = 0
  if (payments.length > 0 && creditSales.length > 0) {
    let totalDays = 0
    let paired = 0
    for (const sale of creditSales) {
      const nextPay = payments.find((p) => p.createdAt >= sale.createdAt)
      if (nextPay) {
        totalDays += daysBetween(sale.createdAt, nextPay.createdAt)
        paired += 1
      }
    }
    avgSettleDays =
      paired > 0
        ? Math.round(totalDays / paired)
        : daysBetween(payments[payments.length - 1].createdAt, nowIso)
  } else if (creditSales.length > 0) {
    avgSettleDays = daysBetween(creditSales[0].createdAt, nowIso)
  }

  const utilPoints = Math.round(Math.max(0, 1 - utilization) * 40)
  const repaymentPoints =
    creditSales.length === 0
      ? 35
      : Math.round(Math.min(1, payments.length / creditSales.length) * 35)
  const speedPoints =
    customer.balance <= 0 || avgSettleDays <= 7
      ? 25
      : avgSettleDays <= 15
        ? 18
        : avgSettleDays <= 30
          ? 10
          : 0

  const score = Math.max(0, Math.min(100, utilPoints + repaymentPoints + speedPoints))
  const tier: TrustTier = score >= 75 ? 'Reliable' : score >= 45 ? 'Moderate' : 'High Risk'

  const pctUsed = Math.round(utilization * 100)
  const reason =
    payments.length > 0
      ? `${payments.length} payment${payments.length === 1 ? '' : 's'} · avg ${avgSettleDays}d to settle · ${pctUsed}% limit used`
      : `${pctUsed}% of ₹${Math.round(customer.creditLimit).toLocaleString('en-IN')} limit used · ${avgSettleDays}d since credit`

  let suggestion: LimitSuggestion | null = null
  if (customer.balance > 0 && utilization >= 0.8) {
    const freezeAt = Math.ceil(customer.balance)
    suggestion = {
      action: 'FREEZE',
      label: `Freeze Credit at ₹${freezeAt.toLocaleString('en-IN')}`,
      recommendedLimit: freezeAt,
      note: '80%+ limit used — pause new credit until settled',
    }
  } else if (score >= 78 && payments.length >= 2 && customer.creditLimit > 0) {
    const nextLimit = Math.ceil((customer.creditLimit + 500) / 500) * 500
    suggestion = {
      action: 'INCREASE',
      label: `Increase Limit to ₹${nextLimit.toLocaleString('en-IN')}`,
      recommendedLimit: nextLimit,
      note: 'Consistent on-time repayments',
    }
  }

  return {
    score,
    tier,
    utilization,
    reason,
    suggestion,
  }
}
