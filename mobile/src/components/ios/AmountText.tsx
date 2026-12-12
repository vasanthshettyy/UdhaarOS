import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native'
import { Palette, Type } from '@/constants/theme'
import { formatINR } from '@/lib/format'

type AmountSize = 'hero' | 'title' | 'body' | 'footnote'
type AmountTone = 'default' | 'received' | 'lowStock' | 'danger' | 'muted'

interface AmountTextProps {
  value: number
  size?: AmountSize
  tone?: AmountTone
  prefix?: string
  style?: StyleProp<TextStyle>
}

export function AmountText({
  value,
  size = 'body',
  tone = 'default',
  prefix = '',
  style,
}: AmountTextProps) {
  return (
    <Text style={[styles.base, sizeStyles[size], toneStyles[tone], style]}>
      {prefix}
      {formatINR(value)}
    </Text>
  )
}

const styles = StyleSheet.create({
  base: {
    fontVariant: ['tabular-nums'],
  },
})

const sizeStyles = StyleSheet.create({
  hero: { ...Type.largeTitle, fontSize: 36, lineHeight: 42 },
  title: { ...Type.title },
  body: { ...Type.headline },
  footnote: { ...Type.footnote, fontWeight: '600' },
})

const toneStyles = StyleSheet.create({
  default: { color: Palette.text },
  received: { color: Palette.received },
  lowStock: { color: Palette.lowStock },
  danger: { color: Palette.danger },
  muted: { color: Palette.textSecondary },
})
