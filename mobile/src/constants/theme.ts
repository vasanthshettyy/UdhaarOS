import '@/global.css'

import { Platform } from 'react-native'

export const Palette = {
  background: '#F5F5F7',
  surface: '#FFFFFF',
  surfaceSecondary: '#ECEEF5',
  text: '#1D1D1F',
  textSecondary: '#62626A',
  hairline: '#DEDEE3',
  separator: 'rgba(29, 29, 31, 0.12)',
  tint: '#4A5A8A',
  tintPressed: '#3D4B73',
  tintSubtle: '#ECEEF5',
  received: '#3B7355',
  receivedSubtle: '#EAF2ED',
  lowStock: '#855D14',
  lowStockSubtle: '#F6F0E3',
  danger: '#A2423C',
  dangerSubtle: '#F7ECEB',
} as const

export const Colors = {
  light: {
    text: Palette.text,
    background: Palette.background,
    surface: Palette.surface,
    backgroundElement: Palette.surface,
    backgroundSelected: Palette.surfaceSecondary,
    textSecondary: Palette.textSecondary,
    hairline: Palette.hairline,
    tint: Palette.tint,
    received: Palette.received,
    lowStock: Palette.lowStock,
    danger: Palette.danger,
  },
  dark: {
    text: Palette.text,
    background: Palette.background,
    surface: Palette.surface,
    backgroundElement: Palette.surface,
    backgroundSelected: Palette.surfaceSecondary,
    textSecondary: Palette.textSecondary,
    hairline: Palette.hairline,
    tint: Palette.tint,
    received: Palette.received,
    lowStock: Palette.lowStock,
    danger: Palette.danger,
  },
} as const

export type ThemeColor = keyof typeof Colors.light

export const Fonts = Platform.select({
  ios: {
    sans: 'System',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'sans-serif',
    serif: 'serif',
    rounded: 'sans-serif',
    mono: 'monospace',
  },
  web: {
    sans: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif',
    serif: 'ui-serif, Georgia, serif',
    rounded: 'ui-rounded, system-ui, sans-serif',
    mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  },
})

export const Type = {
  largeTitle: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '700' as const,
    letterSpacing: -0.4,
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '600' as const,
    letterSpacing: -0.2,
  },
  headline: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600' as const,
  },
  body: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400' as const,
  },
  callout: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '400' as const,
  },
  footnote: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400' as const,
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500' as const,
  },
} as const

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const

export const Radius = {
  sm: 8,
  md: 12,
  lg: 20,
  sheet: 32,
  pill: 999,
} as const

export const BottomTabInset = Platform.select({ ios: 60, android: 66 }) ?? 60
export const MaxContentWidth = 800
