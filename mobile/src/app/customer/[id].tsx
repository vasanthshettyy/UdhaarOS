import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import ReminderModal from '@/components/ReminderModal'
import {
  AmountText,
  EmptyState,
  GroupedRow,
  GroupedSection,
  IosButton,
  StatusPill,
} from '@/components/ios'
import { Palette, Type } from '@/constants/theme'
import { getCustomerDetail, useDbTick } from '@/db/queries'
import { getAppMeta } from '@/db/sqlite'
import { formatTime, maskPhone } from '@/lib/format'
import type { Customer, LedgerEntry } from '@/types/contract'

export default function CustomerDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const tick = useDbTick()
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [entries, setEntries] = useState<LedgerEntry[]>([])
  const [maskPii, setMaskPii] = useState(false)
  const [reminderOpen, setReminderOpen] = useState(false)

  useEffect(() => {
    if (!id) return
    void Promise.all([getCustomerDetail(id), getAppMeta<boolean>('maskPii')]).then(
      ([detail, mask]) => {
        setCustomer(detail.customer)
        setEntries(detail.entries)
        setMaskPii(mask === true)
      },
    )
  }, [id, tick])

  if (!customer) {
    return (
      <View style={styles.container}>
        <View style={styles.navBar}>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Text style={styles.backText}>Back</Text>
          </Pressable>
        </View>
        <EmptyState
          title="Customer not found"
          description="This customer may have been removed or cleared."
          actionLabel="Go back"
          onAction={() => router.back()}
        />
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <View style={styles.navBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>Back</Text>
        </Pressable>
        <Text style={styles.navTitle} numberOfLines={1}>
          {customer.name}
        </Text>
        <View style={styles.navSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <GroupedSection>
          <View style={styles.balanceBlock}>
            <Text style={styles.balanceLabel}>Outstanding balance</Text>
            <AmountText value={customer.balance} size="hero" />
            <Text style={styles.meta}>
              {maskPhone(customer.phone, maskPii)} · Limit {Math.round(customer.creditLimit)}
            </Text>
          </View>
          <View style={styles.actionWrap}>
            <IosButton
              label="Send UPI reminder"
              onPress={() => setReminderOpen(true)}
            />
          </View>
        </GroupedSection>

        <GroupedSection header={`Ledger (${entries.length})`}>
          {entries.length === 0 ? (
            <GroupedRow>
              <Text style={styles.meta}>No transactions recorded yet.</Text>
            </GroupedRow>
          ) : (
            entries.map((entry, index) => {
              const isPayment = entry.type === 'CASH_PAYMENT'
              return (
                <GroupedRow key={entry.id} showSeparator={index > 0}>
                  <View style={styles.entryMain}>
                    <View style={styles.entryTop}>
                      <StatusPill
                        label={isPayment ? 'Payment' : 'Credit sale'}
                        tone={isPayment ? 'received' : 'pending'}
                      />
                      <Text style={styles.syncText}>{entry.syncStatus}</Text>
                    </View>
                    <Text style={styles.meta}>{formatTime(entry.createdAt)}</Text>
                    {entry.note ? <Text style={styles.note}>{entry.note}</Text> : null}
                  </View>
                  <AmountText
                    value={entry.amount}
                    prefix={isPayment ? '-' : '+'}
                    tone={isPayment ? 'received' : 'default'}
                  />
                </GroupedRow>
              )
            })
          )}
        </GroupedSection>
      </ScrollView>

      <ReminderModal
        visible={reminderOpen}
        onClose={() => setReminderOpen(false)}
        customer={customer}
        recentSales={entries}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  navBar: {
    minHeight: 48,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Palette.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.separator,
  },
  backBtn: {
    minHeight: 44,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  backText: {
    ...Type.body,
    color: Palette.tint,
  },
  navTitle: {
    ...Type.headline,
    color: Palette.text,
    flex: 1,
    textAlign: 'center',
  },
  navSpacer: {
    width: 52,
  },
  body: {
    padding: 16,
    gap: 20,
    paddingBottom: 32,
  },
  balanceBlock: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 12,
    gap: 4,
  },
  balanceLabel: {
    ...Type.footnote,
    color: Palette.textSecondary,
  },
  meta: {
    ...Type.footnote,
    color: Palette.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  actionWrap: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  entryMain: {
    flex: 1,
    gap: 4,
  },
  entryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  syncText: {
    ...Type.caption,
    color: Palette.textSecondary,
  },
  note: {
    ...Type.footnote,
    color: Palette.text,
  },
})
