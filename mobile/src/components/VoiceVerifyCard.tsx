import { useEffect, useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import {
  parseEnglishVoiceOrder,
  toHindiTranscript,
  toKannadaDisplayTranscript,
  useLocalSpeechRecognizer,
  type ParsedVoiceLineItem,
  type ParsedVoiceResult,
} from '../features/voice/englishVoiceEngine'
import { localizePersonName, localizeProductName } from '../i18n/hindiLocalizer'
import { localizePersonNameKn, localizeProductNameKn } from '../i18n/kannadaLocalizer'
import { useTranslation } from '../i18n/LanguageContext'
import { formatINR } from '../lib/format'
import type { Customer, Product } from '../types/contract'

interface VoiceVerifyCardProps {
  mode: 'BILL' | 'ASSISTANT'
  customers?: Customer[]
  products?: Product[]
  contextualHints?: string[]
  onConfirmBill?: (result: ParsedVoiceResult) => void
  onConfirmAssistant?: (transcript: string) => void
  onCancel?: () => void
}

export default function VoiceVerifyCard({
  mode,
  customers = [],
  products = [],
  contextualHints = [],
  onConfirmBill,
  onConfirmAssistant,
  onCancel,
}: VoiceVerifyCardProps) {
  const { lang, displayName, displayProduct } = useTranslation()
  const [voiceLang, setVoiceLang] = useState<'en' | 'kn' | 'hi'>(() =>
    lang === 'kn' ? 'kn' : lang === 'hi' ? 'hi' : 'en',
  )
  const isHi = voiceLang === 'hi'
  const isKn = voiceLang === 'kn'
  const speechLocale = isKn ? 'kn-IN' : isHi ? 'hi-IN' : 'en-IN'

  const mergedHints = useMemo(() => {
    if (voiceLang === 'kn') {
      const knCustomers = customers.map((c) => localizePersonNameKn(c.name))
      const knProducts = products.map((p) => localizeProductNameKn(p.name))
      return Array.from(new Set([...knCustomers, ...knProducts]))
    }
    if (voiceLang === 'hi') {
      const hiCustomers = customers.map((c) => localizePersonName(c.name, 'hi'))
      const hiProducts = products.map((p) => localizeProductName(p.name, 'hi'))
      return Array.from(new Set([...hiCustomers, ...hiProducts]))
    }
    return contextualHints
  }, [contextualHints, customers, products, voiceLang])

  const {
    isAvailable,
    isListening,
    interimTranscript,
    finalTranscript,
    error,
    startListening,
    stopListening,
    resetTranscript,
  } = useLocalSpeechRecognizer(mergedHints, speechLocale)

  const [transcript, setTranscript] = useState('')
  const [intentOverride, setIntentOverride] = useState<'CREDIT_SALE' | 'CASH_PAYMENT' | null>(null)
  const [customerOverride, setCustomerOverride] = useState<Customer | null>(null)
  const [itemsOverride, setItemsOverride] = useState<ParsedVoiceLineItem[] | null>(null)
  const [cashInput, setCashInput] = useState<string>('')

  useEffect(() => {
    if (finalTranscript) {
      setTranscript(
        voiceLang === 'kn'
          ? toKannadaDisplayTranscript(finalTranscript)
          : voiceLang === 'hi'
            ? toHindiTranscript(finalTranscript)
            : finalTranscript,
      )
      setIntentOverride(null)
      setCustomerOverride(null)
      setItemsOverride(null)
    }
  }, [finalTranscript, voiceLang])

  const parsed = useMemo(() => {
    if (mode !== 'BILL') return null
    return parseEnglishVoiceOrder(transcript, customers, products)
  }, [mode, transcript, customers, products])

  const activeIntent = intentOverride ?? parsed?.intent ?? 'CREDIT_SALE'
  const activeCustomer = customerOverride ?? parsed?.matchedCustomer ?? null
  const activeItems = itemsOverride ?? parsed?.items ?? []

  useEffect(() => {
    if (parsed?.cashAmount != null) {
      setCashInput(String(parsed.cashAmount))
    }
  }, [parsed?.cashAmount])

  const handleTranscriptEdit = (val: string) => {
    setTranscript(val)
    setIntentOverride(null)
    setCustomerOverride(null)
    setItemsOverride(null)
  }

  const handleReRecord = () => {
    resetTranscript()
    setTranscript('')
    setIntentOverride(null)
    setCustomerOverride(null)
    setItemsOverride(null)
    setCashInput('')
    void startListening()
  }

  const handleStepQty = (productId: string, delta: number) => {
    setItemsOverride(
      activeItems
        .map((item) =>
          item.productId === productId
            ? { ...item, qty: Math.max(0.25, Number((item.qty + delta).toFixed(2))) }
            : item,
        ),
    )
  }

  const handleRemoveItem = (productId: string) => {
    setItemsOverride(activeItems.filter((item) => item.productId !== productId))
  }

  const handleConfirm = () => {
    if (mode === 'ASSISTANT') {
      const cleaned = transcript.trim()
      if (cleaned && onConfirmAssistant) onConfirmAssistant(cleaned)
      return
    }
    if (!onConfirmBill) return
    onConfirmBill({
      rawTranscript: transcript.trim(),
      intent: activeIntent,
      matchedCustomer: activeCustomer,
      customerAlternatives: parsed?.customerAlternatives ?? [],
      cashAmount: activeIntent === 'CASH_PAYMENT' ? Number(cashInput) || 0 : null,
      items: activeIntent === 'CREDIT_SALE' ? activeItems : [],
      unmatchedTokens: parsed?.unmatchedTokens ?? [],
    })
  }

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        {isAvailable ? (
          <Pressable
            onPress={() => (isListening ? stopListening() : void startListening())}
            style={[styles.micBtn, isListening && styles.micBtnActive]}
          >
            <Ionicons name={isListening ? 'stop' : 'mic'} size={18} color="#FFFFFF" />
            <Text style={styles.micBtnText}>
              {isListening
                ? isKn
                  ? `ಕೇಳುತ್ತಿದೆ (${speechLocale})... ನಿಲ್ಲಿಸಲು ಒತ್ತಿ`
                  : isHi
                    ? `सुन रहा है (${speechLocale})... रोकने के लिए टैप करें`
                    : `Listening (Offline ${speechLocale})... Tap to Stop`
                : isKn
                  ? `ಮಾತನಾಡಲು ಒತ್ತಿ (${speechLocale})`
                  : isHi
                    ? `बोलने के लिए टैप करें (${speechLocale})`
                    : `Tap to Speak (${speechLocale})`}
            </Text>
          </Pressable>
        ) : (
          <View style={styles.unavailableBanner}>
            <Text style={styles.noticeText}>
              {isKn
                ? 'APK ರೀಬಿಲ್ಡ್ ನಂತರ ನೇಟಿವ್ ಮೈಕ್ ಸಿಗುತ್ತದೆ — ಕೀಬೋರ್ಡ್ ಮೈಕ್ ಬಳಸಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.'
                : isHi
                  ? 'नेटिव माइक APK रीबिल्ड के बाद चालू होगा — कीबोर्ड माइक से बोलें या टाइप करें।'
                  : 'Native mic activates after APK rebuild — tap below to use keyboard voice or type.'}
            </Text>
          </View>
        )}
        <View style={styles.langToggle}>
          {(['en', 'kn', 'hi'] as const).map((code) => {
            const active = voiceLang === code
            return (
              <Pressable
                key={code}
                onPress={() => {
                  setVoiceLang(code)
                  if (code === 'kn' && transcript) {
                    setTranscript((prev) => toKannadaDisplayTranscript(prev))
                  } else if (code === 'hi' && transcript) {
                    setTranscript((prev) => toHindiTranscript(prev))
                  }
                }}
                style={[styles.langPill, active && styles.langPillActive]}
              >
                <Text style={[styles.langPillText, active && styles.langPillTextActive]}>
                  {code === 'en' ? 'EN' : code === 'kn' ? 'ಕನ್ನಡ' : 'हिंदी'}
                </Text>
              </Pressable>
            )
          })}
        </View>
        {onCancel && (
          <Pressable onPress={onCancel} style={styles.dismissBtn}>
            <Ionicons name="close" size={16} color="#141413" />
          </Pressable>
        )}
      </View>

      {isListening && interimTranscript ? (
        <Text style={styles.interimText}>
          "
          {voiceLang === 'kn'
            ? toKannadaDisplayTranscript(interimTranscript)
            : voiceLang === 'hi'
              ? toHindiTranscript(interimTranscript)
              : interimTranscript}
          "
        </Text>
      ) : null}

      {isAvailable && error ? <Text style={styles.noticeText}>{error}</Text> : null}

      <View style={styles.section}>
        <Text style={styles.microLabel}>
          {isKn
            ? 'ಕೇಳಿದ ಪಠ್ಯ (ತಿದ್ದುಪಡಿ ಮಾಡಿ)'
            : isHi
              ? 'सुना गया टेक्स्ट (बदलने के लिए टैप करें)'
              : 'HEARD TRANSCRIPT (TAP TO EDIT)'}
        </Text>
        <TextInput
          multiline
          autoFocus={!isAvailable}
          value={transcript}
          onChangeText={handleTranscriptEdit}
          placeholder={
            isKn
              ? 'ಉದಾ: "ರಮೇಶ್ 2 ಅಕ್ಕಿ 1 ಎಣ್ಣೆ" ಅಥವಾ "ಸುರೇಶ್ 500 ಜಮಾ"'
              : isHi
                ? 'जैसे "रमेश 2 चावल 1 तेल" या "सुरेश 500 जमा"'
                : 'e.g. "Ramesh 2 rice 1 oil" or "Suresh paid 500"'
          }
          placeholderTextColor="#78756E"
          style={styles.transcriptInput}
        />
      </View>

      {mode === 'BILL' && parsed && transcript.trim().length > 0 && (
        <View style={styles.previewBox}>
          <View style={styles.intentRow}>
            {(['CREDIT_SALE', 'CASH_PAYMENT'] as const).map((it) => {
              const active = activeIntent === it
              return (
                <Pressable
                  key={it}
                  onPress={() => setIntentOverride(it)}
                  style={[styles.intentPill, active && styles.intentPillActive]}
                >
                  <Text style={[styles.intentText, active && styles.intentTextActive]}>
                    {it === 'CREDIT_SALE'
                      ? isKn
                        ? 'ಉದ್ರಿ ಮಾರಾಟ'
                        : isHi
                          ? 'उधार बिक्री'
                          : 'Credit Sale'
                      : isKn
                        ? 'ಜಮಾ ಪಾವತಿ'
                        : isHi
                          ? 'नकद जमा'
                          : 'Cash Payment'}
                  </Text>
                </Pressable>
              )
            })}
          </View>

          <View style={styles.customerRow}>
            <Text style={styles.rowLabel}>
              {isKn ? 'ಗ್ರಾಹಕ:' : isHi ? 'ग्राहक:' : 'Customer:'}
            </Text>
            {activeCustomer ? (
              <Text style={styles.customerMatched}>{displayName(activeCustomer.name)}</Text>
            ) : (
              <Text style={styles.customerWarn}>
                {isKn
                  ? 'ಗ್ರಾಹಕರು ಸಿಗಲಿಲ್ಲ'
                  : isHi
                    ? 'कोई ग्राहक नहीं मिला'
                    : 'No customer matched'}
              </Text>
            )}
          </View>

          {parsed.customerAlternatives.length > 0 && (
            <View style={styles.altRow}>
              {parsed.customerAlternatives.map((alt) => (
                <Pressable
                  key={alt.id}
                  onPress={() => setCustomerOverride(alt)}
                  style={[
                    styles.altChip,
                    activeCustomer?.id === alt.id && styles.altChipActive,
                  ]}
                >
                  <Text style={styles.altChipText}>{displayName(alt.name)}</Text>
                </Pressable>
              ))}
            </View>
          )}

          {activeIntent === 'CREDIT_SALE' ? (
            <View style={styles.itemsList}>
              {activeItems.map((item) => {
                const overStock = item.qty > item.stockQty
                return (
                  <View key={item.productId} style={styles.itemRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemName}>{displayProduct(item.productName)}</Text>
                      <Text style={styles.itemMeta}>
                        {formatINR(item.unitPrice)} × {item.qty} ={' '}
                        {formatINR(item.unitPrice * item.qty)}
                      </Text>
                      {overStock && (
                        <Text style={styles.stockWarn}>
                          {isKn
                            ? `ಸ್ಟಾಕ್‌ನಲ್ಲಿ ${item.stockQty} ಮಾತ್ರ ಇದೆ`
                            : isHi
                              ? `स्टॉक में केवल ${item.stockQty}`
                              : `Only ${item.stockQty} in stock`}
                        </Text>
                      )}
                    </View>
                    <View style={styles.stepper}>
                      <Pressable
                        onPress={() => handleStepQty(item.productId, -1)}
                        style={styles.stepBtn}
                      >
                        <Text style={styles.stepText}>-</Text>
                      </Pressable>
                      <Text style={styles.qtyVal}>{item.qty}</Text>
                      <Pressable
                        onPress={() => handleStepQty(item.productId, 1)}
                        style={styles.stepBtn}
                      >
                        <Text style={styles.stepText}>+</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => handleRemoveItem(item.productId)}
                        style={styles.removeBtn}
                      >
                        <Text style={styles.removeText}>×</Text>
                      </Pressable>
                    </View>
                  </View>
                )
              })}
            </View>
          ) : (
            <View style={styles.cashRow}>
              <Text style={styles.rowLabel}>
                {isKn ? 'ಮೊತ್ತ (₹):' : isHi ? 'राशि (₹):' : 'Amount (₹):'}
              </Text>
              <TextInput
                keyboardType="decimal-pad"
                value={cashInput}
                onChangeText={setCashInput}
                placeholder="0.00"
                style={styles.cashInput}
              />
            </View>
          )}

          {parsed.unmatchedTokens.length > 0 && (
            <Text style={styles.unmatchedHint}>
              {isKn ? 'ತಿಳಿಯದ ಪದಗಳು: ' : isHi ? 'अनजाने शब्द: ' : 'Unrecognized words: '}
              {parsed.unmatchedTokens.join(', ')}
            </Text>
          )}
        </View>
      )}

      <View style={styles.footer}>
        <Pressable onPress={handleReRecord} style={styles.reRecordBtn}>
          <Ionicons name="refresh" size={15} color="#141413" />
          <Text style={styles.reRecordText}>
            {isKn ? 'ಮತ್ತೆ ರೆಕಾರ್ಡ್ ಮಾಡಿ' : isHi ? 'फिर से बोलें' : 'Re-Record'}
          </Text>
        </Pressable>
        <Pressable
          onPress={handleConfirm}
          disabled={!transcript.trim()}
          style={[styles.confirmBtn, !transcript.trim() && styles.confirmDisabled]}
        >
          <Text style={styles.confirmText}>
            {mode === 'ASSISTANT'
              ? isKn
                ? 'ಈಗ ಕೇಳಿ'
                : isHi
                  ? 'अभी पूछें'
                  : 'Ask Now'
              : isKn
                ? 'ದೃಢೀಕರಿಸಿ'
                : isHi
                  ? 'पक्का करें और भरें'
                  : 'Confirm & Fill'}
          </Text>
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#F7F6F2',
    borderWidth: 1,
    borderColor: '#E5E2DA',
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  micBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 8,
    backgroundColor: '#141413',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  micBtnActive: { backgroundColor: '#D9480F' },
  unavailableBanner: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  langToggle: {
    flexDirection: 'row',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E2DA',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  langPill: {
    paddingHorizontal: 9,
    minHeight: 38,
    justifyContent: 'center',
    alignItems: 'center',
  },
  langPillActive: { backgroundColor: '#141413' },
  langPillText: { fontSize: 11, fontWeight: '700', color: '#141413' },
  langPillTextActive: { color: '#FFFFFF' },
  micBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  dismissBtn: {
    width: 38,
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E2DA',
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  interimText: { fontSize: 12, fontStyle: 'italic', color: '#D9480F' },
  noticeText: { fontSize: 11, fontWeight: '600', color: '#B45309' },
  section: { gap: 4 },
  microLabel: { fontSize: 10, fontWeight: '800', color: '#6E6B64', letterSpacing: 0.6 },
  transcriptInput: {
    minHeight: 54,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E2DA',
    borderRadius: 8,
    fontSize: 13,
    color: '#141413',
  },
  previewBox: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E2DA',
    borderRadius: 8,
    padding: 10,
    gap: 8,
  },
  intentRow: { flexDirection: 'row', gap: 6 },
  intentPill: {
    flex: 1,
    minHeight: 32,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E5E2DA',
    backgroundColor: '#F7F6F2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  intentPillActive: { backgroundColor: '#141413', borderColor: '#141413' },
  intentText: { fontSize: 12, fontWeight: '700', color: '#141413' },
  intentTextActive: { color: '#FFFFFF' },
  customerRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowLabel: { fontSize: 12, fontWeight: '600', color: '#6E6B64' },
  customerMatched: { fontSize: 13, fontWeight: '700', color: '#15803D' },
  customerWarn: { fontSize: 13, fontWeight: '700', color: '#B45309' },
  altRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  altChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E5E2DA',
    backgroundColor: '#F7F6F2',
  },
  altChipActive: { borderColor: '#D9480F', backgroundColor: '#FFF5F0' },
  altChipText: { fontSize: 11, fontWeight: '600', color: '#141413' },
  itemsList: { gap: 6 },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderColor: '#F0EDE6',
  },
  itemName: { fontSize: 13, fontWeight: '700', color: '#141413' },
  itemMeta: { fontSize: 11, color: '#6E6B64', fontVariant: ['tabular-nums'] },
  stockWarn: { fontSize: 11, fontWeight: '700', color: '#B91C1C' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E5E2DA',
    backgroundColor: '#F7F6F2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepText: { fontSize: 14, fontWeight: '700', color: '#141413' },
  qtyVal: { fontSize: 12, fontWeight: '700', color: '#141413', fontVariant: ['tabular-nums'], minWidth: 20, textAlign: 'center' },
  removeBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: '#FEF2F2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeText: { fontSize: 15, fontWeight: '800', color: '#B91C1C' },
  cashRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cashInput: {
    flex: 1,
    minHeight: 38,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: '#E5E2DA',
    borderRadius: 6,
    backgroundColor: '#F7F6F2',
    fontSize: 14,
    fontWeight: '700',
    color: '#141413',
    fontVariant: ['tabular-nums'],
  },
  unmatchedHint: { fontSize: 11, fontWeight: '600', color: '#B45309' },
  footer: { flexDirection: 'row', gap: 8 },
  reRecordBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#141413',
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  reRecordText: { fontSize: 13, fontWeight: '700', color: '#141413' },
  confirmBtn: {
    flex: 1.4,
    minHeight: 40,
    borderRadius: 8,
    backgroundColor: '#D9480F',
    justifyContent: 'center',
    alignItems: 'center',
  },
  confirmDisabled: { opacity: 0.45 },
  confirmText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
})

