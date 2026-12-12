import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import {
  EmptyState,
  GroupedRow,
  GroupedSection,
  ScreenHeader,
  StatusPill,
} from '@/components/ios'
import { Palette, Radius, Type } from '@/constants/theme'
import { getAuditLogs, useDbTick } from '@/db/queries'
import { formatTime } from '@/lib/format'
import type { AuditAction, AuditLog } from '@/types/contract'

const FILTERS: Array<{ label: string; value: AuditAction | 'ALL' }> = [
  { label: 'All', value: 'ALL' },
  { label: 'Sales', value: 'CREDIT_SALE' },
  { label: 'Payments', value: 'CASH_PAYMENT' },
  { label: 'Stock', value: 'STOCK_ADJUST' },
  { label: 'Sync', value: 'SYNC_PUSH' },
  { label: 'Conflicts', value: 'CONFLICT_DETECTED' },
]

export default function HistoryScreen() {
  const tick = useDbTick()
  const [filter, setFilter] = useState<AuditAction | 'ALL'>('ALL')
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [expandedId, setExpandedId] = useState<string | null>(null)

  useEffect(() => {
    void getAuditLogs(filter).then(setLogs)
  }, [filter, tick])

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.body}>
        <ScreenHeader title="History" />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTERS.map((item) => {
            const active = filter === item.value
            return (
              <Pressable
                key={item.value}
                onPress={() => setFilter(item.value)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            )
          })}
        </ScrollView>

        <GroupedSection>
          {logs.length === 0 ? (
            <EmptyState
              title="No history yet"
              description="Sales, payments, stock adjustments, and sync events appear here."
            />
          ) : (
            logs.map((log, index) => {
              const expanded = expandedId === log.id
              const isConflict = log.action === 'CONFLICT_DETECTED'
              const isPayment = log.action === 'CASH_PAYMENT'

              return (
                <GroupedRow
                  key={log.id}
                  showSeparator={index > 0}
                  onPress={() => setExpandedId(expanded ? null : log.id)}
                >
                  <View style={styles.logCol}>
                    <View style={styles.topRow}>
                      <StatusPill
                        label={log.action.replace(/_/g, ' ').toLowerCase()}
                        tone={isConflict ? 'danger' : isPayment ? 'received' : 'pending'}
                      />
                      <Text style={styles.syncLabel}>
                        {log.synced ? 'Synced' : 'Local'}
                      </Text>
                    </View>
                    <Text style={styles.summary}>{log.summary}</Text>
                    <Text style={styles.timestamp}>{formatTime(log.timestamp)}</Text>

                    {expanded && (log.before || log.after) && (
                      <View style={styles.diffBox}>
                        {log.before && (
                          <Text style={styles.diffText}>
                            Before: {JSON.stringify(log.before)}
                          </Text>
                        )}
                        {log.after && (
                          <Text style={styles.diffText}>
                            After: {JSON.stringify(log.after)}
                          </Text>
                        )}
                      </View>
                    )}
                  </View>
                </GroupedRow>
              )
            })
          )}
        </GroupedSection>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  body: {
    paddingHorizontal: 16,
    paddingBottom: 32,
    gap: 14,
  },
  filterRow: {
    gap: 8,
    paddingVertical: 2,
  },
  chip: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: Radius.pill,
    backgroundColor: Palette.surfaceSecondary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipActive: {
    backgroundColor: Palette.tint,
  },
  chipText: {
    ...Type.footnote,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  logCol: {
    flex: 1,
    gap: 4,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  syncLabel: {
    ...Type.caption,
    color: Palette.textSecondary,
  },
  summary: {
    ...Type.callout,
    fontWeight: '500',
    color: Palette.text,
  },
  timestamp: {
    ...Type.caption,
    color: Palette.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  diffBox: {
    marginTop: 6,
    padding: 10,
    backgroundColor: Palette.background,
    borderRadius: Radius.sm,
    gap: 4,
  },
  diffText: {
    ...Type.caption,
    color: Palette.text,
    fontVariant: ['tabular-nums'],
  },
})
