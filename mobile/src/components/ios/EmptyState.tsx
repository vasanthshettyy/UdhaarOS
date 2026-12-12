import { StyleSheet, Text, View } from 'react-native'
import { Palette, Type } from '@/constants/theme'
import { IosButton } from './Button'

interface EmptyStateProps {
  title: string
  description: string
  actionLabel?: string
  onAction?: () => void
}

export function EmptyState({ title, description, actionLabel, onAction }: EmptyStateProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
      {actionLabel && onAction ? (
        <View style={styles.action}>
          <IosButton label={actionLabel} onPress={onAction} compact variant="tinted" />
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: 28,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 6,
  },
  title: {
    ...Type.headline,
    color: Palette.text,
    textAlign: 'center',
  },
  description: {
    ...Type.footnote,
    color: Palette.textSecondary,
    textAlign: 'center',
    maxWidth: 280,
  },
  action: {
    marginTop: 8,
  },
})
