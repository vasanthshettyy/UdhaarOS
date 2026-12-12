import { useEffect, useMemo, useState } from 'react'
import {
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import Svg, { Rect } from 'react-native-svg'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  getDefaultUpiProfile,
  getUpiProfiles,
  saveUpiProfile,
  setDefaultUpiProfile,
  type MerchantUpiProfile,
} from '../features/upi/upiProfiles'
import { getMerchantProfile } from '../lib/authStore'
import { formatINR } from '../lib/format'

interface MerchantQrModalProps {
  visible: boolean
  onClose: () => void
}

function buildQrGrid(seed: string): boolean[][] {
  const size = 17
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

export default function MerchantQrModal({ visible, onClose }: MerchantQrModalProps) {
  const insets = useSafeAreaInsets()
  const profile = getMerchantProfile()
  const shopName = profile?.shopName || 'Shree Ganesh Kirana'

  const [profiles, setProfiles] = useState<MerchantUpiProfile[]>([])
  const [activeProfileId, setActiveProfileId] = useState<string>('')
  const [upiId, setUpiId] = useState(profile?.upiId || 'ganeshkirana@upi')
  const [editingUpi, setEditingUpi] = useState(false)
  const [upiInput, setUpiInput] = useState('')
  const [labelInput, setLabelInput] = useState('')
  const [amount, setAmount] = useState('')
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!visible) return
    setStatusMsg(null)
    void Promise.all([getUpiProfiles(), getDefaultUpiProfile()]).then(([list, def]) => {
      setProfiles(list)
      setActiveProfileId(def.id)
      setUpiId(def.upiId)
      setUpiInput(def.upiId)
      setLabelInput(def.label)
    })
  }, [visible])

  const upiUri = useMemo(() => {
    const numAmt = Number(amount)
    const params = new URLSearchParams({
      pa: upiId.trim() || 'ganeshkirana@upi',
      pn: shopName,
      cu: 'INR',
      tn: `Pay ${shopName}`,
    })
    if (!Number.isNaN(numAmt) && numAmt > 0) {
      params.set('am', numAmt.toFixed(2))
    }
    return `upi://pay?${params.toString()}`
  }, [upiId, shopName, amount])

  const qrGrid = useMemo(() => buildQrGrid(upiUri), [upiUri])

  const handleSaveUpi = async () => {
    const cleaned = upiInput.trim()
    if (!cleaned || !cleaned.includes('@')) {
      setStatusMsg('Enter a valid UPI ID (e.g. shop@upi).')
      return
    }
    const nextList = await saveUpiProfile({
      id: activeProfileId || undefined,
      label: labelInput.trim() || 'Shop UPI',
      upiId: cleaned,
      setAsDefault: true,
    })
    setProfiles(nextList)
    setUpiId(cleaned)
    setEditingUpi(false)
    setStatusMsg('Default UPI ID saved.')
  }

  const handleSelectProfile = async (item: MerchantUpiProfile) => {
    setActiveProfileId(item.id)
    setUpiId(item.upiId)
    setUpiInput(item.upiId)
    setLabelInput(item.label)
    const nextList = await setDefaultUpiProfile(item.id)
    setProfiles(nextList)
  }

  const handleOpenUpiApp = async () => {
    setStatusMsg(null)
    const canOpen = await Linking.canOpenURL(upiUri).catch(() => false)
    if (canOpen) {
      await Linking.openURL(upiUri)
    } else {
      setStatusMsg('No UPI app found on this device.')
    }
  }

  const handleShareQrLink = async () => {
    const numAmt = Number(amount)
    const amtText = !Number.isNaN(numAmt) && numAmt > 0 ? ` (${formatINR(numAmt)})` : ''
    const msg = `Pay ${shopName}${amtText} via UPI:\nUPI ID: ${upiId}\n${upiUri}`
    await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(msg)}`)
  }

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0]
  const showUploadedQr = Boolean(activeProfile?.qrImageUri) && !(Number(amount) > 0)

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { paddingTop: Math.max(insets.top, 14) }]}>
        <View style={styles.header}>
          <Text style={styles.title}>Shop Payment QR</Text>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={18} color="#1D1D1F" />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={[styles.body, { paddingBottom: Math.max(insets.bottom, 24) }]}>
          <View style={styles.qrCard}>
            <Text style={styles.shopTitle}>{shopName}</Text>
            <View style={styles.qrWrap}>
              {showUploadedQr && activeProfile?.qrImageUri ? (
                <Image
                  source={{ uri: activeProfile.qrImageUri }}
                  style={styles.uploadedQr}
                  resizeMode="contain"
                />
              ) : (
                <Svg width={180} height={180} viewBox="0 0 17 17">
                  {qrGrid.map((row, r) =>
                    row.map((filled, c) =>
                      filled ? (
                        <Rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#1D1D1F" />
                      ) : null,
                    ),
                  )}
                </Svg>
              )}
            </View>

            {profiles.length > 1 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.profileChips}>
                {profiles.map((item) => {
                  const active = item.id === activeProfileId
                  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0]
  const showUploadedQr = Boolean(activeProfile?.qrImageUri) && !(Number(amount) > 0)

  return (
                    <Pressable
                      key={item.id}
                      onPress={() => void handleSelectProfile(item)}
                      style={[styles.profileChip, active && styles.profileChipActive]}
                    >
                      <Text style={[styles.profileChipText, active && styles.profileChipTextActive]}>
                        {item.label}
                      </Text>
                    </Pressable>
                  )
                })}
              </ScrollView>
            )}

            <View style={styles.upiRow}>
              <Text style={styles.upiText}>{upiId}</Text>
              <Pressable onPress={() => setEditingUpi((prev) => !prev)} style={styles.editUpiBtn}>
                <Text style={styles.editUpiText}>{editingUpi ? 'Cancel' : 'Edit UPI ID'}</Text>
              </Pressable>
            </View>

            {editingUpi && (
              <View style={styles.editBox}>
                <TextInput
                  value={labelInput}
                  onChangeText={setLabelInput}
                  placeholder="Label (e.g. GPay / Counter)"
                  placeholderTextColor="#78756E"
                  style={styles.input}
                />
                <TextInput
                  value={upiInput}
                  onChangeText={setUpiInput}
                  placeholder="yourshop@upi"
                  placeholderTextColor="#78756E"
                  autoCapitalize="none"
                  style={styles.input}
                />
                <Pressable onPress={() => void handleSaveUpi()} style={styles.saveUpiBtn}>
                  <Text style={styles.saveUpiText}>Save as Default UPI</Text>
                </Pressable>
              </View>
            )}
          </View>

          <View style={styles.amountCard}>
            <Text style={styles.label}>Optional Amount (₹)</Text>
            <TextInput
              keyboardType="decimal-pad"
              value={amount}
              onChangeText={setAmount}
              placeholder="Leave blank for any amount"
              placeholderTextColor="#78756E"
              style={styles.input}
            />
          </View>

          {statusMsg ? <Text style={styles.statusMsg}>{statusMsg}</Text> : null}

          <Pressable onPress={() => void handleOpenUpiApp()} style={styles.primaryBtn}>
            <Ionicons name="open-outline" size={18} color="#FFFFFF" />
            <Text style={styles.primaryText}>Open UPI App to Pay</Text>
          </Pressable>

          <Pressable onPress={() => void handleShareQrLink()} style={styles.secondaryBtn}>
            <Ionicons name="share-social-outline" size={18} color="#4A5A8A" />
            <Text style={styles.secondaryText}>Share UPI Link on WhatsApp</Text>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F7' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#DEDEE3',
  },
  title: { fontSize: 18, fontWeight: '700', color: '#1D1D1F' },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F5F5F7',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    justifyContent: 'center',
    alignItems: 'center',
  },
  body: { padding: 16, gap: 14 },
  qrCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 12,
    padding: 20,
    alignItems: 'center',
    gap: 14,
  },
  shopTitle: { fontSize: 17, fontWeight: '700', color: '#1D1D1F' },
  qrWrap: {
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 10,
  },
  upiRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  upiText: { fontSize: 14, fontWeight: '700', color: '#4A5A8A' },
  editUpiBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#F5F5F7',
  },
  editUpiText: { fontSize: 11, fontWeight: '700', color: '#1D1D1F' },
  editBox: { width: '100%', gap: 8 },
  amountCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  label: { fontSize: 12, fontWeight: '700', color: '#62626A' },
  input: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 8,
    backgroundColor: '#F5F5F7',
    fontSize: 14,
    color: '#1D1D1F',
  },
  saveUpiBtn: {
    minHeight: 40,
    borderRadius: 8,
    backgroundColor: '#4A5A8A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveUpiText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  statusMsg: { fontSize: 13, fontWeight: '600', color: '#4A5A8A', textAlign: 'center' },
  primaryBtn: {
    minHeight: 48,
    borderRadius: 10,
    backgroundColor: '#4A5A8A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  secondaryBtn: {
    minHeight: 46,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#4A5A8A',
    backgroundColor: '#ECEEF5',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryText: { fontSize: 14, fontWeight: '700', color: '#4A5A8A' },
  profileChips: { gap: 8, paddingVertical: 2 },
  profileChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#F5F5F7',
  },
  profileChipActive: { backgroundColor: '#4A5A8A', borderColor: '#4A5A8A' },
  profileChipText: { fontSize: 12, fontWeight: '600', color: '#1D1D1F' },
  profileChipTextActive: { color: '#FFFFFF' },
  uploadedQr: { width: 180, height: 180 },
})

