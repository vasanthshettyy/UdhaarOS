import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Network from 'expo-network'
import { Stack } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import ConflictModal from '@/components/ConflictModal'
import { StatusPill } from '@/components/ios'
import { Palette, Type } from '@/constants/theme'
import { getDashboardStats, useDbTick } from '@/db/queries'
import { getAppMeta, initDb } from '@/db/sqlite'
import { hydrateAuthSession } from '@/lib/authStore'
import { runSync } from '@/sync/engine'

void SplashScreen.preventAutoHideAsync()

function RootContent() {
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
    void runSync().finally(() => setIsSyncing(false))
  }

  return (
    <View style={styles.root}>
      <View style={[styles.statusBar, { paddingTop: Math.max(insets.top, 8) }]}>
        <Text style={styles.appName}>Udhaar OS</Text>

        <View style={styles.pills}>
          <Pressable onPress={handleManualSync} style={styles.pillHit}>
            <StatusPill
              label={
                isSyncing
                  ? 'Syncing'
                  : isOnline
                    ? pendingCount > 0
                      ? `Online · ${pendingCount}`
                      : 'Online'
                    : pendingCount > 0
                      ? `Offline · ${pendingCount}`
                      : 'Offline'
              }
              tone={isOnline ? 'online' : 'offline'}
            />
          </Pressable>

          {conflictCount > 0 && (
            <Pressable onPress={() => setConflictsOpen(true)} style={styles.pillHit}>
              <StatusPill label={`${conflictCount} conflict`} tone="danger" />
            </Pressable>
          )}
        </View>
      </View>

      <Stack screenOptions={{ headerShown: false }} />

      <ConflictModal visible={conflictsOpen} onClose={() => setConflictsOpen(false)} />
    </View>
  )
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <RootContent />
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  statusBar: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    backgroundColor: Palette.tint,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  appName: {
    ...Type.headline,
    color: '#FFFFFF',
  },
  pills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pillHit: {
    minHeight: 32,
    justifyContent: 'center',
  },
})
