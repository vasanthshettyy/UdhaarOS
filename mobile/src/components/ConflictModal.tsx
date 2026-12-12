import { useEffect, useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { getConflictMutations, useDbTick } from '../db/queries'
import { resolveConflict } from '../sync/engine'
import type { SyncMutation } from '../types/contract'

interface ConflictModalProps {
  visible: boolean
  onClose: () => void
}

export default function ConflictModal({ visible, onClose }: ConflictModalProps) {
  const tick = useDbTick()
  const [conflicts, setConflicts] = useState<SyncMutation[]>([])
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!visible) return
    void getConflictMutations().then(setConflicts)
  }, [visible, tick])

  const handleResolve = async (
    mutation: SyncMutation,
    resolution: 'KEEP_LOCAL' | 'KEEP_SERVER',
  ) => {
    setError(null)
    setBusyKey(mutation.idempotencyKey)
    try {
      await resolveConflict(mutation, resolution)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resolve conflict.')
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Sync Conflicts ({conflicts.length})</Text>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeText}>CLOSE</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          {error && <Text style={styles.errorText}>{error}</Text>}

          {conflicts.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>No active sync conflicts.</Text>
            </View>
          ) : (
            conflicts.map((mutation) => {
              const localSnapshot = mutation.conflictData?.localSnapshot ?? mutation.payload
              const serverSnapshot = mutation.conflictData?.serverSnapshot ?? {}
              const serverVersion = mutation.conflictData?.serverVersion ?? 1
              const keys = Array.from(
                new Set([...Object.keys(localSnapshot), ...Object.keys(serverSnapshot)]),
              ).filter((k) => k !== 'id' && k !== 'updatedAt')
              const busy = busyKey === mutation.idempotencyKey

              return (
                <View key={mutation.idempotencyKey} style={styles.card}>
                  <View style={styles.cardHeader}>
                    <Text style={styles.cardTitle}>
                      {mutation.entityType.toUpperCase()} • {mutation.mutationType}
                    </Text>
                    <Text style={styles.versionTag}>
                      base v{mutation.baseVersion} vs v{serverVersion}
                    </Text>
                  </View>

                  {keys.map((key) => {
                    const localVal = String(localSnapshot[key] ?? '—')
                    const serverVal = String(serverSnapshot[key] ?? '—')
                    const differs = localVal !== serverVal
                    return (
                      <View key={key} style={styles.diffRow}>
                        <Text style={styles.diffKey}>{key}</Text>
                        <Text style={[styles.diffVal, differs && styles.diffHighlight]}>
                          {localVal}
                        </Text>
                        <Text style={styles.diffVal}>{serverVal}</Text>
                      </View>
                    )
                  })}

                  <View style={styles.actions}>
                    <Pressable
                      disabled={busy}
                      onPress={() => void handleResolve(mutation, 'KEEP_SERVER')}
                      style={styles.secondaryBtn}
                    >
                      <Text style={styles.secondaryText}>KEEP SERVER</Text>
                    </Pressable>
                    <Pressable
                      disabled={busy}
                      onPress={() => void handleResolve(mutation, 'KEEP_LOCAL')}
                      style={styles.primaryBtn}
                    >
                      <Text style={styles.primaryText}>KEEP LOCAL</Text>
                    </Pressable>
                  </View>
                </View>
              )
            })
          )}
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
  title: { fontSize: 18, fontWeight: '700', color: '#1D1D1F' },
  closeBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 6,
  },
  closeText: { fontSize: 12, fontWeight: '600', color: '#1D1D1F' },
  body: { padding: 16, gap: 12 },
  errorText: { fontSize: 13, color: '#4A5A8A', fontWeight: '600' },
  emptyCard: {
    padding: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 6,
  },
  emptyText: { fontSize: 14, color: '#62626A' },
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 6,
    overflow: 'hidden',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 12,
    backgroundColor: '#F5F5F7',
    borderBottomWidth: 1,
    borderColor: '#DEDEE3',
  },
  cardTitle: { fontSize: 12, fontWeight: '700', color: '#1D1D1F' },
  versionTag: { fontSize: 12, color: '#4A5A8A', fontVariant: ['tabular-nums'] },
  diffRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderColor: '#DEDEE3',
    gap: 8,
  },
  diffKey: { flex: 1, fontSize: 12, color: '#62626A' },
  diffVal: { flex: 1, fontSize: 12, color: '#1D1D1F', fontVariant: ['tabular-nums'] },
  diffHighlight: { color: '#4A5A8A', fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 8, padding: 12, justifyContent: 'flex-end' },
  secondaryBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 6,
  },
  secondaryText: { fontSize: 12, fontWeight: '700', color: '#1D1D1F' },
  primaryBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    justifyContent: 'center',
    backgroundColor: '#4A5A8A',
    borderRadius: 6,
  },
  primaryText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
})
