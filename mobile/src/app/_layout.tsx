import { useEffect, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import * as Network from 'expo-network'
import { Stack } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import ConflictModal from '@/components/ConflictModal'
import QuickBillModal from '@/components/QuickBillModal'
import { getDashboardStats, useDbTick } from '@/db/queries'
import { getAppMeta, initDb, setAppMeta } from '@/db/sqlite'
import { LanguageProvider } from '@/i18n/LanguageContext'
import { getMerchantProfile, hydrateAuthSession } from '@/lib/authStore'
import { runSync } from '@/sync/engine'

void SplashScreen.preventAutoHideAsync()

export default function RootLayout() {
  const insets = useSafeAreaInsets()
  const tick = useDbTick()
  const [ready, setReady] = useState(false)
  const [isOnline, setIsOnline] = useState(true)
  const [isSyncing, setIsSyncing] = useState(false)
  const [pendingCount, setPendingCount] = useState(0)
  const [conflictCount, setConflictCount] = useState(0)
  const [conflictsOpen, setConflictsOpen] = useState(false)
  const [quickBillOpen, setQuickBillOpen] = useState(false)
  const [shopName, setShopName] = useState('Udhaar OS')
  const prevOnlineRef = useRef<boolean | null>(null)

  useEffect(() => {
    let active = true

    const boot = async () => {
      await initDb()
      await setAppMeta('simulateOffline', false)
      await hydrateAuthSession()
      const net = await Network.getNetworkStateAsync()
      const profile = getMerchantProfile()
      if (active) {
        if (profile?.shopName) setShopName(profile.shopName)
        const initialOnline = net.isConnected !== false
        prevOnlineRef.current = initialOnline
        setIsOnline(initialOnline)
        setReady(true)
        await SplashScreen.hideAsync()
      }
    }

    void boot()

    const subscription = Network.addNetworkStateListener((state) => {
      const connected = state.isConnected !== false
      void getAppMeta<boolean>('simulateOffline').then((sim) => {
        const onlineNow = connected && sim !== true
        const wasOffline = prevOnlineRef.current === false
        prevOnlineRef.current = onlineNow
        setIsOnline(onlineNow)
        if (onlineNow && wasOffline) {
          setIsSyncing(true)
          void runSync().catch(() => undefined).finally(() => setIsSyncing(false))
        }
      })
    })

    return () => {
      active = false
      subscription.remove()
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    const profile = getMerchantProfile()
    setShopName(profile?.shopName || 'Udhaar OS')
    void Promise.all([
      getDashboardStats(),
      getAppMeta<boolean>('simulateOffline'),
      Network.getNetworkStateAsync(),
    ]).then(([stats, sim, net]) => {
      setPendingCount(stats.pendingSyncCount)
      setConflictCount(stats.conflictCount)
      setIsOnline(net.isConnected !== false && sim !== true)
    })
  }, [ready, tick])

  if (!ready) return null

  const handleManualSync = () => {
    setIsSyncing(true)
    void runSync().catch(() => undefined).finally(() => setIsSyncing(false))
  }

  return (
    <LanguageProvider>
      <View style={styles.root}>
        <StatusBar style="light" />
        <View style={[styles.topStrip, { paddingTop: Math.max(insets.top, 12) }]}>
          <Text numberOfLines={1} style={styles.brand}>
            {shopName}
          </Text>

          <View style={styles.actionsRow}>
            <Pressable onPress={() => setQuickBillOpen(true)} style={styles.billPill}>
              <Text style={styles.billPillText}>+ Bill</Text>
            </Pressable>

            <Pressable
              onPress={handleManualSync}
              style={[styles.statusPill, isOnline ? styles.statusOnline : styles.statusOffline]}
            >
              <View
                style={[
                  styles.dot,
                  { backgroundColor: isOnline ? '#3B7355' : '#855D14' },
                ]}
              />
              <Text
                style={[
                  styles.statusText,
                  { color: isOnline ? '#3B7355' : '#855D14' },
                ]}
              >
                {isSyncing
                  ? 'Syncing'
                  : isOnline
                    ? pendingCount > 0
                      ? `Online (${pendingCount})`
                      : 'Online'
                    : 'Offline'}
              </Text>
            </Pressable>

            {conflictCount > 0 && (
              <Pressable onPress={() => setConflictsOpen(true)} style={styles.conflictBtn}>
                <Text style={styles.conflictText}>{conflictCount}</Text>
              </Pressable>
            )}
          </View>
        </View>

        <Stack screenOptions={{ headerShown: false }} />

        <ConflictModal visible={conflictsOpen} onClose={() => setConflictsOpen(false)} />
        <QuickBillModal visible={quickBillOpen} onClose={() => setQuickBillOpen(false)} />
      </View>
    </LanguageProvider>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F5F5F7' },
  topStrip: {
    paddingBottom: 12,
    paddingHorizontal: 16,
    backgroundColor: '#4A5A8A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  brand: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  billPill: {
    minHeight: 34,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
  },
  billPillText: { color: '#1D1D1F', fontSize: 13, fontWeight: '600' },
  statusPill: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusOnline: { backgroundColor: '#EAF2ED' },
  statusOffline: { backgroundColor: '#F6F0E3' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  conflictBtn: {
    minHeight: 34,
    minWidth: 34,
    paddingHorizontal: 10,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 999,
    backgroundColor: '#A2423C',
  },
  conflictText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
})
