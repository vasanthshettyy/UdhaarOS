import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native'
import { Palette, Radius, Type } from '@/constants/theme'

type ButtonVariant = 'primary' | 'secondary' | 'tinted' | 'danger' | 'ghost'

interface IosButtonProps {
  label: string
  onPress: () => void
  variant?: ButtonVariant
  disabled?: boolean
  compact?: boolean
  style?: StyleProp<ViewStyle>
}

export function IosButton({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  compact = false,
  style,
}: IosButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.base,
        compact ? styles.compact : styles.regular,
        styles[variant],
        pressed && !disabled && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      <Text
        style={[
          styles.label,
          compact && styles.compactLabel,
          labelStyles[variant],
        ]}
      >
        {label}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  regular: {
    minHeight: 48,
  },
  compact: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: Radius.sm,
  },
  primary: {
    backgroundColor: Palette.tint,
  },
  secondary: {
    backgroundColor: Palette.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Palette.hairline,
  },
  tinted: {
    backgroundColor: Palette.tintSubtle,
  },
  danger: {
    backgroundColor: Palette.danger,
  },
  ghost: {
    backgroundColor: 'transparent',
  },
  pressed: {
    opacity: 0.72,
  },
  disabled: {
    opacity: 0.4,
  },
  label: {
    ...Type.headline,
  },
  compactLabel: {
    ...Type.footnote,
    fontWeight: '600',
  },
})

const labelStyles = StyleSheet.create({
  primary: { color: '#FFFFFF' },
  secondary: { color: Palette.text },
  tinted: { color: Palette.tint },
  danger: { color: '#FFFFFF' },
  ghost: { color: Palette.tint },
})
