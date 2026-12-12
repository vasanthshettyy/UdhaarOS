import { useEffect, useState } from 'react'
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
import QuickBillModal from '@/components/QuickBillModal'
import {
  AmountText,
  EmptyState,
  GroupedRow,
  GroupedSection,
  StatusPill,
} from '@/components/ios'
import { Palette, Type } from '@/constants/theme'
import { adjustStock, recordCashPayment, recordCreditSale } from '@/db/mutations'
import {
  getCustomers,
  getDashboardStats,
  getProducts,
  useDbTick,
  type DashboardStats,
  type ProductWithUsage,
} from '@/db/queries'
import { seedSampleKiranaStore } from '@/db/seed'
import { roundMoney } from '@/db/sqlite'
import { formatINR } from '@/lib/format'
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
  const [customers, setCustomers] = useState<Customer[]>([])
  const [products, setProducts] = useState<ProductWithUsage[]>([])
  const [quickBillOpen, setQuickBillOpen] = useState(false)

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
    void Promise.all([getDashboardStats(), getCustomers(''), getProducts('', false)]).then(
      ([nextStats, custList, prodList]) => {
        setStats(nextStats)
        setCustomers(custList)
        setProducts(prodList)
      },
    )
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

  const totalLimit = customers.reduce((sum, c) => sum + c.creditLimit, 0)
  const utilizationPct =
    totalLimit > 0 ? Math.min(100, Math.round((stats.totalReceivable / totalLimit) * 100)) : 0
  const topCustomers = [...customers]
    .filter((c) => c.balance > 0)
    .sort((a, b) => b.balance - a.balance)
    .slice(0, 5)
  const isEmpty = customers.length === 0 && products.length === 0

  const filteredCustomers = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(pickerSearch.toLowerCase()) ||
      c.phone.includes(pickerSearch),
  )
  const filteredProducts = products.filter(
    (p) =>
      p.name.toLowerCase().includes(pickerSearch.toLowerCase()) ||
      p.sku.toLowerCase().includes(pickerSearch.toLowerCase()),
  )

  const handleQuickSubmit = async () => {
    setEntryMsg(null)
    if (!selectedCustomerId) {
      setEntryMsg({ text: 'Please select a customer.', isError: true })
      return
    }
    try {
      if (entryMode === 'CREDIT_SALE') {
        const validItems = billItems.filter((row) => row.productId && row.qty > 0)
        if (validItems.length === 0) {
          setEntryMsg({ text: 'Please select at least one product.', isError: true })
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
      setEntryMsg({ text: 'Saved to local ledger.' })
    } catch (err) {
      setEntryMsg({
        text: err instanceof Error ? err.message : 'Failed to save entry.',
        isError: true,
      })
    }
  }

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollWrap}>
        <View style={styles.heroBanner}>
          <Text style={styles.bannerTitle}>Home</Text>
          <Text style={styles.bannerSub}>Counter summary</Text>

          <View style={styles.kpiRow}>
            <View style={styles.kpiCol}>
              <Text style={styles.kpiLabel}>↗ Total to collect</Text>
              <Text style={styles.kpiBig}>{formatINR(stats.totalReceivable)}</Text>
            </View>
            <View style={styles.kpiDivider} />
            <View style={styles.kpiCol}>
              <Text style={styles.kpiLabel}>↙ This month received</Text>
              <Text style={styles.kpiBig}>{formatINR(stats.monthCash)}</Text>
            </View>
          </View>

          <View style={styles.limitBar}>
            <View style={styles.limitPctPill}>
              <Text style={styles.limitPctText}>{utilizationPct}%</Text>
            </View>
            <Text style={styles.limitText}>₹{totalLimit.toLocaleString('en-IN')} limit</Text>
          </View>

          <View style={styles.grid}>
            <View style={[styles.gridCard, styles.gridCardWhite]}>
              <Text style={styles.gridLabelDark}>Today udhaar</Text>
              <Text style={styles.gridValDark}>{formatINR(stats.todayCredit)}</Text>
            </View>
            <View style={styles.gridCard}>
              <Text style={styles.gridLabel}>Today cash</Text>
              <Text style={styles.gridVal}>{formatINR(stats.todayCash)}</Text>
            </View>
            <View style={styles.gridCard}>
              <Text style={styles.gridLabel}>Month udhaar</Text>
              <Text style={styles.gridVal}>{formatINR(stats.monthCredit)}</Text>
            </View>
            <View style={styles.gridCard}>
              <Text style={styles.gridLabel}>Month cash</Text>
              <Text style={styles.gridVal}>{formatINR(stats.monthCash)}</Text>
            </View>
          </View>
        </View>

        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Quick entry</Text>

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
                  Udhaar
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
                  Cash payment
                </Text>
              </Pressable>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Customer</Text>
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
                    ? `${selectedCustomer.name} (${formatINR(selectedCustomer.balance)})`
                    : 'Select customer...'}
                </Text>
                <Ionicons name="chevron-down" size={16} color="#62626A" />
              </Pressable>
            </View>

            {entryMode === 'CREDIT_SALE' ? (
              <View style={styles.fieldGroup}>
                <View style={styles.rowBetween}>
                  <Text style={styles.fieldLabel}>Items ({billItems.length})</Text>
                  <Pressable
                    onPress={() => setBillItems((prev) => [...prev, { productId: '', qty: 1 }])}
                  >
                    <Text style={styles.fillLink}>+ Add item</Text>
                  </Pressable>
                </View>

                {billItems.map((row, idx) => {
                  const rowProduct = productMap.get(row.productId)
                  const maxQty = Math.max(1, rowProduct?.stockQty ?? 99)
                  return (
                    <View key={idx} style={styles.productQtyRow}>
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
                              ? `${rowProduct.name} (₹${rowProduct.price})`
                              : 'Select item...'}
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
                                  i === idx ? { ...item, qty: Math.max(1, item.qty - 1) } : item,
                                ),
                              )
                            }
                            style={styles.qtyStepBtn}
                          >
                            <Text style={styles.qtyStepText}>-</Text>
                          </Pressable>
                          <Text style={styles.qtyVal}>{row.qty}</Text>
                          <Pressable
                            onPress={() =>
                              setBillItems((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? { ...item, qty: Math.min(maxQty, item.qty + 1) }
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
                  )
                })}
              </View>
            ) : (
              <View style={styles.fieldGroup}>
                <View style={styles.rowBetween}>
                  <Text style={styles.fieldLabel}>Amount received (₹)</Text>
                  {selectedCustomer && selectedCustomer.balance > 0 && (
                    <Pressable onPress={() => setCashAmount(selectedCustomer.balance.toFixed(2))}>
                      <Text style={styles.fillLink}>
                        Full ({formatINR(selectedCustomer.balance)})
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
              <Text style={styles.fieldLabel}>Note (optional)</Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="Morning groceries"
                placeholderTextColor="#62626A"
                style={styles.pillInput}
              />
            </View>

            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total</Text>
              <Text style={styles.totalValue}>{formatINR(computedTotal)}</Text>
            </View>

            {entryMsg && (
              <Text style={[styles.msgText, entryMsg.isError && styles.errText]}>
                {entryMsg.text}
              </Text>
            )}

            <Pressable onPress={() => void handleQuickSubmit()} style={styles.submitBtn}>
              <Text style={styles.submitText}>
                {entryMode === 'CREDIT_SALE' ? 'Save credit bill' : 'Save cash payment'}
              </Text>
            </Pressable>
          </View>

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
                        label={p.stockQty <= 0 ? 'OUT OF STOCK' : 'LOW STOCK'}
                        tone="danger"
                      />
                      <Text style={styles.rowSub}>
                        {p.stockQty} {p.unit} left · Min {p.lowStockThreshold}
                      </Text>
                      {p.todayUsed > 0 && (
                        <Text style={styles.usedInline}>-{p.todayUsed} used today</Text>
                      )}
                    </View>
                  </View>
                  <Pressable
                    onPress={() => void adjustStock(p.id, 10, 'Quick restock').catch(() => undefined)}
                    style={styles.restockBtn}
                  >
                    <Text style={styles.restockText}>+10 Restock</Text>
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
              <Text style={styles.pickerTitle}>Select customer</Text>
              <Pressable onPress={() => setCustomerPickerOpen(false)} style={styles.pickerClose}>
                <Text style={styles.pickerCloseText}>Done</Text>
              </Pressable>
            </View>
            <TextInput
              placeholder="Search name or phone..."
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
                    <Text style={styles.pickerName}>{c.name}</Text>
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
              <Text style={styles.pickerTitle}>Select product</Text>
              <Pressable onPress={() => setProductPickerOpen(false)} style={styles.pickerClose}>
                <Text style={styles.pickerCloseText}>Done</Text>
              </Pressable>
            </View>
            <TextInput
              placeholder="Search item or SKU..."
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
                    <Text style={styles.pickerName}>{p.name}</Text>
                    <Text style={styles.pickerSub}>
                      {p.stockQty <= 0 ? 'OUT OF STOCK' : `${p.stockQty} ${p.unit} left`}
                      {p.todayUsed > 0 ? ` · -${p.todayUsed} used today` : ''} · {p.sku}
                    </Text>
                  </View>
                  <Text style={styles.pickerRight}>₹{p.price.toFixed(2)}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <QuickBillModal visible={quickBillOpen} onClose={() => setQuickBillOpen(false)} />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#4A5A8A' },
  scrollWrap: { flexGrow: 1 },
  heroBanner: {
    backgroundColor: '#4A5A8A',
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 24,
    gap: 12,
  },
  bannerTitle: { fontSize: 28, fontWeight: '700', color: '#FFFFFF' },
  bannerSub: { fontSize: 13, color: '#D7DCEB', marginTop: -8 },
  kpiRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  kpiCol: { flex: 1, gap: 4 },
  kpiDivider: { width: 1, height: 38, backgroundColor: 'rgba(255,255,255,0.22)', marginHorizontal: 12 },
  kpiLabel: { fontSize: 12, color: '#D7DCEB' },
  kpiBig: { fontSize: 22, fontWeight: '700', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  limitBar: {
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    padding: 4,
    paddingRight: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  limitPctPill: {
    backgroundColor: '#1D1D1F',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 5,
  },
  limitPctText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  limitText: { color: '#1D1D1F', fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  gridCard: {
    width: '48%',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: 16,
    padding: 14,
    gap: 4,
  },
  gridCardWhite: { backgroundColor: '#FFFFFF' },
  gridLabel: { fontSize: 12, color: '#D7DCEB' },
  gridVal: { fontSize: 18, fontWeight: '700', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  gridLabelDark: { fontSize: 12, color: '#62626A' },
  gridValDark: { fontSize: 18, fontWeight: '700', color: '#1D1D1F', fontVariant: ['tabular-nums'] },
  sheet: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 32,
    gap: 16,
  },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: '#1D1D1F' },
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
  qtyVal: { fontSize: 14, fontWeight: '700', color: '#1D1D1F', fontVariant: ['tabular-nums'] },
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
  rowMain: { flex: 1, gap: 4 },
  rowTitle: { ...Type.body, color: Palette.text },
  rowSub: { ...Type.footnote, color: Palette.textSecondary, fontVariant: ['tabular-nums'] },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  usedInline: { fontSize: 11, fontWeight: '700', color: '#4A5A8A', fontVariant: ['tabular-nums'] },
  mutedText: { ...Type.callout, color: Palette.textSecondary },
  restockBtn: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: Palette.tintSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  restockText: { ...Type.footnote, fontWeight: '600', color: Palette.tint },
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
