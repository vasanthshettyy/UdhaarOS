import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Palette, Type } from '@/constants/theme'

interface ScreenHeaderProps {
  title: string
  subtitle?: string
  trailing?: ReactNode
}

export function ScreenHeader({ title, subtitle, trailing }: ScreenHeaderProps) {
  return (
    <View style={styles.container}>
      <View style={styles.titleBlock}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...Type.largeTitle,
    color: Palette.text,
  },
  subtitle: {
    ...Type.footnote,
    color: Palette.textSecondary,
  },
  trailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
})
