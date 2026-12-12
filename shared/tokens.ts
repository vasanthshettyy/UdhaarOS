export const tokens = {
  color: {
    background: '#F5F5F7',
    surface: '#FFFFFF',
    text: '#1D1D1F',
    textSecondary: '#62626A',
    hairline: '#DEDEE3',
    tint: '#4A5A8A',
    tintPressed: '#3D4B73',
    tintSoft: '#ECEEF5',
    success: '#3B7355',
    successSoft: '#EAF2ED',
    warning: '#855D14',
    warningSoft: '#F6F0E3',
    danger: '#A2423C',
    dangerSoft: '#F7ECEB',
  },
  radius: {
    sm: 8,
    md: 12,
    lg: 20,
    sheet: 32,
    pill: 999,
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
  },
  minTouchTarget: 44,
} as const

export type AppTokens = typeof tokens
