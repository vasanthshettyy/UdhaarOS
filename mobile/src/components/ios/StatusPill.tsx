import { StyleSheet, Text, View } from 'react-native'
import { Palette, Radius, Type } from '@/constants/theme'

type StatusTone = 'online' | 'offline' | 'pending' | 'received' | 'lowStock' | 'danger'

interface StatusPillProps {
  label: string
  tone: StatusTone
}

export function StatusPill({ label, tone }: StatusPillProps) {
  return (
    <View style={[styles.pill, bgStyles[tone]]}>
      <View style={[styles.dot, dotStyles[tone]]} />
      <Text style={[styles.label, textStyles[tone]]}>{label}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  label: {
    ...Type.caption,
    fontWeight: '600',
  },
})

const bgStyles = StyleSheet.create({
  online: { backgroundColor: Palette.receivedSubtle },
  received: { backgroundColor: Palette.receivedSubtle },
  offline: { backgroundColor: Palette.lowStockSubtle },
  lowStock: { backgroundColor: Palette.lowStockSubtle },
  pending: { backgroundColor: Palette.surfaceSecondary },
  danger: { backgroundColor: Palette.dangerSubtle },
})

const dotStyles = StyleSheet.create({
  online: { backgroundColor: Palette.received },
  received: { backgroundColor: Palette.received },
  offline: { backgroundColor: Palette.lowStock },
  lowStock: { backgroundColor: Palette.lowStock },
  pending: { backgroundColor: Palette.textSecondary },
  danger: { backgroundColor: Palette.danger },
})

const textStyles = StyleSheet.create({
  online: { color: Palette.received },
  received: { color: Palette.received },
  offline: { color: Palette.lowStock },
  lowStock: { color: Palette.lowStock },
  pending: { color: Palette.textSecondary },
  danger: { color: Palette.danger },
})
