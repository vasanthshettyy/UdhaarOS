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
import { recordCashPayment, recordCreditSale } from '../db/mutations'
import { getCustomers, getProducts, useDbTick, type ProductWithUsage } from '../db/queries'
import { roundMoney } from '../db/sqlite'
import { formatINR } from '../lib/format'
import type { ParsedVoiceResult } from '../features/voice/englishVoiceEngine'
import { speakText, stopSpeaking } from '../features/voice/ttsSpeaker'
import { localizePersonName, localizeProductName } from '../i18n/hindiLocalizer'
import { localizePersonNameKn, localizeProductNameKn } from '../i18n/kannadaLocalizer'
import { useTranslation } from '../i18n/LanguageContext'
import type { Customer } from '../types/contract'
import VoiceVerifyCard from './VoiceVerifyCard'

interface QuickBillModalProps {
  visible: boolean
  onClose: () => void
  defaultCustomerId?: string
  defaultMode?: 'CREDIT_SALE' | 'CASH_PAYMENT'
}

export default function QuickBillModal({
  visible,
  onClose,
  defaultCustomerId = '',
  defaultMode = 'CREDIT_SALE',
}: QuickBillModalProps) {
  const { lang, t, displayName, displayProduct, displayUnit } = useTranslation()
  const tick = useDbTick()
  const [customers, setCustomers] = useState<Customer[]>([])
  const [products, setProducts] = useState<ProductWithUsage[]>([])
  const [mode, setMode] = useState<'CREDIT_SALE' | 'CASH_PAYMENT'>(defaultMode)
  const [customerId, setCustomerId] = useState(defaultCustomerId)
  const [selectedItems, setSelectedItems] = useState<Array<{ productId: string; qty: number }>>([])
  const [cashAmount, setCashAmount] = useState('')
  const [note, setNote] = useState('')
  const [productSearch, setProductSearch] = useState('')
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false)
  const [customerSearch, setCustomerSearch] = useState('')
  const [voiceOpen, setVoiceOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [speakingSummary, setSpeakingSummary] = useState(false)

  useEffect(() => {
    if (!visible) return
    void Promise.all([getCustomers(''), getProducts('', false)]).then(([c, p]) => {
      setCustomers(c)
      setProducts(p)
    })
  }, [visible, tick])

  useEffect(() => {
    if (visible) {
      setMode(defaultMode)
      setCustomerId(defaultCustomerId)
      setSelectedItems([])
      setCashAmount('')
      setNote('')
      setProductSearch('')
      setCustomerSearch('')
      setVoiceOpen(false)
      setError(null)
    }
  }, [visible, defaultCustomerId, defaultMode])

  const productMap = new Map(products.map((p) => [p.id, p]))
  const selectedCustomer = customers.find((c) => c.id === customerId)
  const grandTotal = roundMoney(
    selectedItems.reduce((sum, item) => {
      const p = productMap.get(item.productId)
      return sum + (p ? p.price * item.qty : 0)
    }, 0),
  )

  const cq = customerSearch.trim().toLowerCase()
  const filteredCustomers = customers.filter(
    (c) =>
      !cq ||
      c.name.toLowerCase().includes(cq) ||
      localizePersonNameKn(c.name).toLowerCase().includes(cq) ||
      localizePersonName(c.name, 'hi').toLowerCase().includes(cq) ||
      c.phone.includes(cq),
  )

  const pq = productSearch.trim().toLowerCase()
  const filteredProducts = products.filter(
    (p) =>
      !pq ||
      p.name.toLowerCase().includes(pq) ||
      localizeProductNameKn(p.name).toLowerCase().includes(pq) ||
      localizeProductName(p.name, 'hi').toLowerCase().includes(pq) ||
      p.sku.toLowerCase().includes(pq),
  )

  const addProduct = (product: ProductWithUsage) => {
    if (product.stockQty <= 0) return
    setSelectedItems((prev) => {
      const exists = prev.find((item) => item.productId === product.id)
      if (exists) {
        return prev.map((item) =>
          item.productId === product.id
            ? { ...item, qty: Math.min(product.stockQty, item.qty + 1) }
            : item,
        )
      }
      return [...prev, { productId: product.id, qty: 1 }]
    })
  }

  const updateQty = (productId: string, delta: number, maxQty: number) => {
    setSelectedItems((prev) =>
      prev
        .map((item) =>
          item.productId === productId
            ? { ...item, qty: Math.min(maxQty, item.qty + delta) }
            : item,
        )
        .filter((item) => item.qty > 0),
    )
  }

  const handleVoiceConfirm = (result: ParsedVoiceResult) => {
    setMode(result.intent)
    if (result.matchedCustomer) {
      setCustomerId(result.matchedCustomer.id)
    }
    if (result.intent === 'CASH_PAYMENT' && result.cashAmount != null) {
      setCashAmount(String(result.cashAmount))
    } else if (result.items.length > 0) {
      setSelectedItems(
        result.items
          .filter((item) => item.stockQty > 0)
          .map((item) => ({
            productId: item.productId,
            qty: Math.min(item.stockQty, item.qty),
          })),
      )
    }
    setVoiceOpen(false)
  }

  const buildSummarySpeech = () => {
    const cust = selectedCustomer ? displayName(selectedCustomer.name) : ''
    if (mode === 'CREDIT_SALE') {
      if (lang === 'kn') return `${cust} ಉದ್ರಿ ಬಿಲ್ ${grandTotal} ರೂಪಾಯಿ`
      if (lang === 'hi') return `${cust} उधार बिल ${grandTotal} रुपये`
      return `${cust} credit bill ${grandTotal} rupees`
    }
    const amt = Number(cashAmount) || 0
    if (lang === 'kn') return `${cust} ನಗದು ಜಮಾ ${amt} ರೂಪಾಯಿ`
    if (lang === 'hi') return `${cust} नकद जमा ${amt} रुपये`
    return `${cust} cash payment ${amt} rupees`
  }

  const handleToggleSpeak = () => {
    if (speakingSummary) {
      stopSpeaking()
      setSpeakingSummary(false)
      return
    }
    setSpeakingSummary(true)
    speakText(buildSummarySpeech(), lang, () => setSpeakingSummary(false))
  }

  const handleSubmit = async () => {
    setError(null)
    if (!customerId) {
      setError('Select a customer first.')
      return
    }
    setSaving(true)
    try {
      if (mode === 'CREDIT_SALE') {
        await recordCreditSale({ customerId, items: selectedItems, note })
      } else {
        await recordCashPayment({ customerId, amount: Number(cashAmount) || 0, note })
      }
      speakText(buildSummarySpeech(), lang)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save entry.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.container}
      >
        <View style={styles.header}>
          <Text style={styles.title}>{t('bill.newBill')}</Text>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={18} color="#1D1D1F" />
          </Pressable>
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={styles.body}
          contentContainerStyle={styles.bodyContent}
        >
          <View style={styles.segment}>
            <Pressable
              onPress={() => setMode('CREDIT_SALE')}
              style={[styles.segmentBtn, mode === 'CREDIT_SALE' && styles.segmentActive]}
            >
              <Text
                style={[styles.segmentText, mode === 'CREDIT_SALE' && styles.segmentTextActive]}
              >
                {t('home.udhaar')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setMode('CASH_PAYMENT')}
              style={[styles.segmentBtn, mode === 'CASH_PAYMENT' && styles.segmentActive]}
            >
              <Text
                style={[styles.segmentText, mode === 'CASH_PAYMENT' && styles.segmentTextActive]}
              >
                {t('home.cashPayment')}
              </Text>
            </Pressable>
          </View>

          <Pressable
            onPress={() => setVoiceOpen((prev) => !prev)}
            style={styles.voiceToggleBtn}
          >
            <Ionicons name="mic-outline" size={16} color="#4A5A8A" />
            <Text style={styles.voiceToggleText}>
              {voiceOpen ? 'Close Voice Entry' : 'Voice Entry (en-IN)'}
            </Text>
          </Pressable>

          {voiceOpen && (
            <VoiceVerifyCard
              mode="BILL"
              customers={customers}
              products={products}
              contextualHints={[
                ...customers.map((c) => c.name),
                ...products.map((p) => p.name),
              ]}
              onConfirmBill={handleVoiceConfirm}
              onCancel={() => setVoiceOpen(false)}
            />
          )}

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>{t('home.customer')}</Text>
            <Pressable
              onPress={() => {
                setCustomerSearch('')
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

          {mode === 'CREDIT_SALE' ? (
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>{t('bill.tapProducts')}</Text>
              <TextInput
                placeholder={t('bill.searchProducts')}
                placeholderTextColor="#62626A"
                value={productSearch}
                onChangeText={setProductSearch}
                style={styles.pillInput}
              />
              <View style={styles.productsCard}>
                {filteredProducts.map((p, idx) => {
                  const chosen = selectedItems.find((item) => item.productId === p.id)
                  return (
                    <View
                      key={p.id}
                      style={[styles.itemRow, idx > 0 && styles.itemBorder]}
                    >
                      <View style={styles.itemInfo}>
                        <Text style={styles.itemName}>{displayProduct(p.name)}</Text>
                        <View style={styles.itemMetaRow}>
                          <Text style={styles.itemMeta}>
                            {formatINR(p.price)}/{displayUnit(p.unit)} · {t('stock.left', { qty: p.stockQty, unit: '' }).trim()}
                          </Text>
                          {p.todayUsed > 0 && (
                            <View style={styles.usedBadge}>
                              <Text style={styles.usedBadgeText}>{t('stock.usedToday', { qty: p.todayUsed })}</Text>
                            </View>
                          )}
                          {p.stockQty <= 0 && (
                            <View style={styles.outBadge}>
                              <Text style={styles.outBadgeText}>{t('stock.outBadge')}</Text>
                            </View>
                          )}
                        </View>
                      </View>

                      {chosen ? (
                        <View style={styles.stepper}>
                          <Pressable
                            onPress={() => updateQty(p.id, -1, p.stockQty)}
                            style={styles.stepBtn}
                          >
                            <Text style={styles.stepText}>-</Text>
                          </Pressable>
                          <Text style={styles.qtyText}>{chosen.qty}</Text>
                          <Pressable
                            onPress={() => updateQty(p.id, 1, p.stockQty)}
                            style={styles.stepBtn}
                          >
                            <Text style={styles.stepText}>+</Text>
                          </Pressable>
                        </View>
                      ) : (
                        <Pressable
                          onPress={() => addProduct(p)}
                          disabled={p.stockQty <= 0}
                          style={[styles.plusCircle, p.stockQty <= 0 && styles.plusDisabled]}
                        >
                          <Ionicons name="add" size={18} color="#FFFFFF" />
                        </Pressable>
                      )}
                    </View>
                  )
                })}
              </View>
            </View>
          ) : (
            <View style={styles.fieldGroup}>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>{t('home.amountReceived')}</Text>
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
                placeholder="0.00"
                placeholderTextColor="#62626A"
                value={cashAmount}
                onChangeText={setCashAmount}
                style={styles.pillInput}
              />
            </View>
          )}

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>{t('home.noteOptional')}</Text>
            <TextInput
              placeholder={t('home.notePlaceholder')}
              placeholderTextColor="#62626A"
              value={note}
              onChangeText={setNote}
              style={styles.pillInput}
            />
          </View>

          {error && <Text style={styles.errorText}>{error}</Text>}
        </ScrollView>

        <View style={styles.footer}>
          <View style={styles.summaryPill}>
            <Text style={styles.summaryLabel}>
              {mode === 'CREDIT_SALE' ? t('bill.billTotal') : t('bill.balanceBefore')}
            </Text>
            <View style={styles.summaryRight}>
              <Text style={styles.summaryVal}>
                {mode === 'CREDIT_SALE'
                  ? formatINR(grandTotal)
                  : formatINR(selectedCustomer?.balance ?? 0)}
              </Text>
              <Pressable
                onPress={handleToggleSpeak}
                style={[styles.listenBtn, speakingSummary && styles.listenBtnActive]}
              >
                <Ionicons
                  name={speakingSummary ? 'stop' : 'volume-medium-outline'}
                  size={13}
                  color={speakingSummary ? '#FFFFFF' : '#141413'}
                />
                <Text style={[styles.listenBtnText, speakingSummary && styles.listenBtnTextActive]}>
                  {speakingSummary
                    ? lang === 'kn'
                      ? 'ನಿಲ್ಲಿಸಿ'
                      : lang === 'hi'
                        ? 'रोकें'
                        : 'Stop'
                    : lang === 'kn'
                      ? 'ಕೇಳಿ'
                      : lang === 'hi'
                        ? 'सुनें'
                        : 'Listen'}
                </Text>
              </Pressable>
            </View>
          </View>
          <Pressable
            onPress={() => void handleSubmit()}
            disabled={saving}
            style={styles.submitBtn}
          >
            <Text style={styles.submitText}>
              {saving
                ? t('bill.saving')
                : mode === 'CREDIT_SALE'
                  ? t('home.saveCreditBill')
                  : t('home.saveCashPayment')}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>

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
              value={customerSearch}
              onChangeText={setCustomerSearch}
              autoFocus
              style={styles.pillInput}
            />
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.pickerList}
            >
              {filteredCustomers.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => {
                    setCustomerId(c.id)
                    setCustomerPickerOpen(false)
                  }}
                  style={[styles.pickerRow, c.id === customerId && styles.pickerRowActive]}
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
    </Modal>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF', paddingTop: 44 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderColor: '#DEDEE3',
  },
  title: { fontSize: 19, fontWeight: '700', color: '#1D1D1F' },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#ECEEF5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  body: { flex: 1 },
  bodyContent: { padding: 16, gap: 14, paddingBottom: 24 },
  segment: {
    flexDirection: 'row',
    padding: 4,
    backgroundColor: '#ECEEF5',
    borderRadius: 999,
  },
  segmentBtn: { flex: 1, minHeight: 40, justifyContent: 'center', alignItems: 'center', borderRadius: 999 },
  segmentActive: { backgroundColor: '#4A5A8A' },
  segmentText: { fontSize: 13, fontWeight: '600', color: '#62626A' },
  segmentTextActive: { color: '#FFFFFF' },
  fieldGroup: { gap: 6 },
  label: { fontSize: 12, fontWeight: '600', color: '#62626A' },
  selectPill: {
    minHeight: 46,
    paddingHorizontal: 16,
    backgroundColor: '#ECEEF5',
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectText: { flex: 1, fontSize: 14, fontWeight: '500', color: '#1D1D1F' },
  placeholderText: { color: '#62626A', fontWeight: '400' },
  pillInput: {
    minHeight: 46,
    paddingHorizontal: 16,
    backgroundColor: '#ECEEF5',
    borderRadius: 999,
    fontSize: 14,
    color: '#1D1D1F',
  },
  productsCard: {
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  itemBorder: { borderTopWidth: 1, borderColor: '#DEDEE3' },
  itemInfo: { flex: 1, paddingRight: 8, gap: 4 },
  itemName: { fontSize: 14, fontWeight: '600', color: '#1D1D1F' },
  itemMetaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  itemMeta: { fontSize: 12, color: '#62626A', fontVariant: ['tabular-nums'] },
  usedBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#F7ECEB',
  },
  usedBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#4A5A8A',
    fontVariant: ['tabular-nums'],
  },
  outBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#F7ECEB',
  },
  outBadgeText: { fontSize: 10, fontWeight: '700', color: '#A2423C' },
  plusCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#4A5A8A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusDisabled: { opacity: 0.35 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#ECEEF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 16, fontWeight: '700', color: '#1D1D1F' },
  qtyText: { fontSize: 14, fontWeight: '700', color: '#1D1D1F', fontVariant: ['tabular-nums'] },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  fillLink: { fontSize: 12, fontWeight: '600', color: '#4A5A8A' },
  errorText: { fontSize: 13, color: '#A2423C', fontWeight: '600' },
  footer: {
    padding: 16,
    borderTopWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#FFFFFF',
    gap: 10,
  },
  summaryPill: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#ECEEF5',
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  summaryLabel: { fontSize: 13, color: '#62626A', fontWeight: '500' },
  summaryRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  listenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E5E2DA',
    backgroundColor: '#F7F6F2',
  },
  listenBtnActive: { backgroundColor: '#D9480F', borderColor: '#D9480F' },
  listenBtnText: { fontSize: 11, fontWeight: '700', color: '#141413' },
  listenBtnTextActive: { color: '#FFFFFF' },
  summaryVal: { fontSize: 16, fontWeight: '700', color: '#1D1D1F', fontVariant: ['tabular-nums'] },
  submitBtn: {
    minHeight: 48,
    backgroundColor: '#4A5A8A',
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
  },
  submitText: { fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
  pickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(29, 29, 31, 0.4)',
    justifyContent: 'flex-end',
  },
  pickerSheet: {
    maxHeight: '80%',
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
  pickerName: { fontSize: 14, fontWeight: '600', color: '#1D1D1F' },
  pickerSub: { fontSize: 12, color: '#62626A' },
  pickerRight: { fontSize: 14, fontWeight: '700', color: '#1D1D1F', fontVariant: ['tabular-nums'] },
  voiceToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#4A5A8A',
    backgroundColor: '#ECEEF5',
  },
  voiceToggleText: { fontSize: 13, fontWeight: '700', color: '#4A5A8A' },
})
