import { useCallback, useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/dexie'
import { runSync } from './engine'

export function useAutoSync() {
  const [navigatorOnline, setNavigatorOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  )
  const [isSyncing, setIsSyncing] = useState(false)
  const [lastError, setLastError] = useState<string | null>(null)

  const simulateOfflineMeta = useLiveQuery(() => db.appMeta.get('simulateOffline'), [], undefined)
  const pendingCount = useLiveQuery(
    () => db.syncQueue.where('status').equals('pending').count(),
    [],
    0,
  )
  const conflictCount = useLiveQuery(
    () => db.syncQueue.where('status').equals('conflict').count(),
    [],
    0,
  )

  const isOnline = navigatorOnline && simulateOfflineMeta?.value !== true

  const triggerSync = useCallback(async () => {
    setIsSyncing(true)
    setLastError(null)
    try {
      await runSync()
    } catch (err) {
      setLastError(err instanceof Error ? err.message : 'Sync failed.')
    } finally {
      setIsSyncing(false)
    }
  }, [])

  useEffect(() => {
    void triggerSync()

    const handleOnline = () => {
      setNavigatorOnline(true)
      void triggerSync()
    }
    const handleOffline = () => setNavigatorOnline(false)

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [triggerSync])

  return {
    isOnline,
    isSyncing,
    lastError,
    pendingCount,
    conflictCount,
    triggerSync,
  }
}
