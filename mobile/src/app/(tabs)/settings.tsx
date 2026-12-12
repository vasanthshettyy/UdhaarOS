import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import * as Linking from 'expo-linking'
import * as LocalAuthentication from 'expo-local-authentication'
import * as WebBrowser from 'expo-web-browser'
import { useDbTick } from '@/db/queries'
import { clearLocalDatabase } from '@/db/seed'
import { deleteAppMeta, getAppMeta, setAppMeta } from '@/db/sqlite'
import { useTranslation } from '@/i18n/LanguageContext'
import { API_BASE, loginMerchant, registerMerchant } from '@/lib/api'
import { clearAuthSession, getMerchantProfile, saveAuthSession } from '@/lib/authStore'
import { runSync } from '@/sync/engine'

export default function SettingsScreen() {
  const { lang, setLang, t, displayName } = useTranslation()
  const tick = useDbTick()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [shopName, setShopName] = useState('')
  const [email, setEmail] = useState('')
  const [upiId, setUpiId] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [profile, setProfile] = useState(() => getMerchantProfile())
  const [maskPii, setMaskPii] = useState(false)
  const [bioLock, setBioLock] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  useEffect(() => {
    setProfile(getMerchantProfile())
    void Promise.all([
      getAppMeta<boolean>('maskPii'),
      getAppMeta<boolean>('bioLock'),
    ]).then(([mask, bio]) => {
      setMaskPii(mask === true)
      setBioLock(bio === true)
    })
  }, [tick])

  const handleAuth = async () => {
    setStatusMsg(null)
    try {
      const res =
        mode === 'login'
          ? await loginMerchant({ email: email.trim(), password })
          : await registerMerchant({
              shopName: shopName.trim(),
              email: email.trim(),
              upiId: upiId.trim(),
              password,
            })
      await saveAuthSession(res.token, res.merchant)
      setProfile(res.merchant)
      await runSync()
      setStatusMsg(`Signed in as ${res.merchant.shopName}.`)
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Authentication failed.')
    }
  }

  const handleGoogleLogin = async () => {
    setStatusMsg(null)
    try {
      const redirectUrl = Linking.createURL('auth')
      const result = await WebBrowser.openAuthSessionAsync(
        `${API_BASE}/auth/google?redirect=${encodeURIComponent(redirectUrl)}`,
        redirectUrl,
      )
      if (result.type === 'success' && result.url) {
        const parsed = Linking.parse(result.url)
        const token = typeof parsed.queryParams?.token === 'string' ? parsed.queryParams.token : ''
        const id = typeof parsed.queryParams?.id === 'string' ? parsed.queryParams.id : ''
        const shop =
          typeof parsed.queryParams?.shopName === 'string' ? parsed.queryParams.shopName : ''
        const mail = typeof parsed.queryParams?.email === 'string' ? parsed.queryParams.email : ''
        const upi = typeof parsed.queryParams?.upiId === 'string' ? parsed.queryParams.upiId : ''
        if (token && mail) {
          const merchant = { id, shopName: shop || mail, email: mail, upiId: upi }
          await saveAuthSession(token, merchant)
          setProfile(merchant)
          await runSync()
          setStatusMsg(`Signed in as ${merchant.shopName}.`)
        }
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Google Sign-In failed.')
    }
  }

  const handleSignOut = async () => {
    await clearAuthSession()
    await clearLocalDatabase()
    await deleteAppMeta('lastSyncAt')
    setProfile(null)
    setEmail('')
    setPassword('')
    setStatusMsg('Signed out. Local cache cleared for next account.')
  }

  const handleToggleBioLock = async () => {
    if (!bioLock) {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Enable Udhaar OS Counter Lock',
      })
      if (!result.success) return
    }
    await setAppMeta('bioLock', !bioLock)
    setBioLock(!bioLock)
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.body}>
      {statusMsg && (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>{statusMsg}</Text>
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t('settings.language')}</Text>
        <View style={styles.segment}>
          <Pressable
            onPress={() => void setLang('en')}
            style={[styles.segBtn, lang === 'en' && styles.segActive]}
          >
            <Text style={[styles.segText, lang === 'en' && styles.segTextActive]}>EN</Text>
          </Pressable>
          <Pressable
            onPress={() => void setLang('kn')}
            style={[styles.segBtn, lang === 'kn' && styles.segActive]}
          >
            <Text style={[styles.segText, lang === 'kn' && styles.segTextActive]}>ಕನ್ನಡ</Text>
          </Pressable>
          <Pressable
            onPress={() => void setLang('hi')}
            style={[styles.segBtn, lang === 'hi' && styles.segActive]}
          >
            <Text style={[styles.segText, lang === 'hi' && styles.segTextActive]}>हिंदी</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t('settings.merchantProfile')}</Text>
        {profile ? (
          <View style={styles.profileBox}>
            <Text style={styles.profileName}>{displayName(profile.shopName)}</Text>
            <Text style={styles.profileMeta}>
              {profile.email} • {profile.upiId || t('settings.noUpi')}
            </Text>
            <Pressable onPress={() => void handleSignOut()} style={styles.signOutBtn}>
              <Text style={styles.signOutText}>{t('settings.signOut')}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.form}>
            <View style={styles.segment}>
              <Pressable
                onPress={() => setMode('login')}
                style={[styles.segBtn, mode === 'login' && styles.segActive]}
              >
                <Text style={[styles.segText, mode === 'login' && styles.segTextActive]}>
                  {t('settings.login')}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setMode('register')}
                style={[styles.segBtn, mode === 'register' && styles.segActive]}
              >
                <Text style={[styles.segText, mode === 'register' && styles.segTextActive]}>
                  {t('settings.register')}
                </Text>
              </Pressable>
            </View>

            {mode === 'register' && (
              <TextInput
                placeholder={t('settings.shopPlaceholder')}
                placeholderTextColor="#A1A1AA"
                value={shopName}
                onChangeText={setShopName}
                style={styles.input}
              />
            )}
            <TextInput
              placeholder={t('settings.emailPlaceholder')}
              placeholderTextColor="#A1A1AA"
              autoCapitalize="none"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              style={styles.input}
            />
            {mode === 'register' && (
              <TextInput
                placeholder={t('settings.upiPlaceholder')}
                placeholderTextColor="#A1A1AA"
                autoCapitalize="none"
                value={upiId}
                onChangeText={setUpiId}
                style={styles.input}
              />
            )}
            <View style={styles.passwordWrap}>
              <TextInput
                placeholder={t('settings.passPlaceholder')}
                placeholderTextColor="#A1A1AA"
                secureTextEntry={!showPassword}
                value={password}
                onChangeText={setPassword}
                style={styles.passwordInput}
              />
              <Pressable
                onPress={() => setShowPassword((prev) => !prev)}
                style={styles.eyeBtn}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color="#62626A"
                />
              </Pressable>
            </View>
            <Pressable onPress={() => void handleAuth()} style={styles.primaryBtn}>
              <Text style={styles.primaryText}>
                {mode === 'login' ? t('settings.signInSync') : t('settings.registerSync')}
              </Text>
            </Pressable>

            <Pressable onPress={() => void handleGoogleLogin()} style={styles.secondaryBtn}>
              <Text style={styles.secondaryText}>{t('settings.continueGoogle')}</Text>
            </Pressable>
          </View>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t('settings.privacyLock')}</Text>
        <Pressable onPress={() => void handleToggleBioLock()} style={styles.secondaryBtn}>
          <Text style={styles.secondaryText}>
            {t('settings.bioLock', {
              state: bioLock ? t('settings.on') : t('settings.off'),
            })}
          </Text>
        </Pressable>
        <Pressable onPress={() => void setAppMeta('maskPii', !maskPii)} style={styles.secondaryBtn}>
          <Text style={styles.secondaryText}>
            {t('settings.maskPhones', {
              state: maskPii ? t('settings.on') : t('settings.off'),
            })}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F7' },
  body: { padding: 16, gap: 14 },
  banner: {
    padding: 12,
    backgroundColor: '#4A5A8A',
    borderRadius: 8,
  },
  bannerText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  card: {
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 10,
    gap: 10,
  },
  sectionTitle: { fontSize: 11, fontWeight: '700', color: '#62626A', letterSpacing: 1 },
  profileBox: { gap: 6 },
  profileName: { fontSize: 16, fontWeight: '700', color: '#1D1D1F' },
  profileMeta: { fontSize: 12, color: '#62626A' },
  form: { gap: 10 },
  segment: {
    flexDirection: 'row',
    padding: 4,
    backgroundColor: '#ECEEF5',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 8,
  },
  segBtn: { flex: 1, minHeight: 40, justifyContent: 'center', alignItems: 'center', borderRadius: 6 },
  segActive: { backgroundColor: '#4A5A8A' },
  segText: { fontSize: 12, fontWeight: '700', color: '#62626A' },
  segTextActive: { color: '#FFFFFF' },
  input: {
    minHeight: 48,
    paddingHorizontal: 12,
    backgroundColor: '#F5F5F7',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 8,
    fontSize: 14,
    color: '#1D1D1F',
  },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    backgroundColor: '#F5F5F7',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 8,
    paddingLeft: 12,
  },
  passwordInput: {
    flex: 1,
    fontSize: 14,
    color: '#1D1D1F',
  },
  eyeBtn: {
    minHeight: 48,
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryBtn: {
    minHeight: 48,
    backgroundColor: '#4A5A8A',
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  secondaryBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    backgroundColor: '#ECEEF5',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryText: { fontSize: 12, fontWeight: '700', color: '#1D1D1F' },
  signOutBtn: {
    minHeight: 48,
    paddingHorizontal: 12,
    marginTop: 6,
    backgroundColor: '#F7ECEB',
    borderWidth: 1,
    borderColor: '#A2423C',
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  signOutText: { fontSize: 12, fontWeight: '700', color: '#A2423C' },
})
