import { useEffect, useMemo, useState } from 'react'
import {
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import Svg, { Rect } from 'react-native-svg'
import { markReminderSent, type CustomerReminderRule } from '../features/reminders/reminderRules'
import { getMerchantProfile } from '../lib/authStore'
import { formatINR, formatTime, maskPhone } from '../lib/format'
import { buildReminderDraft, buildUpiDeepLink } from '../lib/upiBuilder'
import type { Customer, LedgerEntry } from '../types/contract'

type DraftTone = 'ITEMIZED' | 'POLITE' | 'URGENT'

interface ReminderDraftModalProps {
  visible: boolean
  onClose: () => void
  customer: Customer | null
  recentSales: LedgerEntry[]
  rule?: CustomerReminderRule | null
  maskPii?: boolean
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
  dueDate?: string | null,
): string {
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
  maskPii = false,
}: ReminderDraftModalProps) {
  const profile = getMerchantProfile()
  const shopName = profile?.shopName || 'Shree Ganesh Kirana'
  const upiId = profile?.upiId || 'ganeshkirana@upi'

  const [tone, setTone] = useState<DraftTone>('ITEMIZED')
  const [draft, setDraft] = useState('')

  const upiLink = useMemo(() => {
    if (!customer) return 'upi://pay'
    return buildUpiDeepLink({
      upiId,
      shopName,
      amount: Math.max(0, customer.balance),
      customerName: customer.name,
    })
  }, [upiId, shopName, customer])

  useEffect(() => {
    if (!visible || !customer) return
    setDraft(
      generateDraftByTone(tone, shopName, customer, recentSales, upiLink, rule?.nextDueDate),
    )
  }, [visible, tone, shopName, customer, recentSales, upiLink, rule?.nextDueDate])

  const qrGrid = useMemo(() => buildQrGrid(upiLink), [upiLink])

  if (!customer) return null

  const cleanPhone = customer.phone.replace(/\D/g, '').slice(-10)

  const handleSendWhatsApp = async () => {
    await markReminderSent(customer, 'WHATSAPP')
    const url = `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(draft)}`
    await Linking.openURL(url)
    onClose()
  }

  const handleSendSms = async () => {
    await markReminderSent(customer, 'SMS')
    await Linking.openURL(`sms:${cleanPhone}?body=${encodeURIComponent(draft)}`)
    onClose()
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title} numberOfLines={1}>
            Reminder • {customer.name}
          </Text>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeText}>CLOSE</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          <View style={styles.qrCard}>
            <View style={styles.qrWrap}>
              <Svg width={112} height={112} viewBox="0 0 15 15">
                {qrGrid.map((row, r) =>
                  row.map((filled, c) =>
                    filled ? (
                      <Rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#4A5A8A" />
                    ) : null,
                  ),
                )}
              </Svg>
            </View>
            <View style={styles.qrMeta}>
              <Text style={styles.metaLabel}>PENDING BALANCE</Text>
              <Text style={styles.balance}>{formatINR(customer.balance)}</Text>
              <Text style={styles.phone}>{maskPhone(customer.phone, maskPii)}</Text>
              {rule && (
                <Text style={styles.ruleTag}>
                  {rule.frequency} • {rule.nextDueDate}
                </Text>
              )}
            </View>
          </View>

          <View style={styles.toneRow}>
            {(['ITEMIZED', 'POLITE', 'URGENT'] as DraftTone[]).map((t) => {
              const active = tone === t
              return (
                <Pressable
                  key={t}
                  onPress={() => setTone(t)}
                  style={[styles.toneChip, active && styles.toneChipActive]}
                >
                  <Text style={[styles.toneText, active && styles.toneTextActive]}>
                    {t === 'ITEMIZED' ? 'Itemized' : t === 'POLITE' ? 'Polite' : 'Urgent'}
                  </Text>
                </Pressable>
              )
            })}
          </View>

          <Text style={styles.metaLabel}>EDITABLE MESSAGE DRAFT</Text>
          <TextInput
            multiline
            value={draft}
            onChangeText={setDraft}
            style={styles.textarea}
          />

          <View style={styles.actions}>
            <Pressable onPress={() => void handleSendWhatsApp()} style={styles.primaryBtn}>
              <Text style={styles.primaryText}>SEND VIA WHATSAPP</Text>
            </Pressable>
            <Pressable onPress={() => void handleSendSms()} style={styles.smsBtn}>
              <Text style={styles.smsText}>SEND VIA SMS</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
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
