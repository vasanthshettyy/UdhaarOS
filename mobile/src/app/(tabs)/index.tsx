import { useEffect, useMemo, useState } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import HomeAnalyticsCharts from '@/components/HomeAnalyticsCharts'
import MerchantQrModal from '@/components/MerchantQrModal'
import { AmountText, EmptyState, GroupedRow, GroupedSection } from '@/components/ios'
import { Palette, Type } from '@/constants/theme'
import { recordCashPayment, recordCreditSale } from '@/db/mutations'
import {
  getAllLedgerHistory,
  getCustomers,
  getDashboardStats,
  getProducts,
  useDbTick,
  type DashboardStats,
  type ProductWithUsage,
} from '@/db/queries'
import { seedSampleKiranaStore } from '@/db/seed'
import { roundMoney } from '@/db/sqlite'
import { addDaysStr, getAllReminderRules, getLocalTodayStr } from '@/features/reminders/reminderRules'
import { localizePersonName, localizeProductName } from '@/i18n/hindiLocalizer'
import { localizePersonNameKn, localizeProductNameKn } from '@/i18n/kannadaLocalizer'
import { useTranslation } from '@/i18n/LanguageContext'
import { formatINR } from '@/lib/format'
import type { Customer, LedgerEntry } from '@/types/contract'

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
  const { t, displayName, displayProduct, displayUnit } = useTranslation()
  const router = useRouter()
  const tick = useDbTick()
  const [stats, setStats] = useState<DashboardStats>(INITIAL_STATS)
  const [customers, setCustomers] = useState<Customer[]>([])
  const [products, setProducts] = useState<ProductWithUsage[]>([])
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([])
  const [dueTodayCount, setDueTodayCount] = useState(0)
  const [summaryTab, setSummaryTab] = useState<'today' | 'week' | 'month'>('today')
  const [qrOpen, setQrOpen] = useState(false)

  const [entryMode, setEntryMode] = useState<'CREDIT_SALE' | 'CASH_PAYMENT'>('CREDIT_SALE')
  const [selectedCustomerId, setSelectedCustomerId] = useState('')
  const [billItems, setBillItems] = useState<Array<{ productId: string; qty: number }>>([
    { productId: '', qty: 1 },
  ])
  const [activeRowIndex, setActiveRowIndex] = useState(0)
  const [cashAmount, setCashAmount] = useState('')
  const [note, setNote] = useState('')
  const [entryMsg, setEntryMsg] = useState<{ text: string; isError?: boolean } | null>(null)

  const [customerPickerOpen, setCustomerPickerOpen] = useState(false)
  const [productPickerOpen, setProductPickerOpen] = useState(false)
  const [pickerSearch, setPickerSearch] = useState('')

  useEffect(() => {
    void Promise.all([
      getDashboardStats(),
      getCustomers(''),
      getProducts('', false),
      getAllLedgerHistory(),
      getAllReminderRules(),
    ]).then(([nextStats, custList, prodList, historyList, rules]) => {
      const today = getLocalTodayStr()
      const dueCount = custList.filter((c) => {
        const rule = rules[c.id]
        return Boolean(rule && c.balance > 0 && rule.nextDueDate <= today)
      }).length
      setStats(nextStats)
      setCustomers(custList)
      setProducts(prodList)
      setLedgerEntries(historyList)
      setDueTodayCount(dueCount)
    })
  }, [tick])

  const productMap = new Map(products.map((p) => [p.id, p]))
  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId)
  const computedTotal =
    entryMode === 'CREDIT_SALE'
      ? roundMoney(
          billItems.reduce((sum, row) => {
            const p = productMap.get(row.productId)
            return sum + (p ? p.price * row.qty : 0)
          }, 0),
        )
      : roundMoney(Number(cashAmount) || 0)

  const topCustomers = [...customers]
    .filter((c) => c.balance > 0)
    .sort((a, b) => b.balance - a.balance)
    .slice(0, 5)
  const isEmpty = customers.length === 0 && products.length === 0
  const lowStockCount = stats.lowStockProducts.length
  const hasAttention = dueTodayCount > 0 || lowStockCount > 0

  const periodStats = useMemo(() => {
    const today = getLocalTodayStr()
    const weekStart = addDaysStr(-6, today)
    const monthPrefix = today.slice(0, 7)

    let todayCount = 0
    let weekCredit = 0
    let weekCash = 0
    let weekCount = 0
    let monthCount = 0

    for (const e of ledgerEntries) {
      const d = e.createdAt.slice(0, 10)
      if (d === today) todayCount += 1
      if (d >= weekStart) {
        weekCount += 1
        if (e.type === 'CREDIT_SALE') weekCredit += e.amount
        else weekCash += e.amount
      }
      if (d.startsWith(monthPrefix)) monthCount += 1
    }

    if (summaryTab === 'today') {
      return { credit: stats.todayCredit, cash: stats.todayCash, count: todayCount }
    }
    if (summaryTab === 'week') {
      return { credit: weekCredit, cash: weekCash, count: weekCount }
    }
    return { credit: stats.monthCredit, cash: stats.monthCash, count: monthCount }
  }, [ledgerEntries, stats, summaryTab])

  const periodRate =
    periodStats.credit + periodStats.cash > 0
      ? Math.round((periodStats.cash / (periodStats.credit + periodStats.cash)) * 100)
      : 0

  const q = pickerSearch.trim().toLowerCase()
  const filteredCustomers = customers.filter(
    (c) =>
      !q ||
      c.name.toLowerCase().includes(q) ||
      localizePersonNameKn(c.name).toLowerCase().includes(q) ||
      localizePersonName(c.name, 'hi').toLowerCase().includes(q) ||
      c.phone.includes(q),
  )
  const filteredProducts = products.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      localizeProductNameKn(p.name).toLowerCase().includes(q) ||
      localizeProductName(p.name, 'hi').toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q),
  )

  const handleQuickSubmit = async () => {
    setEntryMsg(null)
    if (!selectedCustomerId) {
      setEntryMsg({ text: t('home.errSelectCustomer'), isError: true })
      return
    }
    try {
      if (entryMode === 'CREDIT_SALE') {
        const validItems = billItems.filter((row) => row.productId && row.qty > 0)
        if (validItems.length === 0) {
          setEntryMsg({ text: t('home.errSelectProduct'), isError: true })
          return
        }
        await recordCreditSale({
          customerId: selectedCustomerId,
          items: validItems,
          note,
        })
        setBillItems([{ productId: '', qty: 1 }])
      } else {
        await recordCashPayment({
          customerId: selectedCustomerId,
          amount: Number(cashAmount) || 0,
          note,
        })
        setCashAmount('')
      }
      setNote('')
      setEntryMsg({ text: t('home.savedLocal') })
    } catch (err) {
      setEntryMsg({
        text: err instanceof Error ? err.message : t('home.errSave'),
        isError: true,
      })
    }
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollWrap}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.heroBanner}>
          <View style={styles.heroTopRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.bannerTitle}>{t('home.title')}</Text>
              <Text style={styles.bannerSub}>{t('home.subtitle')}</Text>
            </View>
            <View style={styles.heroTotalBox}>
              <Text style={styles.kpiLabel}>{t('home.totalToCollect')}</Text>
              <Text style={styles.kpiHeroBig}>{formatINR(stats.totalReceivable)}</Text>
            </View>
          </View>

          <View style={styles.grid}>
            <View style={[styles.gridCard, styles.gridCardWhite]}>
              <Text style={styles.gridLabelDark}>{t('home.todayUdhaar')}</Text>
              <Text style={styles.gridValDark}>{formatINR(stats.todayCredit)}</Text>
            </View>
            <View style={styles.gridCard}>
              <Text style={styles.gridLabel}>{t('home.todayCash')}</Text>
              <Text style={styles.gridVal}>{formatINR(stats.todayCash)}</Text>
            </View>
          </View>
        </View>

        <View style={styles.sheet}>
          <View style={styles.sheetHeaderRow}>
            <Text style={styles.sheetTitle}>{t('home.quickEntry')}</Text>
            <Pressable onPress={() => setQrOpen(true)} style={styles.askStoreBtn}>
              <Ionicons name="qr-code-outline" size={14} color="#4A5A8A" />
              <Text style={styles.askStoreText}>{t('home.shopQr')}</Text>
            </Pressable>
          </View>

          <View style={styles.entryCard}>
            <View style={styles.segment}>
              <Pressable
                onPress={() => {
                  setEntryMode('CREDIT_SALE')
                  setEntryMsg(null)
                }}
                style={[styles.segBtn, entryMode === 'CREDIT_SALE' && styles.segActive]}
              >
                <Text style={[styles.segText, entryMode === 'CREDIT_SALE' && styles.segTextActive]}>
                  {t('home.udhaar')}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setEntryMode('CASH_PAYMENT')
                  setEntryMsg(null)
                }}
                style={[styles.segBtn, entryMode === 'CASH_PAYMENT' && styles.segActive]}
              >
                <Text
                  style={[styles.segText, entryMode === 'CASH_PAYMENT' && styles.segTextActive]}
                >
                  {t('home.cashPayment')}
                </Text>
              </Pressable>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>{t('home.customer')}</Text>
              <Pressable
                onPress={() => {
                  setPickerSearch('')
                  setCustomerPickerOpen(true)
                }}
                style={styles.selectPill}
              >
                <Text
                  numberOfLines={1}
                  style={[styles.selectText, !selectedCustomer && styles.placeholderText]}
                >
                  {selectedCustomer
                    ? `${displayName(selectedCustomer.name)} (${formatINR(selectedCustomer.balance)})`
                    : t('home.selectCustomer')}
                </Text>
                <Ionicons name="chevron-down" size={16} color="#62626A" />
              </Pressable>
            </View>

            {entryMode === 'CREDIT_SALE' ? (
              <View style={styles.fieldGroup}>
                <View style={styles.rowBetween}>
                  <Text style={styles.fieldLabel}>
                    {t('home.items', { count: billItems.length })}
                  </Text>
                  <Pressable
                    onPress={() => setBillItems((prev) => [...prev, { productId: '', qty: 1 }])}
                  >
                    <Text style={styles.fillLink}>{t('home.addItem')}</Text>
                  </Pressable>
                </View>

                {billItems.map((row, idx) => {
                  const rowProduct = productMap.get(row.productId)
                  const maxQty = Math.max(0.25, rowProduct?.stockQty ?? 99)
                  const isLooseUnit =
                    rowProduct && /^(kg|ltr|l)$/i.test(rowProduct.unit.trim())
                  const step = isLooseUnit ? 0.25 : 1
                  return (
                    <View key={idx} style={styles.billRowWrap}>
                      <View style={styles.productQtyRow}>
                        <View style={styles.productCol}>
                          <Pressable
                            onPress={() => {
                              setPickerSearch('')
                              setActiveRowIndex(idx)
                              setProductPickerOpen(true)
                            }}
                            style={styles.selectPill}
                          >
                            <Text
                              numberOfLines={1}
                              style={[styles.selectText, !rowProduct && styles.placeholderText]}
                            >
                              {rowProduct
                                ? `${displayProduct(rowProduct.name)} (₹${rowProduct.price})`
                                : t('home.selectItem')}
                            </Text>
                            <Ionicons name="chevron-down" size={16} color="#62626A" />
                          </Pressable>
                        </View>

                        <View style={styles.qtyCol}>
                          <View style={styles.qtyStepper}>
                            <Pressable
                              onPress={() =>
                                setBillItems((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          qty: Math.max(step, roundMoney(item.qty - step)),
                                        }
                                      : item,
                                  ),
                                )
                              }
                              style={styles.qtyStepBtn}
                            >
                              <Text style={styles.qtyStepText}>-</Text>
                            </Pressable>
                            <TextInput
                              keyboardType="decimal-pad"
                              value={String(row.qty)}
                              onChangeText={(val) => {
                                const parsed = Number(val)
                                if (!Number.isNaN(parsed) && parsed >= 0) {
                                  setBillItems((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, qty: Math.min(maxQty, parsed) } : item,
                                    ),
                                  )
                                }
                              }}
                              style={styles.qtyInput}
                            />
                            <Pressable
                              onPress={() =>
                                setBillItems((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          qty: Math.min(maxQty, roundMoney(item.qty + step)),
                                        }
                                      : item,
                                  ),
                                )
                              }
                              style={styles.qtyStepBtn}
                            >
                              <Text style={styles.qtyStepText}>+</Text>
                            </Pressable>
                          </View>
                        </View>

                        {billItems.length > 1 && (
                          <Pressable
                            onPress={() =>
                              setBillItems((prev) => prev.filter((_, i) => i !== idx))
                            }
                            style={styles.removeBtn}
                          >
                            <Ionicons name="trash-outline" size={16} color="#A2423C" />
                          </Pressable>
                        )}
                      </View>

                      {isLooseUnit && (
                        <View style={styles.looseChipsRow}>
                          {[
                            { label: rowProduct.unit.toLowerCase() === 'kg' ? '250g' : '250ml', val: 0.25 },
                            { label: rowProduct.unit.toLowerCase() === 'kg' ? '500g' : '500ml', val: 0.5 },
                            { label: rowProduct.unit.toLowerCase() === 'kg' ? '750g' : '750ml', val: 0.75 },
                            { label: `1 ${rowProduct.unit}`, val: 1 },
                          ].map((preset) => (
                            <Pressable
                              key={preset.label}
                              onPress={() =>
                                setBillItems((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, qty: Math.min(maxQty, preset.val) }
                                      : item,
                                  ),
                                )
                              }
                              style={[
                                styles.looseChip,
                                row.qty === preset.val && styles.looseChipActive,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.looseChipText,
                                  row.qty === preset.val && styles.looseChipTextActive,
                                ]}
                              >
                                {preset.label}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      )}
                    </View>
                  )
                })}
              </View>
            ) : (
              <View style={styles.fieldGroup}>
                <View style={styles.rowBetween}>
                  <Text style={styles.fieldLabel}>{t('home.amountReceived')}</Text>
                  {selectedCustomer && selectedCustomer.balance > 0 && (
                    <Pressable onPress={() => setCashAmount(selectedCustomer.balance.toFixed(2))}>
                      <Text style={styles.fillLink}>
                        {t('home.full', { amount: formatINR(selectedCustomer.balance) })}
                      </Text>
                    </Pressable>
                  )}
                </View>
                <TextInput
                  keyboardType="decimal-pad"
                  value={cashAmount}
                  onChangeText={setCashAmount}
                  placeholder="0.00"
                  placeholderTextColor="#62626A"
                  style={styles.pillInput}
                />
              </View>
            )}

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>{t('home.noteOptional')}</Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder={t('home.notePlaceholder')}
                placeholderTextColor="#62626A"
                style={styles.pillInput}
              />
            </View>

            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>{t('home.total')}</Text>
              <Text style={styles.totalValue}>{formatINR(computedTotal)}</Text>
            </View>

            {entryMsg && (
              <Text style={[styles.msgText, entryMsg.isError && styles.errText]}>
                {entryMsg.text}
              </Text>
            )}

            <Pressable onPress={() => void handleQuickSubmit()} style={styles.submitBtn}>
              <Text style={styles.submitText}>
                {entryMode === 'CREDIT_SALE'
                  ? t('home.saveCreditBill')
                  : t('home.saveCashPayment')}
              </Text>
            </Pressable>
          </View>

          <Pressable
            onPress={() =>
              router.push(
                (dueTodayCount > 0 || lowStockCount === 0
                  ? '/(tabs)/customers'
                  : '/(tabs)/inventory') as never,
              )
            }
            style={styles.attentionStrip}
          >
            <Text
              style={[styles.attentionText, hasAttention && styles.attentionWarn]}
              numberOfLines={1}
            >
              {hasAttention
                ? t('home.attentionStatus', { due: dueTodayCount, stock: lowStockCount })
                : t('home.attentionClear')}
            </Text>
            <Text style={styles.reviewLink}>{t('home.review')}</Text>
          </Pressable>

          {isEmpty && (
            <GroupedSection>
              <EmptyState
                title={t('home.noEntriesTitle')}
                description={t('home.noEntriesDesc')}
                actionLabel={t('home.loadSample')}
                onAction={() => void seedSampleKiranaStore()}
              />
            </GroupedSection>
          )}

          <HomeAnalyticsCharts
            customers={customers}
            products={products}
            entries={ledgerEntries}
            monthCredit={stats.monthCredit}
            monthCash={stats.monthCash}
          />

          {topCustomers.length > 0 && (
            <GroupedSection header={t('home.topBalances')}>
              {topCustomers.map((c, index) => (
                <GroupedRow
                  key={c.id}
                  showSeparator={index > 0}
                  onPress={() =>
                    router.push({ pathname: '/customer/[id]', params: { id: c.id } })
                  }
                >
                  <View style={styles.rowMain}>
                    <Text style={styles.rowTitle}>{displayName(c.name)}</Text>
                    <Text style={styles.rowSub}>
                      {c.syncStatus === 'pending'
                        ? t('home.pendingSync')
                        : c.syncStatus === 'conflict'
                          ? t('home.needsReview')
                          : t('home.synced')}
                    </Text>
                  </View>
                  <AmountText value={c.balance} />
                </GroupedRow>
              ))}
            </GroupedSection>
          )}

          <View style={styles.summaryCard}>
            <Text style={styles.summaryCardTitle}>{t('home.periodSummary')}</Text>
            <View style={styles.segment}>
              {(
                [
                  ['today', t('home.tabToday')],
                  ['week', t('home.tabWeek')],
                  ['month', t('home.tabMonth')],
                ] as const
              ).map(([key, label]) => {
                const active = summaryTab === key
                return (
                  <Pressable
                    key={key}
                    onPress={() => setSummaryTab(key)}
                    style={[styles.segBtn, active && styles.segActive]}
                  >
                    <Text style={[styles.segText, active && styles.segTextActive]}>{label}</Text>
                  </Pressable>
                )
              })}
            </View>
            <View style={styles.summaryGrid}>
              <View style={styles.summaryBox}>
                <Text style={styles.summaryBoxLabel}>{t('charts.creditGiven')}</Text>
                <Text style={[styles.summaryBoxVal, { color: '#D9480F' }]}>
                  {formatINR(periodStats.credit)}
                </Text>
              </View>
              <View style={styles.summaryBox}>
                <Text style={styles.summaryBoxLabel}>{t('charts.cashReceived')}</Text>
                <Text style={[styles.summaryBoxVal, { color: '#15803D' }]}>
                  {formatINR(periodStats.cash)}
                </Text>
              </View>
              <View style={styles.summaryBox}>
                <Text style={styles.summaryBoxLabel}>{t('charts.collectionRate')}</Text>
                <Text style={styles.summaryBoxVal}>{periodRate}%</Text>
              </View>
              <View style={styles.summaryBox}>
                <Text style={styles.summaryBoxLabel}>{t('home.entriesCount')}</Text>
                <Text style={styles.summaryBoxVal}>{periodStats.count}</Text>
              </View>
            </View>
          </View>
        </View>
      </ScrollView>

      <Modal
        visible={customerPickerOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setCustomerPickerOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.pickerOverlay}
        >
          <View style={styles.pickerSheet}>
            <View style={styles.pickerHeader}>
              <Text style={styles.pickerTitle}>{t('home.selectCustomerTitle')}</Text>
              <Pressable onPress={() => setCustomerPickerOpen(false)} style={styles.pickerClose}>
                <Text style={styles.pickerCloseText}>{t('home.done')}</Text>
              </Pressable>
            </View>
            <TextInput
              placeholder={t('home.searchCustomer')}
              value={pickerSearch}
              onChangeText={setPickerSearch}
              autoFocus
              style={styles.pickerSearch}
            />
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.pickerList}
            >
              {filteredCustomers.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => {
                    setSelectedCustomerId(c.id)
                    setCustomerPickerOpen(false)
                  }}
                  style={[
                    styles.pickerRow,
                    c.id === selectedCustomerId && styles.pickerRowActive,
                  ]}
                >
                  <View>
                    <Text style={styles.pickerName}>{displayName(c.name)}</Text>
                    <Text style={styles.pickerSub}>{c.phone}</Text>
                  </View>
                  <Text style={styles.pickerRight}>{formatINR(c.balance)}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={productPickerOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setProductPickerOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.pickerOverlay}
        >
          <View style={styles.pickerSheet}>
            <View style={styles.pickerHeader}>
              <Text style={styles.pickerTitle}>{t('home.selectProductTitle')}</Text>
              <Pressable onPress={() => setProductPickerOpen(false)} style={styles.pickerClose}>
                <Text style={styles.pickerCloseText}>{t('home.done')}</Text>
              </Pressable>
            </View>
            <TextInput
              placeholder={t('home.searchProduct')}
              value={pickerSearch}
              onChangeText={setPickerSearch}
              autoFocus
              style={styles.pickerSearch}
            />
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.pickerList}
            >
              {filteredProducts.map((p) => (
                <Pressable
                  key={p.id}
                  disabled={p.stockQty <= 0}
                  onPress={() => {
                    setBillItems((prev) =>
                      prev.map((item, i) =>
                        i === activeRowIndex ? { ...item, productId: p.id, qty: 1 } : item,
                      ),
                    )
                    setProductPickerOpen(false)
                  }}
                  style={[
                    styles.pickerRow,
                    p.id === billItems[activeRowIndex]?.productId && styles.pickerRowActive,
                    p.stockQty <= 0 && styles.pickerDisabled,
                  ]}
                >
                  <View>
                    <Text style={styles.pickerName}>{displayProduct(p.name)}</Text>
                    <Text style={styles.pickerSub}>
                      {p.stockQty <= 0 ? t('stock.outBadge') : t('stock.left', { qty: p.stockQty, unit: displayUnit(p.unit) })}
                      {p.todayUsed > 0 ? ` · ${t('stock.usedToday', { qty: p.todayUsed })}` : ''} · {p.sku}
                    </Text>
                  </View>
                  <Text style={styles.pickerRight}>₹{p.price.toFixed(2)}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <MerchantQrModal visible={qrOpen} onClose={() => setQrOpen(false)} />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#4A5A8A' },
  scrollWrap: { flexGrow: 1, paddingBottom: 110 },
  heroBanner: {
    backgroundColor: '#4A5A8A',
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 14,
    gap: 10,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  bannerTitle: { fontSize: 22, fontWeight: '700', color: '#FFFFFF' },
  bannerSub: { fontSize: 12, color: '#D7DCEB', marginTop: 1 },
  heroTotalBox: { alignItems: 'flex-end', gap: 1 },
  kpiLabel: { fontSize: 11, color: '#D7DCEB' },
  kpiHeroBig: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  grid: { flexDirection: 'row', gap: 10 },
  gridCard: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 2,
  },
  gridCardWhite: { backgroundColor: '#FFFFFF' },
  gridLabel: { fontSize: 11, color: '#D7DCEB' },
  gridVal: { fontSize: 16, fontWeight: '700', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  gridLabelDark: { fontSize: 11, color: '#62626A' },
  gridValDark: { fontSize: 16, fontWeight: '700', color: '#1D1D1F', fontVariant: ['tabular-nums'] },
  sheet: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 32,
    gap: 14,
  },
  sheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: '#1D1D1F' },
  askStoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#4A5A8A',
    backgroundColor: '#ECEEF5',
  },
  askStoreText: { fontSize: 12, fontWeight: '700', color: '#4A5A8A' },
  entryCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 20,
    padding: 16,
    gap: 14,
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: '#ECEEF5',
    borderRadius: 999,
    padding: 4,
  },
  segBtn: { flex: 1, minHeight: 40, borderRadius: 999, justifyContent: 'center', alignItems: 'center' },
  segActive: { backgroundColor: '#4A5A8A' },
  segText: { fontSize: 13, fontWeight: '600', color: '#62626A' },
  segTextActive: { color: '#FFFFFF' },
  fieldGroup: { gap: 6 },
  fieldLabel: { fontSize: 12, fontWeight: '500', color: '#62626A' },
  selectPill: {
    minHeight: 46,
    paddingHorizontal: 14,
    backgroundColor: '#ECEEF5',
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  selectText: { flex: 1, fontSize: 14, color: '#1D1D1F', fontWeight: '500' },
  placeholderText: { color: '#62626A', fontWeight: '400' },
  productQtyRow: { flexDirection: 'row', gap: 10 },
  productCol: { flex: 1, gap: 6 },
  qtyCol: { width: 112, gap: 6 },
  qtyStepper: {
    minHeight: 46,
    backgroundColor: '#ECEEF5',
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
  },
  qtyStepBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyStepText: { fontSize: 16, fontWeight: '700', color: '#1D1D1F' },
  qtyInput: {
    minWidth: 36,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '700',
    color: '#1D1D1F',
    fontVariant: ['tabular-nums'],
    paddingVertical: 0,
  },
  billRowWrap: { gap: 6 },
  looseChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  looseChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#F5F5F7',
  },
  looseChipActive: { backgroundColor: '#4A5A8A', borderColor: '#4A5A8A' },
  looseChipText: { fontSize: 11, fontWeight: '700', color: '#1D1D1F' },
  looseChipTextActive: { color: '#FFFFFF' },
  removeBtn: {
    width: 40,
    minHeight: 46,
    borderRadius: 999,
    backgroundColor: '#F7ECEB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillInput: {
    minHeight: 46,
    paddingHorizontal: 16,
    backgroundColor: '#ECEEF5',
    borderRadius: 999,
    fontSize: 14,
    color: '#1D1D1F',
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  fillLink: { fontSize: 12, fontWeight: '600', color: '#4A5A8A' },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 4,
  },
  totalLabel: { fontSize: 14, color: '#62626A' },
  totalValue: { fontSize: 20, fontWeight: '700', color: '#1D1D1F', fontVariant: ['tabular-nums'] },
  msgText: { fontSize: 12, fontWeight: '600', color: '#3B7355' },
  errText: { color: '#A2423C' },
  submitBtn: {
    minHeight: 48,
    backgroundColor: '#4A5A8A',
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
  },
  submitText: { fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
  attentionStrip: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 12,
    paddingHorizontal: 14,
  },
  attentionText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#62626A',
    fontVariant: ['tabular-nums'],
  },
  attentionWarn: { color: '#B45309' },
  reviewLink: { fontSize: 12, fontWeight: '700', color: '#4A5A8A' },
  rowMain: { flex: 1, gap: 4 },
  rowTitle: { ...Type.body, color: Palette.text },
  rowSub: { ...Type.footnote, color: Palette.textSecondary, fontVariant: ['tabular-nums'] },
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 16,
    padding: 14,
    gap: 12,
  },
  summaryCardTitle: { fontSize: 15, fontWeight: '700', color: '#1D1D1F' },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  summaryBox: {
    width: '48.5%',
    backgroundColor: '#F5F5F7',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 12,
    padding: 10,
    gap: 3,
  },
  summaryBoxLabel: { fontSize: 11, fontWeight: '600', color: '#62626A' },
  summaryBoxVal: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1D1D1F',
    fontVariant: ['tabular-nums'],
  },
  pickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(29, 29, 31, 0.4)',
    justifyContent: 'flex-end',
  },
  pickerSheet: {
    maxHeight: '72%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 16,
    gap: 12,
  },
  pickerHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pickerTitle: { fontSize: 17, fontWeight: '700', color: '#1D1D1F' },
  pickerClose: { paddingHorizontal: 12, paddingVertical: 6 },
  pickerCloseText: { fontSize: 14, fontWeight: '600', color: '#4A5A8A' },
  pickerSearch: {
    minHeight: 44,
    paddingHorizontal: 14,
    backgroundColor: '#ECEEF5',
    borderRadius: 999,
    fontSize: 14,
  },
  pickerList: { gap: 8, paddingBottom: 24 },
  pickerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#F5F5F7',
  },
  pickerRowActive: { backgroundColor: '#ECEEF5', borderWidth: 1, borderColor: '#4A5A8A' },
  pickerDisabled: { opacity: 0.45 },
  pickerName: { fontSize: 14, fontWeight: '600', color: '#1D1D1F' },
  pickerSub: { fontSize: 12, color: '#62626A' },
  pickerRight: { fontSize: 14, fontWeight: '700', color: '#1D1D1F', fontVariant: ['tabular-nums'] },
})
