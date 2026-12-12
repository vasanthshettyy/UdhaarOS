import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import * as Network from 'expo-network'
import { Stack } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import ConflictModal from '@/components/ConflictModal'
import { getDashboardStats, useDbTick } from '@/db/queries'
import { getAppMeta, initDb } from '@/db/sqlite'
import { hydrateAuthSession } from '@/lib/authStore'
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

  useEffect(() => {
    let active = true

    const boot = async () => {
      await initDb()
      await hydrateAuthSession()
      const net = await Network.getNetworkStateAsync()
      const simOffline = await getAppMeta<boolean>('simulateOffline')
      if (active) {
        setIsOnline(net.isConnected !== false && simOffline !== true)
        setReady(true)
        await SplashScreen.hideAsync()
      }
    }

    void boot()

    const subscription = Network.addNetworkStateListener((state) => {
      const connected = state.isConnected !== false
      void getAppMeta<boolean>('simulateOffline').then((sim) => {
        const onlineNow = connected && sim !== true
        setIsOnline(onlineNow)
        if (onlineNow) {
          setIsSyncing(true)
          void runSync().finally(() => setIsSyncing(false))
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
    void Promise.all([getDashboardStats(), getAppMeta<boolean>('simulateOffline'), Network.getNetworkStateAsync()]).then(
      ([stats, sim, net]) => {
        setPendingCount(stats.pendingSyncCount)
        setConflictCount(stats.conflictCount)
        setIsOnline(net.isConnected !== false && sim !== true)
      },
    )
  }, [ready, tick])

  if (!ready) return null

  const handleManualSync = () => {
    setIsSyncing(true)
    void runSync().finally(() => setIsSyncing(false))
  }

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <View style={[styles.topStrip, { paddingTop: Math.max(insets.top, 12) }]}>
        <View style={styles.brandRow}>
          <Text style={styles.brand}>UDHAAR OS</Text>
          <View style={styles.statusPill}>
            <View style={[styles.dot, { backgroundColor: isOnline ? '#16A34A' : '#F59E0B' }]} />
            <Text style={styles.statusText}>{isOnline ? 'ONLINE' : 'OFFLINE'}</Text>
          </View>
        </View>

        <View style={styles.actionsRow}>
          <Pressable onPress={handleManualSync} style={styles.pendingBtn}>
            <Text style={styles.pendingText}>
              {isSyncing ? 'SYNCING...' : `${pendingCount} PENDING`}
            </Text>
          </Pressable>

          {conflictCount > 0 && (
            <Pressable onPress={() => setConflictsOpen(true)} style={styles.conflictBtn}>
              <Text style={styles.conflictText}>{conflictCount} CONFLICT</Text>
            </Pressable>
          )}
        </View>
      </View>

      <Stack screenOptions={{ headerShown: false }} />

      <ConflictModal visible={conflictsOpen} onClose={() => setConflictsOpen(false)} />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7F6F2' },
  topStrip: {
    paddingBottom: 10,
    paddingHorizontal: 14,
    backgroundColor: '#141413',
    borderBottomWidth: 1,
    borderColor: '#2A2926',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brand: { color: '#F7F6F2', fontSize: 12, fontWeight: '700', letterSpacing: 1.5 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { color: '#E5E2DA', fontSize: 11, fontWeight: '600' },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pendingBtn: {
    minHeight: 32,
    paddingHorizontal: 10,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#2A2926',
    borderRadius: 4,
    backgroundColor: '#1F1E1C',
  },
  pendingText: { color: '#F7F6F2', fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
  conflictBtn: {
    minHeight: 32,
    paddingHorizontal: 10,
    justifyContent: 'center',
    borderRadius: 4,
    backgroundColor: '#D9480F',
  },
  conflictText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
})
