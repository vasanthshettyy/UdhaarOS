import type { ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { Palette, Radius, Type } from '@/constants/theme'

interface GroupedSectionProps {
  header?: string
  footer?: string
  children: ReactNode
  style?: StyleProp<ViewStyle>
}

export function GroupedSection({ header, footer, children, style }: GroupedSectionProps) {
  return (
    <View style={[styles.section, style]}>
      {header ? <Text style={styles.header}>{header}</Text> : null}
      <View style={styles.card}>{children}</View>
      {footer ? <Text style={styles.footer}>{footer}</Text> : null}
    </View>
  )
}

interface GroupedRowProps {
  children: ReactNode
  onPress?: () => void
  showSeparator?: boolean
  style?: StyleProp<ViewStyle>
}

export function GroupedRow({ children, onPress, showSeparator = false, style }: GroupedRowProps) {
  const content = (
    <View style={[styles.row, showSeparator && styles.rowBorder, style]}>{children}</View>
  )

  if (!onPress) return content

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [pressed && styles.rowPressed]}
    >
      {content}
    </Pressable>
  )
}

export function Hairline() {
  return <View style={styles.hairline} />
}

const styles = StyleSheet.create({
  section: {
    gap: 6,
  },
  header: {
    ...Type.footnote,
    color: Palette.textSecondary,
    paddingHorizontal: 16,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  footer: {
    ...Type.footnote,
    color: Palette.textSecondary,
    paddingHorizontal: 16,
  },
  card: {
    backgroundColor: Palette.surface,
    borderRadius: Radius.md,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Palette.separator,
  },
  row: {
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  rowPressed: {
    backgroundColor: Palette.surfaceSecondary,
  },
  hairline: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
    marginLeft: 16,
  },
})
