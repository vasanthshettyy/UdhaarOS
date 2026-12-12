import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { getAllLedgerHistory, useDbTick, type LedgerHistoryItem } from '@/db/queries'
import { formatINR, formatTime } from '@/lib/format'
import { useTranslation } from '@/i18n/LanguageContext'
import { runSync } from '@/sync/engine'

type HistoryFilter = 'ALL' | 'CREDIT_SALE' | 'CASH_PAYMENT' | 'OFFLINE' | 'SYNCED'

const FILTERS: Array<{ labelKey: string; value: HistoryFilter }> = [
  { labelKey: 'history.all', value: 'ALL' },
  { labelKey: 'history.udhaar', value: 'CREDIT_SALE' },
  { labelKey: 'history.cash', value: 'CASH_PAYMENT' },
  { labelKey: 'history.offlineData', value: 'OFFLINE' },
  { labelKey: 'history.synced', value: 'SYNCED' },
]

export default function HistoryScreen() {
  const { t, displayName, displayProduct } = useTranslation()
  const tick = useDbTick()
  const [filter, setFilter] = useState<HistoryFilter>('ALL')
  const [entries, setEntries] = useState<LedgerHistoryItem[]>([])
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [syncMsg, setSyncMsg] = useState<string | null>(null)

  useEffect(() => {
    void getAllLedgerHistory().then(setEntries)
  }, [tick])

  const offlineCount = entries.filter((e) => e.syncStatus !== 'synced').length

  const filtered = entries.filter((entry) => {
    if (filter === 'CREDIT_SALE') return entry.type === 'CREDIT_SALE'
    if (filter === 'CASH_PAYMENT') return entry.type === 'CASH_PAYMENT'
    if (filter === 'OFFLINE') return entry.syncStatus !== 'synced'
    if (filter === 'SYNCED') return entry.syncStatus === 'synced'
    return true
  })

  const handleManualSync = async () => {
    setSyncing(true)
    setSyncMsg(null)
    try {
      const summary = await runSync()
      if (summary.status === 'skipped') {
        setSyncMsg('Sign in under Settings or check connection to sync.')
      } else {
        setSyncMsg(
          `Synced ${summary.applied} item(s). ${summary.duplicates} duplicates, ${summary.conflicts} conflicts.`,
        )
      }
    } catch (err) {
      setSyncMsg(err instanceof Error ? err.message : 'Sync failed.')
    } finally {
      setSyncing(false)
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerBar}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>{t('history.title')}</Text>
          <Text style={styles.headerSub}>{t('history.waitingSync', { count: offlineCount })}</Text>
        </View>
        <Pressable
          onPress={() => void handleManualSync()}
          disabled={syncing}
          style={styles.syncBtn}
        >
          <Text style={styles.syncBtnText}>{syncing ? t('history.syncing') : t('history.syncNow')}</Text>
        </Pressable>
      </View>

      {syncMsg && (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>{syncMsg}</Text>
        </View>
      )}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterBar}>
        {FILTERS.map((item) => {
          const active = filter === item.value
          return (
            <Pressable
              key={item.value}
              onPress={() => setFilter(item.value)}
              style={[styles.pill, active && styles.pillActive]}
            >
              <Text style={[styles.pillText, active && styles.pillTextActive]}>
                {t(item.labelKey)}
              </Text>
            </Pressable>
          )
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.list}>
        {filtered.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>{t('history.empty')}</Text>
          </View>
        ) : (
          filtered.map((entry) => {
            const expanded = expandedId === entry.id
            const isOffline = entry.syncStatus !== 'synced'
            return (
              <Pressable
                key={entry.id}
                onPress={() => setExpandedId(expanded ? null : entry.id)}
                style={styles.card}
              >
                <View style={styles.rowBetween}>
                  <Text style={styles.customerName}>{displayName(entry.customerName)}</Text>
                  <Text
                    style={[
                      styles.amount,
                      entry.type === 'CASH_PAYMENT' && styles.amountCash,
                    ]}
                  >
                    {entry.type === 'CREDIT_SALE' ? '+' : '-'}
                    {formatINR(entry.amount)}
                  </Text>
                </View>

                <View style={styles.rowBetween}>
                  <Text style={styles.timestamp}>{formatTime(entry.createdAt)}</Text>
                  <View
                    style={[
                      styles.statusBadge,
                      isOffline ? styles.badgeOffline : styles.badgeSynced,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusText,
                        isOffline ? styles.textOffline : styles.textSynced,
                      ]}
                    >
                      {isOffline ? t('history.offlineBadge') : t('history.syncedBadge')}
                    </Text>
                  </View>
                </View>

                {expanded && (
                  <View style={styles.detailBox}>
                    <Text style={styles.detailHeading}>
                      {entry.type === 'CREDIT_SALE' ? t('history.itemsBought') : t('history.cashPayment')}
                    </Text>
                    {entry.items.length > 0 ? (
                      entry.items.map((item, idx) => (
                        <View key={`${entry.id}-${idx}`} style={styles.itemRow}>
                          <Text style={styles.itemText}>
                            {displayProduct(item.productName)} × {item.qty}
                          </Text>
                          <Text style={styles.itemPrice}>{formatINR(item.lineTotal)}</Text>
                        </View>
                      ))
                    ) : (
                      <Text style={styles.itemText}>
                        {entry.note || t('history.cashRecorded')}
                      </Text>
                    )}
                    {entry.note ? <Text style={styles.noteText}>{t('history.note')}: {entry.note}</Text> : null}
                  </View>
                )}
              </Pressable>
            )
          })
        )}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F7' },
  headerBar: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#DEDEE3',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerTitle: { fontSize: 18, fontWeight: '700', color: '#1D1D1F' },
  headerSub: { fontSize: 12, color: '#62626A' },
  syncBtn: {
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: '#4A5A8A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  syncBtnText: { fontSize: 13, fontWeight: '600', color: '#FFFFFF' },
  banner: {
    marginHorizontal: 16,
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#ECEEF5',
    borderWidth: 1,
    borderColor: '#DEDEE3',
  },
  bannerText: { fontSize: 12, fontWeight: '600', color: '#1D1D1F' },
  filterBar: {
    flexGrow: 0,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#DEDEE3',
  },
  pill: {
    minHeight: 36,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: 999,
    backgroundColor: '#ECEEF5',
    marginRight: 8,
  },
  pillActive: { backgroundColor: '#4A5A8A' },
  pillText: { fontSize: 12, fontWeight: '600', color: '#62626A' },
  pillTextActive: { color: '#FFFFFF' },
  list: { padding: 16, gap: 10 },
  emptyCard: {
    padding: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 12,
  },
  emptyText: { fontSize: 14, color: '#62626A' },
  card: {
    padding: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 14,
    gap: 6,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  customerName: { fontSize: 15, fontWeight: '600', color: '#1D1D1F' },
  amount: { fontSize: 16, fontWeight: '700', color: '#1D1D1F', fontVariant: ['tabular-nums'] },
  amountCash: { color: '#3B7355' },
  timestamp: { fontSize: 12, color: '#62626A', fontVariant: ['tabular-nums'] },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgeOffline: { backgroundColor: '#F6F0E3' },
  badgeSynced: { backgroundColor: '#EAF2ED' },
  statusText: { fontSize: 10, fontWeight: '700' },
  textOffline: { color: '#855D14' },
  textSynced: { color: '#3B7355' },
  detailBox: {
    marginTop: 8,
    padding: 10,
    backgroundColor: '#F5F5F7',
    borderRadius: 10,
    gap: 6,
  },
  detailHeading: { fontSize: 10, fontWeight: '700', color: '#62626A', letterSpacing: 0.8 },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  itemText: { fontSize: 13, color: '#1D1D1F' },
  itemPrice: { fontSize: 13, fontWeight: '600', color: '#1D1D1F', fontVariant: ['tabular-nums'] },
  noteText: { fontSize: 12, color: '#62626A', marginTop: 2 },
})
