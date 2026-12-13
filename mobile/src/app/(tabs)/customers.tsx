import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useRouter } from 'expo-router'
import QuickBillModal from '@/components/QuickBillModal'
import ReminderDraftModal from '@/components/ReminderDraftModal'
import { EmptyState, IosButton, Sheet, StatusPill } from '@/components/ios'
import { upsertCustomer } from '@/db/mutations'
import { getAllLedgerHistory, getCustomerDetail, getCustomers, useDbTick } from '@/db/queries'
import { buildCustomerSegments, type EnrichedCustomer } from '@/features/credit/customerSegments'
import { getMerchantUpiConfig } from '@/features/payments/upiConfig'
import {
  getAllReminderRules,
  getSentReminders,
  type CustomerReminderRule,
  type SentReminderRecord,
} from '@/features/reminders/reminderRules'
import { localizePersonName } from '@/i18n/hindiLocalizer'
import { localizePersonNameKn } from '@/i18n/kannadaLocalizer'
import { useTranslation } from '@/i18n/LanguageContext'
import { formatINR, formatTime } from '@/lib/format'
import type { Customer, LedgerEntry } from '@/types/contract'

type CustomerTab = 'all' | 'reminders' | 'risk' | 'drafts'
type AllFilter = 'ALL' | 'HAS_DUE' | 'RELIABLE' | 'MODERATE' | 'HIGH_RISK' | 'SETTLED'

export default function CustomersScreen() {
  const { t, displayName } = useTranslation()
  const router = useRouter()
  const tick = useDbTick()

  const [tab, setTab] = useState<CustomerTab>('all')
  const [filter, setFilter] = useState<AllFilter>('ALL')
  const [search, setSearch] = useState('')
  const [activeUpiId, setActiveUpiId] = useState('')
  const [customers, setCustomers] = useState<Customer[]>([])
  const [ledger, setLedger] = useState<LedgerEntry[]>([])
  const [rulesMap, setRulesMap] = useState<Record<string, CustomerReminderRule>>({})
  const [sentDrafts, setSentDrafts] = useState<SentReminderRecord[]>([])
  const [loading, setLoading] = useState(true)

  const [draftOpen, setDraftOpen] = useState(false)
  const [draftCustomer, setDraftCustomer] = useState<Customer | null>(null)
  const [draftSales, setDraftSales] = useState<LedgerEntry[]>([])
  const [draftRule, setDraftRule] = useState<CustomerReminderRule | null>(null)

  const [cashOpen, setCashOpen] = useState(false)
  const [cashCustomerId, setCashCustomerId] = useState('')

  const [addOpen, setAddOpen] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [creditLimit, setCreditLimit] = useState('5000')
  const [error, setError] = useState('')

  useEffect(() => {
    void Promise.all([
      getCustomers(''),
      getAllReminderRules(),
      getAllLedgerHistory(),
      getMerchantUpiConfig(),
      getSentReminders(),
    ]).then(([list, rules, entries, upiCfg, drafts]) => {
      setCustomers(list)
      setRulesMap(rules)
      setLedger(entries)
      setActiveUpiId(upiCfg.upiId)
      setSentDrafts(drafts)
      setLoading(false)
    })
  }, [tick])

  const segments = useMemo(
    () => buildCustomerSegments(customers, ledger, rulesMap),
    [customers, ledger, rulesMap],
  )

  const totalReceivable = useMemo(
    () => customers.reduce((sum, c) => sum + Math.max(0, c.balance), 0),
    [customers],
  )

  const urgentReminderCount = useMemo(
    () => segments.reminderCustomers.filter((item) => item.isOverdue || item.isDueToday).length,
    [segments.reminderCustomers],
  )

  const filteredAll = useMemo(() => {
    const q = search.trim().toLowerCase()
    return segments.allCustomers.filter((item) => {
      const c = item.customer
      if (q) {
        const matches =
          c.name.toLowerCase().includes(q) ||
          localizePersonNameKn(c.name).toLowerCase().includes(q) ||
          localizePersonName(c.name, 'hi').toLowerCase().includes(q) ||
          c.phone.includes(q)
        if (!matches) return false
      }
      if (filter === 'HAS_DUE') return c.balance > 0
      if (filter === 'SETTLED') return c.balance <= 0
      if (filter === 'RELIABLE') {
        return (item.entryCount > 0 || c.balance > 0) && item.trust.tier === 'Reliable'
      }
      if (filter === 'MODERATE') {
        return (item.entryCount > 0 || c.balance > 0) && item.trust.tier === 'Moderate'
      }
      if (filter === 'HIGH_RISK') {
        return (item.entryCount > 0 || c.balance > 0) && item.trust.tier === 'High Risk'
      }
      return true
    })
  }, [segments.allCustomers, search, filter])

  const openDraft = async (customer: Customer) => {
    const detail = await getCustomerDetail(customer.id)
    setDraftCustomer(customer)
    setDraftSales(detail.entries)
    setDraftRule(rulesMap[customer.id] ?? null)
    setDraftOpen(true)
  }

  const openCash = (customerId: string) => {
    setCashCustomerId(customerId)
    setCashOpen(true)
  }

  const handleFreezeLimit = async (customer: Customer) => {
    await upsertCustomer({
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      creditLimit: Math.max(0, customer.balance),
    })
  }

  const handleSaveCustomer = async () => {
    if (!name.trim()) {
      setError('Enter a customer name.')
      return
    }
    if (!/^[6-9]\d{9}$/.test(phone.trim())) {
      setError('Enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.')
      return
    }
    setError('')
    await upsertCustomer({
      name: name.trim(),
      phone: phone.trim(),
      creditLimit: Math.max(0, Number(creditLimit) || 0),
    })
    setName('')
    setPhone('')
    setCreditLimit('5000')
    setAddOpen(false)
  }

  const renderTrustPill = (item: EnrichedCustomer) => {
    if (item.entryCount === 0 && item.customer.balance <= 0) {
      return <StatusPill label={t('customers.newBadge')} tone="online" />
    }
    if (item.trust.tier === 'Reliable') {
      return <StatusPill label={t('trust.reliable')} tone="received" />
    }
    if (item.trust.tier === 'High Risk') {
      return <StatusPill label={t('trust.highRisk')} tone="danger" />
    }
    return <StatusPill label={t('trust.moderate')} tone="lowStock" />
  }

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{t('customers.title')}</Text>
            <Text style={styles.subtitle}>
              {customers.length} • {t('customers.receivable')}: {formatINR(totalReceivable)}
            </Text>
          </View>
          <Pressable onPress={() => setAddOpen(true)} style={styles.addBtn}>
            <Text style={styles.addBtnText}>+ {t('customers.addCustomer')}</Text>
          </Pressable>
        </View>

        <View style={styles.tabBar}>
          <Pressable
            onPress={() => setTab('all')}
            style={[styles.tabBtn, tab === 'all' && styles.tabBtnActive]}
          >
            <Text style={[styles.tabText, tab === 'all' && styles.tabTextActive]}>
              {t('customers.allKhata')} ({segments.allCustomers.length})
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setTab('reminders')}
            style={[styles.tabBtn, tab === 'reminders' && styles.tabBtnActive]}
          >
            <Text style={[styles.tabText, tab === 'reminders' && styles.tabTextActive]}>
              {t('customers.tabReminders', { count: segments.reminderCustomers.length })}
            </Text>
            {urgentReminderCount > 0 && (
              <View style={styles.warnBadge}>
                <Text style={styles.badgeText}>{urgentReminderCount}</Text>
              </View>
            )}
          </Pressable>

          <Pressable
            onPress={() => setTab('risk')}
            style={[styles.tabBtn, tab === 'risk' && styles.tabBtnActive]}
          >
            <Text style={[styles.tabText, tab === 'risk' && styles.tabTextActive]}>
              {t('customers.highRiskTab')} ({segments.highRiskCustomers.length})
            </Text>
            {segments.highRiskCustomers.length > 0 && (
              <View style={styles.dangerBadge}>
                <Text style={styles.badgeText}>{segments.highRiskCustomers.length}</Text>
              </View>
            )}
          </Pressable>

          <Pressable
            onPress={() => setTab('drafts')}
            style={[styles.tabBtn, tab === 'drafts' && styles.tabBtnActive]}
          >
            <Text style={[styles.tabText, tab === 'drafts' && styles.tabTextActive]}>
              {t('customers.draftsTab')} ({sentDrafts.length})
            </Text>
          </Pressable>
        </View>

        {tab === 'all' && (
          <>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={t('customers.searchPlaceholder')}
              placeholderTextColor="#78756E"
              style={styles.searchInput}
            />

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {(
                [
                  ['ALL', t('customers.filterAll')],
                  ['HAS_DUE', t('customers.filterHasDue')],
                  ['RELIABLE', t('trust.reliable')],
                  ['MODERATE', t('trust.moderate')],
                  ['HIGH_RISK', t('trust.highRisk')],
                  ['SETTLED', t('customers.filterSettled')],
                ] as const
              ).map(([key, label]) => {
                const active = filter === key
                return (
                  <Pressable
                    key={key}
                    onPress={() => setFilter(key)}
                    style={[styles.filterChip, active && styles.filterChipActive]}
                  >
                    <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                      {label}
                    </Text>
                  </Pressable>
                )
              })}
            </ScrollView>

            {loading ? (
              <View style={styles.loadingCard}>
                <ActivityIndicator size="small" color="#4A5A8A" />
              </View>
            ) : filteredAll.length === 0 ? (
              <View style={styles.card}>
                <EmptyState
                  title={t('customers.emptyTitle')}
                  description={t('customers.emptyDesc')}
                />
              </View>
            ) : (
              filteredAll.map((item) => {
                const c = item.customer
                return (
                  <View key={c.id} style={styles.card}>
                    <View style={styles.cardTop}>
                      <View style={styles.nameBlock}>
                        <Text style={styles.customerName} numberOfLines={1}>
                          {displayName(c.name)}
                        </Text>
                        {renderTrustPill(item)}
                      </View>
                      <Text style={[styles.dueAmt, c.balance <= 0 && styles.settledAmt]}>
                        {c.balance > 0 ? formatINR(c.balance) : t('customers.settled')}
                      </Text>
                    </View>

                    <View style={styles.actionRow}>
                      <Pressable
                        onPress={() => void openDraft(c)}
                        style={styles.actionBtn}
                      >
                        <Text style={styles.actionBtnText}>{t('customers.remind')}</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => openCash(c.id)}
                        style={styles.actionBtn}
                      >
                        <Text style={styles.actionBtnText}>{t('customers.addCash')}</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => router.push(`/customer/${c.id}` as never)}
                        style={styles.primaryActionBtn}
                      >
                        <Text style={styles.primaryActionText}>{t('customers.openKhata')}</Text>
                      </Pressable>
                    </View>
                  </View>
                )
              })
            )}
          </>
        )}

        {tab === 'reminders' && (
          <>
            <View style={styles.upiStrip}>
              <Text style={styles.upiStripText} numberOfLines={1}>
                {t('customers.payingTo', { upi: activeUpiId || 'ganeshkirana@upi' })}
              </Text>
              <Pressable onPress={() => router.push('/(tabs)/settings' as never)}>
                <Text style={styles.upiLinkText}>{t('settings.title')}</Text>
              </Pressable>
            </View>

            {segments.reminderCustomers.length === 0 ? (
              <View style={styles.card}>
                <EmptyState
                  title={t('customers.noRemindersTitle')}
                  description={t('customers.noRemindersDesc')}
                />
              </View>
            ) : (
              segments.reminderCustomers.map((item) => {
                const c = item.customer
                const rule = item.reminderRule
                const statusLabel = item.isOverdue
                  ? t('reminder.overdue')
                  : item.isDueToday
                    ? t('reminder.dueToday')
                    : rule
                      ? `${rule.nextDueDate} • ${
                          rule.frequency === 'ONCE'
                            ? t('customers.once')
                            : rule.frequency === 'WEEKLY'
                              ? t('customers.weekly')
                              : t('customers.monthly')
                        }`
                      : t('customers.unscheduled')
                return (
                  <View key={c.id} style={styles.card}>
                    <View style={styles.cardTop}>
                      <View style={styles.nameBlock}>
                        <Text style={styles.customerName} numberOfLines={1}>
                          {displayName(c.name)}
                        </Text>
                        <StatusPill
                          label={statusLabel}
                          tone={item.isOverdue || item.isDueToday ? 'danger' : rule ? 'online' : 'lowStock'}
                        />
                      </View>
                      <Text style={styles.dueAmt}>{formatINR(c.balance)}</Text>
                    </View>

                    <View style={styles.actionRow}>
                      <Pressable
                        onPress={() => void openDraft(c)}
                        style={styles.terracottaBtn}
                      >
                        <Text style={styles.terracottaBtnText}>{t('customers.sendReminder')}</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => router.push(`/customer/${c.id}` as never)}
                        style={styles.actionBtn}
                      >
                        <Text style={styles.actionBtnText}>{t('customers.setSchedule')}</Text>
                      </Pressable>
                    </View>
                  </View>
                )
              })
            )}
          </>
        )}

        {tab === 'risk' && (
          <>
            {segments.highRiskCustomers.length === 0 ? (
              <View style={styles.card}>
                <EmptyState
                  title={t('customers.noHighRisk')}
                  description={t('customers.noRemindersDesc')}
                />
              </View>
            ) : (
              segments.highRiskCustomers.map((item) => {
                const c = item.customer
                const barPct = Math.min(100, Math.max(0, item.utilizationPct))
                return (
                  <View key={c.id} style={styles.card}>
                    <View style={styles.cardTop}>
                      <View style={styles.nameBlock}>
                        <Text style={styles.customerName} numberOfLines={1}>
                          {displayName(c.name)}
                        </Text>
                        {item.flagReason && <StatusPill label={item.flagReason} tone="danger" />}
                      </View>
                      <Text style={[styles.dueAmt, styles.dangerAmt]}>{formatINR(c.balance)}</Text>
                    </View>

                    <View style={styles.limitBlock}>
                      <View style={styles.limitRow}>
                        <Text style={styles.limitMeta}>
                          {t('customers.limitLabel', { amount: formatINR(c.creditLimit) })}
                        </Text>
                        <Text style={styles.limitMeta}>{item.utilizationPct}%</Text>
                      </View>
                      <View style={styles.barTrack}>
                        <View style={[styles.barFill, { width: `${barPct}%` }]} />
                      </View>
                    </View>

                    <View style={styles.actionRow}>
                      <Pressable
                        onPress={() => void handleFreezeLimit(c)}
                        style={styles.actionBtn}
                      >
                        <Text style={styles.actionBtnText}>{t('customers.freezeLimit')}</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => void openDraft(c)}
                        style={styles.terracottaBtn}
                      >
                        <Text style={styles.terracottaBtnText}>{t('customers.urgentRemind')}</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => openCash(c.id)}
                        style={styles.actionBtn}
                      >
                        <Text style={styles.actionBtnText}>{t('customers.addCash')}</Text>
                      </Pressable>
                    </View>
                  </View>
                )
              })
            )}
          </>
        )}
        {tab === 'drafts' && (
          <>
            {sentDrafts.length === 0 ? (
              <View style={styles.card}>
                <EmptyState
                  title={t('customers.noDraftsTitle')}
                  description={t('customers.noDraftsDesc')}
                />
              </View>
            ) : (
              sentDrafts.map((item) => (
                <View key={item.id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <View style={styles.nameBlock}>
                      <Text style={styles.customerName} numberOfLines={1}>
                        {displayName(item.customerName)}
                      </Text>
                      <Text style={styles.draftMeta}>
                        {item.customerPhone} · {formatTime(item.sentAt)}
                      </Text>
                      <View style={styles.draftPills}>
                        <StatusPill label={item.channel} tone="online" />
                        {item.upiId ? <StatusPill label={`UPI: ${item.upiId}`} tone="received" /> : null}
                      </View>
                    </View>
                    <Text style={styles.dueAmt}>{formatINR(item.amount)}</Text>
                  </View>
                  <View style={styles.draftMessageBox}>
                    <Text style={styles.draftMessageText}>{item.message}</Text>
                  </View>
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>

      <ReminderDraftModal
        visible={draftOpen}
        onClose={() => setDraftOpen(false)}
        customer={draftCustomer}
        recentSales={draftSales}
        rule={draftRule}
      />

      <QuickBillModal
        visible={cashOpen}
        onClose={() => setCashOpen(false)}
        defaultCustomerId={cashCustomerId}
        defaultMode="CASH_PAYMENT"
      />

      <Sheet visible={addOpen} onClose={() => setAddOpen(false)} title={t('customers.addCustomer')}>
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>{t('customers.name')}</Text>
          <TextInput
            placeholder="Ramesh Kumar"
            placeholderTextColor="#78756E"
            value={name}
            onChangeText={setName}
            style={styles.input}
          />
        </View>
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>{t('customers.phone')}</Text>
          <TextInput
            keyboardType="phone-pad"
            maxLength={10}
            placeholder="9876543210"
            placeholderTextColor="#78756E"
            value={phone}
            onChangeText={setPhone}
            style={styles.input}
          />
        </View>
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>{t('customers.creditLimit')}</Text>
          <TextInput
            keyboardType="number-pad"
            placeholder="5000"
            placeholderTextColor="#78756E"
            value={creditLimit}
            onChangeText={setCreditLimit}
            style={styles.input}
          />
        </View>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        <IosButton label={t('customers.saveCustomer')} onPress={() => void handleSaveCustomer()} />
      </Sheet>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F7' },
  body: { padding: 14, paddingBottom: 32, gap: 12 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  title: { fontSize: 22, fontWeight: '800', color: '#1D1D1F' },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#62626A',
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  addBtn: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#4A5A8A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  addBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  tabBar: {
    flexDirection: 'row',
    gap: 6,
  },
  tabBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 6,
  },
  tabBtnActive: { backgroundColor: '#4A5A8A', borderColor: '#4A5A8A' },
  tabText: { fontSize: 12, fontWeight: '700', color: '#1D1D1F', textAlign: 'center' },
  tabTextActive: { color: '#FFFFFF' },
  warnBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#4A5A8A',
    paddingHorizontal: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dangerBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#B91C1C',
    paddingHorizontal: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeText: { fontSize: 10, fontWeight: '800', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  searchInput: {
    minHeight: 44,
    paddingHorizontal: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 10,
    fontSize: 14,
    color: '#1D1D1F',
  },
  chipRow: { gap: 6, paddingVertical: 2 },
  filterChip: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterChipActive: { backgroundColor: '#4A5A8A', borderColor: '#4A5A8A' },
  filterChipText: { fontSize: 12, fontWeight: '700', color: '#1D1D1F' },
  filterChipTextActive: { color: '#FFFFFF' },
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  loadingCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 12,
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  nameBlock: { flex: 1, gap: 4, alignItems: 'flex-start' },
  customerName: { fontSize: 15, fontWeight: '700', color: '#1D1D1F' },
  dueAmt: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1D1D1F',
    fontVariant: ['tabular-nums'],
  },
  settledAmt: { color: '#15803D', fontSize: 13 },
  dangerAmt: { color: '#B91C1C' },
  actionRow: { flexDirection: 'row', gap: 6 },
  actionBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#ECEEF5',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  actionBtnText: { fontSize: 12, fontWeight: '700', color: '#4A5A8A' },
  primaryActionBtn: {
    flex: 1.2,
    minHeight: 40,
    borderRadius: 8,
    backgroundColor: '#4A5A8A',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  primaryActionText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  terracottaBtn: {
    flex: 1.1,
    minHeight: 40,
    borderRadius: 8,
    backgroundColor: '#4A5A8A',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  terracottaBtnText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  upiStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  upiStripText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: '#1D1D1F',
    fontVariant: ['tabular-nums'],
  },
  upiLinkText: { fontSize: 12, fontWeight: '700', color: '#4A5A8A' },
  limitBlock: { gap: 4 },
  limitRow: { flexDirection: 'row', justifyContent: 'space-between' },
  limitMeta: { fontSize: 11, fontWeight: '600', color: '#62626A', fontVariant: ['tabular-nums'] },
  barTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#ECEEF5',
    overflow: 'hidden',
  },
  barFill: { height: 6, borderRadius: 3, backgroundColor: '#B91C1C' },
  fieldGroup: { gap: 6 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: '#1D1D1F' },
  input: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#FFFFFF',
    fontSize: 14,
    color: '#1D1D1F',
  },
  errorText: { fontSize: 12, fontWeight: '700', color: '#B91C1C' },
  draftMeta: { fontSize: 11, fontWeight: '600', color: '#62626A', fontVariant: ['tabular-nums'] },
  draftPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  draftMessageBox: {
    backgroundColor: '#F5F5F7',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 8,
    padding: 10,
  },
  draftMessageText: { fontSize: 12, color: '#1D1D1F', lineHeight: 18 },
})
