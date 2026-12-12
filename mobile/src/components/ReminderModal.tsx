import { useEffect, useMemo, useState } from 'react'
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import Svg, { Rect } from 'react-native-svg'
import { getMerchantProfile } from '../lib/authStore'
import { formatINR } from '../lib/format'
import { buildReminderDraft, buildUpiDeepLink, buildWhatsAppShareUrl } from '../lib/upiBuilder'
import type { Customer, LedgerEntry } from '../types/contract'

interface ReminderModalProps {
  visible: boolean
  onClose: () => void
  customer: Customer
  recentSales: LedgerEntry[]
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

export default function ReminderModal({
  visible,
  onClose,
  customer,
  recentSales,
}: ReminderModalProps) {
  const profile = getMerchantProfile()
  const shopName = profile?.shopName || 'Shree Ganesh Kirana'
  const upiId = profile?.upiId || 'ganeshkirana@upi'

  const upiLink = useMemo(
    () =>
      buildUpiDeepLink({
        upiId,
        shopName,
        amount: Math.max(0, customer.balance),
        customerName: customer.name,
      }),
    [upiId, shopName, customer],
  )

  const [draft, setDraft] = useState('')

  useEffect(() => {
    if (visible) {
      setDraft(buildReminderDraft({ shopName, customer, recentSales, upiLink }))
    }
  }, [visible, shopName, customer, recentSales, upiLink])

  const qrGrid = useMemo(() => buildQrGrid(upiLink), [upiLink])
  const cleanPhone = customer.phone.replace(/\D/g, '').slice(-10)

  const handleSendWhatsApp = async () => {
    const appUrl = `whatsapp://send?phone=91${cleanPhone}&text=${encodeURIComponent(draft)}`
    try {
      const supported = await Linking.canOpenURL(appUrl)
      if (supported) {
        await Linking.openURL(appUrl)
        return
      }
    } catch {
      // fallback below
    }
    await Linking.openURL(buildWhatsAppShareUrl(customer.phone, draft))
  }

  const handleSendSms = async () => {
    await Linking.openURL(`sms:${cleanPhone}?body=${encodeURIComponent(draft)}`)
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Itemized Reminder • {customer.name}</Text>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeText}>CLOSE</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          <View style={styles.qrCard}>
            <View style={styles.qrWrap}>
              <Svg width={120} height={120} viewBox="0 0 15 15">
                {qrGrid.map((row, r) =>
                  row.map((filled, c) =>
                    filled ? (
                      <Rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#141413" />
                    ) : null,
                  ),
                )}
              </Svg>
            </View>
            <View style={styles.qrMeta}>
              <Text style={styles.metaLabel}>OUTSTANDING</Text>
              <Text style={styles.balance}>{formatINR(customer.balance)}</Text>
              <Text style={styles.phone}>{customer.phone}</Text>
            </View>
          </View>

          <Text style={styles.metaLabel}>EDITABLE ITEMIZED DRAFT</Text>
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
            <Pressable onPress={() => void Linking.openURL(upiLink)} style={styles.secondaryBtn}>
              <Text style={styles.secondaryText}>OPEN UPI LINK</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F6F2', paddingTop: 44 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#E5E2DA',
  },
  title: { fontSize: 16, fontWeight: '700', color: '#141413', flex: 1, paddingRight: 8 },
  closeBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E5E2DA',
    borderRadius: 6,
  },
  closeText: { fontSize: 12, fontWeight: '600', color: '#141413' },
  body: { padding: 16, gap: 12 },
  qrCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E2DA',
    borderRadius: 6,
  },
  qrWrap: { padding: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E2DA' },
  qrMeta: { flex: 1, gap: 4 },
  metaLabel: { fontSize: 11, fontWeight: '700', color: '#6B675E', letterSpacing: 1 },
  balance: { fontSize: 22, fontWeight: '700', color: '#141413', fontVariant: ['tabular-nums'] },
  phone: { fontSize: 13, color: '#6B675E' },
  textarea: {
    minHeight: 150,
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E2DA',
    borderRadius: 6,
    fontSize: 13,
    color: '#141413',
    textAlignVertical: 'top',
  },
  actions: { gap: 10, marginTop: 8 },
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
    borderColor: '#141413',
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  smsText: { fontSize: 13, fontWeight: '700', color: '#141413' },
  secondaryBtn: {
    minHeight: 48,
    backgroundColor: '#141413',
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryText: { fontSize: 13, fontWeight: '700', color: '#F7F6F2' },
})
