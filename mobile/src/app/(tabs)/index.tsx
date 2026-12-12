import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import QuickBillModal from '@/components/QuickBillModal'
import {
  AmountText,
  EmptyState,
  GroupedRow,
  GroupedSection,
  IosButton,
  ScreenHeader,
  StatusPill,
} from '@/components/ios'
import { Palette, Type } from '@/constants/theme'
import { adjustStock } from '@/db/mutations'
import { getCustomers, getDashboardStats, useDbTick, type DashboardStats } from '@/db/queries'
import { seedSampleKiranaStore } from '@/db/seed'
import type { Customer } from '@/types/contract'

const INITIAL_STATS: DashboardStats = {
  totalReceivable: 0,
  todayCredit: 0,
  todayCash: 0,
  monthCredit: 0,
  monthCash: 0,
  lowStockProducts: [],
  pendingSyncCount: 0,
  conflictCount: 0,
}

export default function HomeScreen() {
  const router = useRouter()
  const tick = useDbTick()
  const [stats, setStats] = useState<DashboardStats>(INITIAL_STATS)
  const [topCustomers, setTopCustomers] = useState<Customer[]>([])
  const [quickBillOpen, setQuickBillOpen] = useState(false)

  useEffect(() => {
    void Promise.all([getDashboardStats(), getCustomers('')]).then(([nextStats, customers]) => {
      setStats(nextStats)
      const sorted = [...customers]
        .filter((c) => c.balance > 0)
        .sort((a, b) => b.balance - a.balance)
        .slice(0, 5)
      setTopCustomers(sorted)
    })
  }, [tick])

  const isEmpty =
    stats.totalReceivable === 0 &&
    stats.lowStockProducts.length === 0 &&
    topCustomers.length === 0

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.body}>
        <ScreenHeader
          title="Home"
          trailing={
            <IosButton
              label="New bill"
              onPress={() => setQuickBillOpen(true)}
              compact
            />
          }
        />

        <GroupedSection>
          <View style={styles.heroBlock}>
            <Text style={styles.heroLabel}>Total to collect</Text>
            <AmountText value={stats.totalReceivable} size="hero" />
          </View>

          <GroupedRow showSeparator>
            <Text style={styles.rowLabel}>Today credit given</Text>
            <AmountText value={stats.todayCredit} />
          </GroupedRow>
          <GroupedRow showSeparator>
            <Text style={styles.rowLabel}>Today cash received</Text>
            <AmountText value={stats.todayCash} tone="received" />
          </GroupedRow>
          <GroupedRow showSeparator>
            <Text style={styles.rowLabel}>This month credit</Text>
            <AmountText value={stats.monthCredit} />
          </GroupedRow>
          <GroupedRow showSeparator>
            <Text style={styles.rowLabel}>This month received</Text>
            <AmountText value={stats.monthCash} tone="received" />
          </GroupedRow>
        </GroupedSection>

        {isEmpty && (
          <GroupedSection>
            <EmptyState
              title="No ledger entries yet"
              description="Load a sample store with customers and stock to try billing and offline sync."
              actionLabel="Load sample store"
              onAction={() => void seedSampleKiranaStore()}
            />
          </GroupedSection>
        )}

        <GroupedSection header={`Low stock (${stats.lowStockProducts.length})`}>
          {stats.lowStockProducts.length === 0 ? (
            <GroupedRow>
              <Text style={styles.mutedText}>All items are above their threshold.</Text>
            </GroupedRow>
          ) : (
            stats.lowStockProducts.map((p, index) => (
              <GroupedRow key={p.id} showSeparator={index > 0}>
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle}>{p.name}</Text>
                  <View style={styles.metaRow}>
                    <StatusPill
                      label={`${p.stockQty} ${p.unit} left`}
                      tone={p.stockQty <= 0 ? 'danger' : 'lowStock'}
                    />
                    <Text style={styles.rowSub}>Min {p.lowStockThreshold}</Text>
                  </View>
                </View>
                <Pressable
                  onPress={() => void adjustStock(p.id, 10, 'Quick restock')}
                  style={({ pressed }) => [styles.restockBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.restockText}>Restock +10</Text>
                </Pressable>
              </GroupedRow>
            ))
          )}
        </GroupedSection>

        {topCustomers.length > 0 && (
          <GroupedSection header="Top balances">
            {topCustomers.map((c, index) => (
              <GroupedRow
                key={c.id}
                showSeparator={index > 0}
                onPress={() =>
                  router.push({ pathname: '/customer/[id]', params: { id: c.id } })
                }
              >
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle}>{c.name}</Text>
                  <Text style={styles.rowSub}>
                    {c.syncStatus === 'pending'
                      ? 'Pending sync'
                      : c.syncStatus === 'conflict'
                        ? 'Needs review'
                        : 'Synced'}
                  </Text>
                </View>
                <AmountText value={c.balance} />
              </GroupedRow>
            ))}
          </GroupedSection>
        )}
      </ScrollView>

      <QuickBillModal visible={quickBillOpen} onClose={() => setQuickBillOpen(false)} />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  body: {
    paddingHorizontal: 16,
    paddingBottom: 32,
    gap: 20,
  },
  heroBlock: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 14,
    gap: 2,
  },
  heroLabel: {
    ...Type.footnote,
    color: Palette.textSecondary,
  },
  rowLabel: {
    ...Type.body,
    color: Palette.text,
  },
  rowMain: {
    flex: 1,
    gap: 4,
  },
  rowTitle: {
    ...Type.body,
    color: Palette.text,
  },
  rowSub: {
    ...Type.footnote,
    color: Palette.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mutedText: {
    ...Type.callout,
    color: Palette.textSecondary,
  },
  restockBtn: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: Palette.tintSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  restockText: {
    ...Type.footnote,
    fontWeight: '600',
    color: Palette.tint,
  },
  pressed: {
    opacity: 0.7,
  },
})
