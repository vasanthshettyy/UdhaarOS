import { useEffect, useRef, useState } from 'react'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Tabs } from 'expo-router'
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTranslation } from '@/i18n/LanguageContext'

interface TabBarInputProps {
  state: {
    index: number
    routes: Array<{ key: string; name: string }>
  }
  navigateToTab?: (routeKey: string) => void
  navigation?: {
    navigate: (name: string) => void
  }
}

const TAB_META: Record<string, { labelKey: string; icon: string; activeIcon: string }> = {
  index: { labelKey: 'tab.home', icon: 'home-outline', activeIcon: 'home' },
  customers: { labelKey: 'tab.customers', icon: 'people-outline', activeIcon: 'people' },
  inventory: { labelKey: 'tab.stock', icon: 'cube-outline', activeIcon: 'cube' },
  audit: { labelKey: 'tab.history', icon: 'receipt-outline', activeIcon: 'receipt' },
  settings: { labelKey: 'tab.settings', icon: 'settings-outline', activeIcon: 'settings' },
}

function RubberTabBar({ state, navigateToTab, navigation }: TabBarInputProps) {
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const bottomPad = Math.max(insets.bottom, 10)
  const [barWidth, setBarWidth] = useState(0)
  const translateX = useRef(new Animated.Value(0)).current
  const scaleX = useRef(new Animated.Value(1)).current

  const tabCount = state.routes.length
  const horizontalPad = 8
  const tabWidth = barWidth > 0 ? (barWidth - horizontalPad * 2) / tabCount : 0

  useEffect(() => {
    if (tabWidth <= 0) return
    Animated.parallel([
      Animated.spring(translateX, {
        toValue: state.index * tabWidth,
        tension: 65,
        friction: 8,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.timing(scaleX, {
          toValue: 1.12,
          duration: 90,
          useNativeDriver: true,
        }),
        Animated.spring(scaleX, {
          toValue: 1,
          tension: 90,
          friction: 6,
          useNativeDriver: true,
        }),
      ]),
    ]).start()
  }, [state.index, tabWidth, translateX, scaleX])

  return (
    <View
      onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
      style={[styles.bar, { paddingBottom: bottomPad }]}
    >
      {tabWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.sliderPill,
            {
              width: tabWidth - 8,
              left: horizontalPad + 4,
              transform: [{ translateX }, { scaleX }],
            },
          ]}
        />
      )}

      {state.routes.map((route, index) => {
        const focused = state.index === index
        const meta = TAB_META[route.name] || {
          labelKey: route.name,
          icon: 'ellipse-outline',
          activeIcon: 'ellipse',
        }

        const onPress = () => {
          if (!focused) {
            if (navigateToTab) {
              navigateToTab(route.key)
            } else {
              navigation?.navigate(route.name)
            }
          }
        }

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            android_ripple={undefined}
            style={styles.tabItem}
          >
            <Ionicons
              name={(focused ? meta.activeIcon : meta.icon) as never}
              size={19}
              color={focused ? '#FFFFFF' : '#62626A'}
            />
            <Text numberOfLines={1} style={[styles.tabLabel, focused && styles.tabLabelActive]}>
              {t(meta.labelKey)}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <RubberTabBar {...props} />}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="customers" options={{ title: 'Customers' }} />
      <Tabs.Screen name="inventory" options={{ title: 'Stock' }} />
      <Tabs.Screen name="audit" options={{ title: 'History' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  )
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 8,
    paddingHorizontal: 8,
    backgroundColor: '#FFFFFF',
    borderTopColor: '#DEDEE3',
    borderTopWidth: 1,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  sliderPill: {
    position: 'absolute',
    top: 8,
    height: 48,
    borderRadius: 16,
    backgroundColor: '#4A5A8A',
  },
  tabItem: {
    flex: 1,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#62626A',
  },
  tabLabelActive: {
    color: '#FFFFFF',
  },
})
