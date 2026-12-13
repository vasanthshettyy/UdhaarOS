import { useEffect, useMemo, useState } from 'react'
import {
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import Svg, { Rect } from 'react-native-svg'
import { useRouter } from 'expo-router'
import * as Network from 'expo-network'
import { getAppMeta } from '../db/sqlite'
import { recordCashPayment } from '../db/mutations'
import { getCustomerDetail } from '../db/queries'
import { markReminderSent, type CustomerReminderRule } from '../features/reminders/reminderRules'
import { buildUpiPaymentUri, getMerchantUpiConfig } from '../features/payments/upiConfig'
import { localizePersonName, localizeProductName } from '../i18n/hindiLocalizer'
import { localizePersonNameKn, localizeProductNameKn } from '../i18n/kannadaLocalizer'
import { useTranslation } from '../i18n/LanguageContext'
import type { AppLanguage } from '../i18n/translations'
import { checkRazorpayLinkStatus, createRazorpayPaymentLink } from '../lib/api'
import { getAuthToken, getMerchantProfile } from '../lib/authStore'
import { formatINR, formatTime } from '../lib/format'
import { buildReminderDraft } from '../lib/upiBuilder'
import { runSync } from '../sync/engine'
import type { Customer, LedgerEntry } from '../types/contract'

type DraftTone = 'ITEMIZED' | 'POLITE' | 'URGENT'

interface ReminderDraftModalProps {
  visible: boolean
  onClose: () => void
  customer: Customer | null
  recentSales: LedgerEntry[]
  rule?: CustomerReminderRule | null
}

function buildQrGrid(seed: string): boolean[][] {
  const size = 15
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false))
  let hash = 2166136261
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const inFinder = (r < 4 && c < 4) || (r < 4 && c >= size - 4) || (r >= size - 4 && c < 4)
      if (inFinder) {
        grid[r][c] = r === 0 || c === 0 || r === 3 || c === 3 || (r === 1 && c === 1)
      } else {
        hash = Math.imul(hash ^ (r * 31 + c), 16777619)
        grid[r][c] = (hash & 1) === 1
      }
    }
  }
  return grid
}

function generateDraftByTone(
  tone: DraftTone,
  shopName: string,
  customer: Customer,
  recentSales: LedgerEntry[],
  upiLink: string,
  lang: AppLanguage,
  dueDate?: string | null,
): string {
  if (lang === 'kn') {
    const knCustomerName = localizePersonNameKn(customer.name)
    const knShopName = localizePersonNameKn(shopName)
    const latest = recentSales.find((e) => e.type === 'CREDIT_SALE')
    const itemLines = recentSales
      .filter((e) => e.type === 'CREDIT_SALE')
      .slice(0, 3)
      .map((e) => {
        const itemsText =
          e.items.length > 0
            ? e.items.map((i) => `${localizeProductNameKn(i.productName)} × ${i.qty}`).join(', ')
            : e.note || 'ಉದ್ರಿ ಬಿಲ್'
        return `• ${formatTime(e.createdAt)}: ${itemsText} (${formatINR(e.amount)})`
      })

    if (tone === 'ITEMIZED') {
      return [
        `ನಮಸ್ಕಾರ ${knCustomerName} ಅವರೇ,`,
        `${knShopName} ಅಂಗಡಿಯಿಂದ ನಿಮ್ಮ ಉದ್ರಿ ಖಾತೆಯ ವಿವರ:`,
        ...(itemLines.length > 0 ? itemLines : []),
        `ಒಟ್ಟು ಬಾಕಿ ಮೊತ್ತ: ${formatINR(customer.balance)}`,
        ...(dueDate ? [`ನಿಗದಿತ ದಿನಾಂಕ: ${dueDate}`] : []),
        `UPI ಮೂಲಕ ಪಾವತಿಸಿ: ${upiLink}`,
        'ಧನ್ಯವಾದಗಳು!',
      ].join('\n')
    }
    if (tone === 'POLITE') {
      return [
        `ನಮಸ್ಕಾರ ${knCustomerName} ಅವರೇ,`,
        `${knShopName} ಅಂಗಡಿಯಲ್ಲಿ ನಿಮ್ಮ ${formatINR(customer.balance)} ಉದ್ರಿ ಬಾಕಿ ಇದೆ.`,
        ...(dueDate ? [`ದಿನಾಂಕ: ${dueDate}`] : []),
        `ದಯವಿಟ್ಟು ಅನುಕೂಲವಾದಾಗ UPI ಮೂಲಕ ಪಾವತಿಸಿ: ${upiLink}`,
        'ಧನ್ಯವಾದಗಳು!',
      ].join('\n')
    }
    return [
      `${knShopName} ಅಂಗಡಿಯಿಂದ ತುರ್ತು ಜ್ಞಾಪನೆ:`,
      `${knCustomerName} ಅವರೇ, ನಿಮ್ಮ ${formatINR(customer.balance)} ಉದ್ರಿ ಬಾಕಿ ಇದೆ${dueDate ? ` (${dueDate})` : ''}.`,
      ...(latest ? [`ಕೊನೆಯ ಖರೀದಿ: ${formatTime(latest.createdAt)} (${formatINR(latest.amount)})`] : []),
      `ದಯವಿಟ್ಟು ಇಂದೇ UPI ಮೂಲಕ ಜಮಾ ಮಾಡಿ: ${upiLink}`,
    ].join('\n')
  }

  if (lang === 'hi') {
    const hiCustomerName = localizePersonName(customer.name, lang)
    const hiShopName = localizePersonName(shopName, lang)
    const latest = recentSales.find((e) => e.type === 'CREDIT_SALE')
    const itemLines = recentSales
      .filter((e) => e.type === 'CREDIT_SALE')
      .slice(0, 3)
      .map((e) => {
        const itemsText =
          e.items.length > 0
            ? e.items.map((i) => `${localizeProductName(i.productName, lang)} × ${i.qty}`).join(', ')
            : e.note || 'उधार बिल'
        return `• ${formatTime(e.createdAt)}: ${itemsText} (${formatINR(e.amount)})`
      })

    if (tone === 'ITEMIZED') {
      return [
        `नमस्ते ${hiCustomerName} जी,`,
        `${hiShopName} से आपके उधार खाते का विवरण:`,
        ...(itemLines.length > 0 ? itemLines : []),
        `कुल बाकी राशि: ${formatINR(customer.balance)}`,
        ...(dueDate ? [`नियत तारीख: ${dueDate}`] : []),
        `UPI से भुगतान करें: ${upiLink}`,
        'धन्यवाद!',
      ].join('\n')
    }
    if (tone === 'POLITE') {
      return [
        `नमस्ते ${hiCustomerName} जी,`,
        `${hiShopName} से विनम्र निवेदन है कि आपका ${formatINR(customer.balance)} का उधार बाकी है।`,
        ...(dueDate ? [`तारीख: ${dueDate}`] : []),
        `कृपया सुविधा अनुसार UPI से भुगतान करें: ${upiLink}`,
        'धन्यवाद!',
      ].join('\n')
    }
    return [
      `${hiShopName} से आवश्यक सूचना:`,
      `${hiCustomerName} जी, आपका ${formatINR(customer.balance)} का उधार भुगतान बाकी है${dueDate ? ` (${dueDate})` : ''}।`,
      ...(latest ? [`पिछली खरीद: ${formatTime(latest.createdAt)} (${formatINR(latest.amount)})`] : []),
      `कृपया आज ही UPI से जमा करें: ${upiLink}`,
    ].join('\n')
  }

  if (tone === 'ITEMIZED') {
    const base = buildReminderDraft({ shopName, customer, recentSales, upiLink })
    return dueDate ? `${base}\nDue date: ${dueDate}` : base
  }
  if (tone === 'POLITE') {
    return [
      `Namaste ${customer.name},`,
      `Gentle reminder from ${shopName} for your pending khata balance of ${formatINR(customer.balance)}.`,
      ...(dueDate ? [`Scheduled date: ${dueDate}`] : []),
      `Pay anytime via UPI: ${upiLink}`,
      'Thank you!',
    ].join('\n')
  }
  const latest = recentSales.find((e) => e.type === 'CREDIT_SALE')
  return [
    `Reminder from ${shopName}:`,
    `${customer.name}, your udhaar balance of ${formatINR(customer.balance)} is due${dueDate ? ` (${dueDate})` : ''}.`,
    ...(latest ? [`Last purchase: ${formatTime(latest.createdAt)} (${formatINR(latest.amount)})`] : []),
    `Please clear via UPI: ${upiLink}`,
  ].join('\n')
}

export default function ReminderDraftModal({
  visible,
  onClose,
  customer,
  recentSales,
  rule,
}: ReminderDraftModalProps) {
  const router = useRouter()
  const { lang, t, displayName } = useTranslation()
  const profile = getMerchantProfile()
  const [shopName, setShopName] = useState(profile?.shopName || 'Shree Ganesh Kirana')
  const [upiId, setUpiId] = useState(profile?.upiId || 'ganeshkirana@upi')
  const [qrImageUri, setQrImageUri] = useState<string | undefined>(undefined)
  const [razorpayUrl, setRazorpayUrl] = useState<string | null>(null)
  const [razorpayLinkId, setRazorpayLinkId] = useState<string | null>(null)
  const [paymentMode, setPaymentMode] = useState<'UPI' | 'RAZORPAY'>('UPI')
  const [checkingPaid, setCheckingPaid] = useState(false)
  const [isPaid, setIsPaid] = useState(false)
  const [paidStatusMsg, setPaidStatusMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!visible) return
    let active = true
    setRazorpayUrl(null)
    setRazorpayLinkId(null)
    setPaymentMode('UPI')
    setIsPaid(false)
    setPaidStatusMsg(null)

    void getMerchantUpiConfig().then((cfg) => {
      if (!active) return
      setUpiId(cfg.upiId)
      setShopName(cfg.payeeName)
      setQrImageUri(cfg.qrImageUri)
    })

    if (customer && customer.balance > 0 && getAuthToken()) {
      void Promise.all([
        Network.getNetworkStateAsync(),
        getAppMeta<boolean>('simulateOffline'),
      ]).then(async ([net, simOffline]) => {
        if (!active || net.isConnected === false || simOffline === true) return
        try {
          const res = await createRazorpayPaymentLink({
            customerId: customer.id,
            customerName: customer.name,
            customerPhone: customer.phone,
            amount: customer.balance,
          })
          if (active && res.shortUrl) {
            setRazorpayUrl(res.shortUrl)
            setRazorpayLinkId(res.linkId)
            setPaymentMode('RAZORPAY')
          }
        } catch {}
      })
    }

    return () => {
      active = false
    }
  }, [visible, customer])

  const [tone, setTone] = useState<DraftTone>('ITEMIZED')
  const [draft, setDraft] = useState('')

  const upiLink = useMemo(() => {
    if (!customer) return 'upi://pay'
    return buildUpiPaymentUri({
      upiId,
      payeeName: shopName,
      amount: Math.max(0, customer.balance),
      note: `UdhaarOS-${customer.name.trim()}`,
    })
  }, [upiId, shopName, customer])

  const activePayLink = paymentMode === 'RAZORPAY' && razorpayUrl ? razorpayUrl : upiLink

  useEffect(() => {
    if (!visible || !customer) return
    setDraft(
      generateDraftByTone(tone, shopName, customer, recentSales, activePayLink, lang, rule?.nextDueDate),
    )
  }, [visible, tone, shopName, customer, recentSales, activePayLink, lang, rule?.nextDueDate])

  const qrGrid = useMemo(() => buildQrGrid(activePayLink), [activePayLink])

  const syncPaidState = async (linkId: string): Promise<boolean> => {
    if (!customer) return false
    const res = await checkRazorpayLinkStatus(linkId)
    if (!res.paid) return false
    await runSync().catch(() => undefined)
    const detail = await getCustomerDetail(customer.id)
    if (detail.customer && detail.customer.balance > 0) {
      await recordCashPayment({
        customerId: customer.id,
        amount: res.amount ?? detail.customer.balance,
        note: 'Razorpay Test Link Paid',
      })
    }
    setIsPaid(true)
    setPaidStatusMsg('PAID ✓')
    return true
  }

  useEffect(() => {
    if (!visible || !razorpayLinkId || isPaid || !customer) return
    const timer = setInterval(() => {
      void syncPaidState(razorpayLinkId).catch(() => undefined)
    }, 12000)
    return () => clearInterval(timer)
  }, [visible, razorpayLinkId, isPaid, customer])

  if (!customer) return null

  const cleanPhone = customer.phone.replace(/\D/g, '').slice(-10)

  const handleSendWhatsApp = async () => {
    await markReminderSent(customer, 'WHATSAPP', { message: draft, upiId })
    const url = `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(draft)}`
    await Linking.openURL(url)
    onClose()
  }

  const handleSendSms = async () => {
    await markReminderSent(customer, 'SMS', { message: draft, upiId })
    await Linking.openURL(`sms:${cleanPhone}?body=${encodeURIComponent(draft)}`)
    onClose()
  }

  const handleShareQr = async () => {
    await markReminderSent(customer, 'SHARE', { message: draft, upiId })
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=320x320&data=${encodeURIComponent(activePayLink)}`
    await Share.share({
      message: `${draft}\n\nScan QR to pay: ${qrUrl}`,
      ...(qrImageUri ? { url: qrImageUri } : {}),
    })
  }

  const handleCheckPaid = async () => {
    if (checkingPaid) return
    setCheckingPaid(true)
    setPaidStatusMsg(null)
    try {
      if (razorpayLinkId) {
        const paid = await syncPaidState(razorpayLinkId)
        if (!paid) setPaidStatusMsg('Awaiting payment')
      } else {
        await runSync()
        setPaidStatusMsg(customer.balance <= 0 ? 'PAID ✓' : 'Awaiting payment')
      }
    } catch {
      setPaidStatusMsg('Offline — cannot check right now')
    } finally {
      setCheckingPaid(false)
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title} numberOfLines={1}>
            {t('reminder.header', { name: displayName(customer.name) })}
          </Text>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeText}>{t('reminder.close').toUpperCase()}</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          <View style={styles.qrCard}>
            <View style={styles.qrWrap}>
              {qrImageUri ? (
                <Image
                  source={{ uri: qrImageUri }}
                  style={{ width: 112, height: 112 }}
                  resizeMode="contain"
                />
              ) : (
                <Svg width={112} height={112} viewBox="0 0 15 15">
                  {qrGrid.map((row, r) =>
                    row.map((filled, c) =>
                      filled ? (
                        <Rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#4A5A8A" />
                      ) : null,
                    ),
                  )}
                </Svg>
              )}
            </View>
            <View style={styles.qrMeta}>
              <Text style={styles.metaLabel}>{t('reminder.pendingBalance')}</Text>
              <Text style={[styles.balance, isPaid && { color: '#15803D' }]}>
                {formatINR(isPaid ? 0 : customer.balance)}
              </Text>
              <Text style={styles.phone}>{customer.phone}</Text>
              <View style={styles.upiBadgeRow}>
                <Text style={styles.upiBadgeText} numberOfLines={1}>
                  {paymentMode === 'RAZORPAY' && razorpayUrl ? 'Razorpay Test Link' : `UPI: ${upiId}`}
                </Text>
                {razorpayUrl && (
                  <Pressable
                    onPress={() => setPaymentMode((m) => (m === 'RAZORPAY' ? 'UPI' : 'RAZORPAY'))}
                  >
                    <Text style={styles.upiChangeLink}>
                      {paymentMode === 'RAZORPAY' ? 'Use Offline UPI QR' : 'Use Razorpay Link'}
                    </Text>
                  </Pressable>
                )}
                {(!upiId || upiId === 'ganeshkirana@upi') && paymentMode === 'UPI' && (
                  <Pressable
                    onPress={() => {
                      onClose()
                      router.push('/(tabs)/settings' as never)
                    }}
                  >
                    <Text style={styles.upiChangeLink}>Change in Settings</Text>
                  </Pressable>
                )}
              </View>
              <View style={styles.upiBadgeRow}>
                <Pressable onPress={() => void handleCheckPaid()} disabled={checkingPaid}>
                  <Text style={styles.upiChangeLink}>
                    {checkingPaid ? 'Checking...' : 'Check Paid Status'}
                  </Text>
                </Pressable>
                {paidStatusMsg ? (
                  <Text style={styles.upiBadgeText}>{paidStatusMsg}</Text>
                ) : null}
              </View>
              {rule && (
                <Text style={styles.ruleTag}>
                  {rule.frequency === 'ONCE'
                    ? t('customers.once')
                    : rule.frequency === 'WEEKLY'
                      ? t('customers.weekly')
                      : t('customers.monthly')}{' '}
                  • {rule.nextDueDate}
                </Text>
              )}
            </View>
          </View>

          <View style={styles.toneRow}>
            {(['ITEMIZED', 'POLITE', 'URGENT'] as DraftTone[]).map((toneKey) => {
              const active = tone === toneKey
              return (
                <Pressable
                  key={toneKey}
                  onPress={() => setTone(toneKey)}
                  style={[styles.toneChip, active && styles.toneChipActive]}
                >
                  <Text style={[styles.toneText, active && styles.toneTextActive]}>
                    {toneKey === 'ITEMIZED' ? t('reminder.itemized') : toneKey === 'POLITE' ? t('reminder.polite') : t('reminder.urgent')}
                  </Text>
                </Pressable>
              )
            })}
          </View>

          <Text style={styles.metaLabel}>{t('reminder.editableDraft')}</Text>
          <TextInput
            multiline
            value={draft}
            onChangeText={setDraft}
            style={styles.textarea}
          />

          <View style={styles.actions}>
            <Pressable onPress={() => void handleSendWhatsApp()} style={styles.primaryBtn}>
              <Text style={styles.primaryText}>{t('reminder.sendWhatsApp')}</Text>
            </Pressable>
            <Pressable onPress={() => void handleSendSms()} style={styles.smsBtn}>
              <Text style={styles.smsText}>{t('reminder.sendSms')}</Text>
            </Pressable>
            <Pressable onPress={() => void handleShareQr()} style={styles.smsBtn}>
              <Text style={styles.smsText}>Share QR</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  upiBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  upiBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4A5A8A',
    backgroundColor: '#ECEEF5',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  upiChangeLink: {
    fontSize: 11,
    fontWeight: '700',
    color: '#D9480F',
    textDecorationLine: 'underline',
  },
  container: { flex: 1, backgroundColor: '#F5F5F7', paddingTop: 44 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#DEDEE3',
  },
  title: { fontSize: 16, fontWeight: '700', color: '#4A5A8A', flex: 1, paddingRight: 8 },
  closeBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 6,
  },
  closeText: { fontSize: 12, fontWeight: '600', color: '#4A5A8A' },
  body: { padding: 16, gap: 12 },
  qrCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 6,
  },
  qrWrap: { padding: 6, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DEDEE3' },
  qrMeta: { flex: 1, gap: 4 },
  metaLabel: { fontSize: 11, fontWeight: '700', color: '#62626A', letterSpacing: 1 },
  balance: { fontSize: 22, fontWeight: '700', color: '#4A5A8A', fontVariant: ['tabular-nums'] },
  phone: { fontSize: 13, color: '#62626A' },
  ruleTag: { fontSize: 11, fontWeight: '700', color: '#4A5A8A', fontVariant: ['tabular-nums'] },
  toneRow: { flexDirection: 'row', gap: 8 },
  toneChip: {
    flex: 1,
    minHeight: 38,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toneChipActive: { backgroundColor: '#4A5A8A', borderColor: '#4A5A8A' },
  toneText: { fontSize: 12, fontWeight: '600', color: '#4A5A8A' },
  toneTextActive: { color: '#F5F5F7' },
  textarea: {
    minHeight: 150,
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 6,
    fontSize: 13,
    color: '#4A5A8A',
    textAlignVertical: 'top',
  },
  actions: { gap: 10, marginTop: 4 },
  primaryBtn: {
    minHeight: 48,
    backgroundColor: '#4A5A8A',
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  smsBtn: {
    minHeight: 48,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#4A5A8A',
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  smsText: { fontSize: 13, fontWeight: '700', color: '#4A5A8A' },
})
