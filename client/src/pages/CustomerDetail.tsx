import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useParams } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import {
  ArrowDownLeft,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Copy,
  ReceiptText,
  Send,
} from 'lucide-react'
import { NewBillSheet } from '@/components/NewBillSheet'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Sheet } from '@/components/ui/sheet'
import { db } from '@/db/dexie'
import {
  buildReminderDraft,
  buildUpiDeepLink,
  buildWhatsAppShareUrl,
} from '@/features/reminders/upiBuilder'
import { usePrivacySettings } from '@/features/privacy/pinCrypto'
import { maskPhone } from '@/lib/format'
import type { LedgerEntry } from '@/types/contract'
import { getLocalSession } from '@/lib/localSession'

export default function CustomerDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const session = getLocalSession()

  const customer = useLiveQuery(() => (id ? db.customers.get(id) : undefined), [id])
  const entries = useLiveQuery(
    async (): Promise<LedgerEntry[]> =>
      id ? db.ledgerEntries.where('customerId').equals(id).toArray() : [],
    [id],
    [] as LedgerEntry[],
  )

  const [billOpen, setBillOpen] = useState(false)
  const [billMode, setBillMode] = useState<'CREDIT_SALE' | 'CASH_PAYMENT'>('CREDIT_SALE')
  const [reminderOpen, setReminderOpen] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [draftOverride, setDraftOverride] = useState<string | null>(null)
  const { maskPii } = usePrivacySettings()

  useEffect(() => {
    if (!reminderOpen) setDraftOverride(null)
  }, [reminderOpen])

  if (!customer) {
    return (
      <section className="p-6 max-w-3xl mx-auto space-y-4">
        <Button variant="secondary" size="sm" onClick={() => navigate('/customers')}>
          <ArrowLeft className="h-4 w-4" />
          <span>Back to customers</span>
        </Button>
        <Card className="p-8 text-center rounded-2xl text-muted-foreground">
          Customer not found.
        </Card>
      </section>
    )
  }

  const upiLink = buildUpiDeepLink({
    upiId: session?.upiId || 'shop@upi',
    shopName: session?.shopName || 'Udhaar OS',
    amount: Math.max(0, customer.balance),
    customerName: customer.name,
  })

  const reminderMessage =
    draftOverride ??
    buildReminderDraft({
      shopName: session?.shopName || 'Udhaar OS',
      customer,
      recentSales: entries,
      upiLink,
    })

  const handleCopy = async () => {
    await navigator.clipboard.writeText(reminderMessage)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const sortedEntries = [...entries].sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  return (
    <section className="flex flex-col">
      <div className="bg-primary text-primary-foreground px-4 lg:px-8 pt-2 pb-10 space-y-4">
        <div className="max-w-5xl mx-auto space-y-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => navigate('/customers')}
              className="inline-flex items-center gap-1.5 text-[14px] font-medium text-white/90 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Customers</span>
            </button>
            <Badge variant={customer.syncStatus === 'conflict' ? 'danger' : 'received'}>
              {customer.syncStatus}
            </Badge>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-0.5">
              <h1 className="text-[26px] lg:text-[30px] font-bold tracking-tight">
                {customer.name}
              </h1>
              <p className="text-[13px] text-white/80 tabular-nums">
                {maskPhone(customer.phone, maskPii)} · Limit ₹{customer.creditLimit}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[12px] text-white/75">Balance due</p>
              <p className="text-[28px] lg:text-[32px] font-bold tabular-nums">
                ₹{customer.balance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 max-w-md">
            <Button
              size="sm"
              className="bg-white text-primary hover:bg-white/90"
              onClick={() => {
                setBillMode('CREDIT_SALE')
                setBillOpen(true)
              }}
            >
              <ReceiptText className="h-4 w-4" />
              <span>Bill</span>
            </Button>
            <Button
              size="sm"
              className="bg-white/15 text-white hover:bg-white/25"
              onClick={() => {
                setBillMode('CASH_PAYMENT')
                setBillOpen(true)
              }}
            >
              <ArrowDownLeft className="h-4 w-4" />
              <span>Payment</span>
            </Button>
            <Button
              size="sm"
              className="bg-white/15 text-white hover:bg-white/25"
              onClick={() => setReminderOpen(true)}
            >
              <Send className="h-4 w-4" />
              <span>Remind</span>
            </Button>
          </div>
        </div>
      </div>

      <div className="-mt-6 rounded-t-[32px] bg-card flex-1 px-4 lg:px-8 pt-6 pb-8">
        <div className="max-w-5xl mx-auto space-y-3">
          <h2 className="text-[17px] font-semibold text-foreground">
            Ledger ({sortedEntries.length})
          </h2>

          {sortedEntries.length === 0 ? (
            <Card className="p-8 text-center rounded-2xl border-border/60 text-[15px] text-muted-foreground">
              No transactions recorded for {customer.name} yet.
            </Card>
          ) : (
            <div className="divide-y divide-border/60">
              {sortedEntries.map((entry) => {
                const isPayment = entry.type === 'CASH_PAYMENT'
                const expanded = expandedId === entry.id
                const hasItems = entry.items.length > 0

                return (
                  <div key={entry.id} className="py-3">
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : entry.id)}
                      className="w-full grid grid-cols-[42px_1fr_auto] items-center gap-3 text-left cursor-pointer"
                    >
                      <div
                        className={`h-10 w-10 rounded-full flex items-center justify-center ${
                          isPayment
                            ? 'bg-success-soft text-success'
                            : 'bg-secondary text-primary'
                        }`}
                      >
                        {isPayment ? (
                          <ArrowDownLeft className="h-5 w-5" />
                        ) : (
                          <ReceiptText className="h-5 w-5" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <p className="text-[15px] font-semibold text-foreground flex items-center gap-1.5">
                          <span>{isPayment ? 'Cash payment' : 'Credit sale'}</span>
                          {hasItems &&
                            (expanded ? (
                              <ChevronUp className="h-4 w-4 text-muted-foreground" />
                            ) : (
                              <ChevronDown className="h-4 w-4 text-muted-foreground" />
                            ))}
                        </p>
                        <p className="text-[12px] text-muted-foreground tabular-nums">
                          {new Date(entry.createdAt).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}{' '}
                          · {entry.syncStatus}
                        </p>
                      </div>

                      <span
                        className={`text-[15px] font-bold tabular-nums ${
                          isPayment ? 'text-success' : 'text-foreground'
                        }`}
                      >
                        {isPayment ? '-' : '+'}₹{entry.amount.toFixed(2)}
                      </span>
                    </button>

                    {expanded && (
                      <div className="mt-2.5 ml-[54px] rounded-2xl bg-secondary p-3 space-y-1.5 text-[13px]">
                        {entry.items.map((item) => (
                          <div
                            key={`${entry.id}-${item.productId}`}
                            className="flex items-center justify-between"
                          >
                            <span className="text-foreground">
                              {item.productName} × {item.qty}
                            </span>
                            <span className="tabular-nums font-medium text-foreground">
                              ₹{item.lineTotal.toFixed(2)}
                            </span>
                          </div>
                        ))}
                        {entry.note && (
                          <p className="text-muted-foreground pt-1">Note: {entry.note}</p>
                        )}
                        {!hasItems && !entry.note && (
                          <p className="text-muted-foreground">No additional details.</p>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      <NewBillSheet
        open={billOpen}
        onClose={() => setBillOpen(false)}
        initialCustomerId={customer.id}
        initialMode={billMode}
      />

      <Sheet
        open={reminderOpen}
        title="Send payment reminder"
        onClose={() => setReminderOpen(false)}
      >
        <div className="space-y-4">
          <div className="rounded-2xl bg-secondary p-4 flex flex-col items-center gap-2">
            <QRCodeSVG value={upiLink} size={156} />
            <p className="text-[12px] text-muted-foreground">
              Simulated UPI QR · ₹{customer.balance.toFixed(2)}
            </p>
          </div>

          <textarea
            value={reminderMessage}
            onChange={(e) => setDraftOverride(e.target.value)}
            rows={5}
            aria-label="Reminder message"
            className="w-full font-sans text-[13px] bg-secondary rounded-2xl p-3.5 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />

          <div className="grid grid-cols-3 gap-2">
            <Button variant="secondary" size="sm" onClick={() => void handleCopy()}>
              <Copy className="h-3.5 w-3.5" />
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                window.location.href = upiLink
              }}
            >
              <span>UPI link</span>
            </Button>
            <Button
              size="sm"
              onClick={() =>
                window.open(
                  buildWhatsAppShareUrl(customer.phone, reminderMessage),
                  '_blank',
                  'noopener,noreferrer',
                )
              }
            >
              <Send className="h-3.5 w-3.5" />
              <span>WhatsApp</span>
            </Button>
          </div>
        </div>
      </Sheet>
    </section>
  )
}
