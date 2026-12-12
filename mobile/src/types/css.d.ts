declare module '*.css'
declare module '*.module.css'
declare module '@expo/vector-icons/Ionicons' {
  import type { ComponentType } from 'react'
  import type { ColorValue } from 'react-native'
  const Ionicons: ComponentType<{ name: string; size?: number; color?: ColorValue }>
  export default Ionicons
}
