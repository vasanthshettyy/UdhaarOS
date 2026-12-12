import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { getAppMeta, setAppMeta } from '../db/sqlite'
import {
  localizeCategory,
  localizePersonName,
  localizeProductName,
  localizeUnit,
} from './hindiLocalizer'
import {
  localizeCategoryKn,
  localizePersonNameKn,
  localizeProductNameKn,
  localizeUnitKn,
} from './kannadaLocalizer'
import { translations, type AppLanguage } from './translations'

interface LanguageContextValue {
  lang: AppLanguage
  setLang: (next: AppLanguage) => Promise<void>
  t: (key: string, params?: Record<string, string | number>) => string
  displayName: (name: string) => string
  displayProduct: (name: string) => string
  displayCategory: (cat: string) => string
  displayUnit: (unit: string) => string
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  setLang: async () => undefined,
  t: (key) => translations.en[key] ?? key,
  displayName: (name) => name,
  displayProduct: (name) => name,
  displayCategory: (cat) => cat,
  displayUnit: (unit) => unit,
})

const APP_LANGUAGE_KEY = 'app_language'

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<AppLanguage>('en')
  const [hydrated, setHydrated] = useState(false)
  const [switchingTo, setSwitchingTo] = useState<AppLanguage | null>(null)

  useEffect(() => {
    void getAppMeta<AppLanguage>(APP_LANGUAGE_KEY)
      .then((saved) => {
        if (saved === 'en' || saved === 'kn' || saved === 'hi') {
          setLangState(saved)
        }
      })
      .catch(() => undefined)
      .finally(() => setHydrated(true))
  }, [])

  const setLang = useCallback(
    async (next: AppLanguage) => {
      if (next === lang) return
      setSwitchingTo(next)
      await new Promise<void>((resolve) => setTimeout(resolve, 60))
      setLangState(next)
      await setAppMeta(APP_LANGUAGE_KEY, next).catch(() => undefined)
      await new Promise<void>((resolve) => setTimeout(resolve, 180))
      setSwitchingTo(null)
    },
    [lang],
  )

  const t = useCallback(
    (key: string, params?: Record<string, string | number>): string => {
      let text = translations[lang]?.[key] ?? translations.en[key] ?? key
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          text = text.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), String(v))
        }
      }
      return text
    },
    [lang],
  )

  const displayName = useCallback(
    (name: string) => (lang === 'kn' ? localizePersonNameKn(name) : localizePersonName(name, lang)),
    [lang],
  )
  const displayProduct = useCallback(
    (name: string) => (lang === 'kn' ? localizeProductNameKn(name) : localizeProductName(name, lang)),
    [lang],
  )
  const displayCategory = useCallback(
    (cat: string) => (lang === 'kn' ? localizeCategoryKn(cat) : localizeCategory(cat, lang)),
    [lang],
  )
  const displayUnit = useCallback(
    (unit: string) => (lang === 'kn' ? localizeUnitKn(unit) : localizeUnit(unit, lang)),
    [lang],
  )

  return (
    <LanguageContext.Provider
      value={{ lang, setLang, t, displayName, displayProduct, displayCategory, displayUnit }}
    >
      {hydrated ? children : null}
      {(!hydrated || switchingTo !== null) && (
        <View style={styles.overlay}>
          <ActivityIndicator size="large" color="#FFFFFF" />
        </View>
      )}
    </LanguageContext.Provider>
  )
}

export function useTranslation(): LanguageContextValue {
  return useContext(LanguageContext)
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(20, 20, 19, 0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 999,
  },
})
