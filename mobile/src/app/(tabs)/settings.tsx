import { useEffect, useState } from 'react'
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import * as ImagePicker from 'expo-image-picker'
import * as Linking from 'expo-linking'
import * as LocalAuthentication from 'expo-local-authentication'
import * as WebBrowser from 'expo-web-browser'
import { useDbTick } from '@/db/queries'
import { clearLocalDatabase } from '@/db/seed'
import { deleteAppMeta, getAppMeta, setAppMeta } from '@/db/sqlite'
import {
  deleteUpiProfile,
  getUpiProfiles,
  saveUpiProfile,
  setDefaultUpiProfile,
  type MerchantUpiProfile,
} from '@/features/upi/upiProfiles'
import { saveMerchantUpiConfig } from '@/features/payments/upiConfig'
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
  const [authLoading, setAuthLoading] = useState<'manual' | 'google' | 'signout' | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [upiProfiles, setUpiProfiles] = useState<MerchantUpiProfile[]>([])
  const [newUpiLabel, setNewUpiLabel] = useState('')
  const [newUpiId, setNewUpiId] = useState('')
  const [newQrUri, setNewQrUri] = useState<string | undefined>(undefined)

  useEffect(() => {
    setProfile(getMerchantProfile())
    void Promise.all([
      getAppMeta<boolean>('maskPii'),
      getAppMeta<boolean>('bioLock'),
      getUpiProfiles(),
    ]).then(([mask, bio, upis]) => {
      setMaskPii(mask === true)
      setBioLock(bio === true)
      setUpiProfiles(upis)
    })
  }, [tick])

  const handleAuth = async () => {
    if (authLoading) return
    setAuthLoading('manual')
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
    } finally {
      setAuthLoading(null)
    }
  }

  const handleGoogleLogin = async () => {
    if (authLoading) return
    setAuthLoading('google')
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
    } finally {
      setAuthLoading(null)
    }
  }

  const handleSignOut = async () => {
    if (authLoading) return
    setAuthLoading('signout')
    try {
      await clearAuthSession()
      await clearLocalDatabase()
      await deleteAppMeta('lastSyncAt')
      setProfile(null)
      setEmail('')
      setPassword('')
      setStatusMsg('Signed out. Local cache cleared for next account.')
    } finally {
      setAuthLoading(null)
    }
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

  const pickQrImage = async (): Promise<string | undefined> => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!perm.granted) {
      setStatusMsg('Allow gallery permission to upload a QR image.')
      return undefined
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.9,
    })
    if (res.canceled || !res.assets?.[0]?.uri) return undefined
    return res.assets[0].uri
  }

  const handleAddUpi = async () => {
    const cleaned = newUpiId.trim()
    if (!cleaned || !cleaned.includes('@')) {
      setStatusMsg('Enter a valid UPI ID (e.g. shop@upi).')
      return
    }
    const makeDefault = upiProfiles.length === 0
    const next = await saveUpiProfile({
      label: newUpiLabel.trim() || 'Shop UPI',
      upiId: cleaned,
      qrImageUri: newQrUri,
      setAsDefault: makeDefault,
    })
    if (makeDefault) {
      await saveMerchantUpiConfig(cleaned, profile?.shopName)
    }
    setUpiProfiles(next)
    setNewUpiLabel('')
    setNewUpiId('')
    setNewQrUri(undefined)
    setStatusMsg('UPI ID added.')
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
            <Pressable
              onPress={() => void handleSignOut()}
              disabled={authLoading !== null}
              style={[styles.signOutBtn, authLoading !== null && styles.btnDisabled]}
            >
              {authLoading === 'signout' ? (
                <ActivityIndicator size="small" color="#A2423C" />
              ) : (
                <Text style={styles.signOutText}>{t('settings.signOut')}</Text>
              )}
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
            <Pressable
              onPress={() => void handleAuth()}
              disabled={authLoading !== null}
              style={[styles.primaryBtn, authLoading !== null && styles.btnDisabled]}
            >
              {authLoading === 'manual' ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryText}>
                  {mode === 'login' ? t('settings.signInSync') : t('settings.registerSync')}
                </Text>
              )}
            </Pressable>

            <Pressable
              onPress={() => void handleGoogleLogin()}
              disabled={authLoading !== null}
              style={[styles.secondaryBtn, authLoading !== null && styles.btnDisabled]}
            >
              {authLoading === 'google' ? (
                <ActivityIndicator size="small" color="#4A5A8A" />
              ) : (
                <Text style={styles.secondaryText}>{t('settings.continueGoogle')}</Text>
              )}
            </Pressable>
          </View>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>UPI &amp; QR CODES</Text>
        {upiProfiles.map((item) => (
          <View key={item.id} style={styles.upiItemRow}>
            {item.qrImageUri ? (
              <Image source={{ uri: item.qrImageUri }} style={styles.qrThumb} />
            ) : null}
            <View style={{ flex: 1 }}>
              <Text style={styles.upiItemLabel}>
                {item.label} {item.isDefault ? '• DEFAULT' : ''}
              </Text>
              <Text style={styles.upiItemId}>{item.upiId}</Text>
            </View>
            <Pressable
              onPress={() =>
                void pickQrImage().then(async (uri) => {
                  if (!uri) return
                  const next = await saveUpiProfile({
                    id: item.id,
                    label: item.label,
                    upiId: item.upiId,
                    qrImageUri: uri,
                  })
                  setUpiProfiles(next)
                  setStatusMsg('QR image updated.')
                })
              }
              style={styles.upiActionBtn}
            >
              <Text style={styles.upiActionText}>{item.qrImageUri ? 'Change QR' : 'Upload QR'}</Text>
            </Pressable>
            {!item.isDefault && (
              <Pressable
                onPress={() =>
                  void setDefaultUpiProfile(item.id).then(async (next) => {
                    setUpiProfiles(next)
                    await saveMerchantUpiConfig(item.upiId, profile?.shopName)
                  })
                }
                style={styles.upiActionBtn}
              >
                <Text style={styles.upiActionText}>Set Default</Text>
              </Pressable>
            )}
            {upiProfiles.length > 1 && (
              <Pressable
                onPress={() => void deleteUpiProfile(item.id).then(setUpiProfiles)}
                style={styles.upiDeleteBtn}
              >
                <Ionicons name="trash-outline" size={14} color="#B91C1C" />
              </Pressable>
            )}
          </View>
        ))}

        <View style={styles.upiAddRow}>
          <TextInput
            placeholder="Label (e.g. GPay)"
            placeholderTextColor="#A1A1AA"
            value={newUpiLabel}
            onChangeText={setNewUpiLabel}
            style={[styles.input, { flex: 1 }]}
          />
          <TextInput
            placeholder="shop@upi"
            placeholderTextColor="#A1A1AA"
            autoCapitalize="none"
            value={newUpiId}
            onChangeText={setNewUpiId}
            style={[styles.input, { flex: 1.4 }]}
          />
        </View>
        <Pressable
          onPress={() => void pickQrImage().then((uri) => uri && setNewQrUri(uri))}
          style={styles.secondaryBtn}
        >
          <Text style={styles.secondaryText}>
            {newQrUri ? 'QR Image Selected ✓' : 'Upload QR Image (Optional)'}
          </Text>
        </Pressable>
        <Pressable onPress={() => void handleAddUpi()} style={styles.primaryBtn}>
          <Text style={styles.primaryText}>+ Add UPI ID / QR</Text>
        </Pressable>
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
  btnDisabled: { opacity: 0.65 },
  upiItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderColor: '#ECEEF5',
  },
  upiItemLabel: { fontSize: 12, fontWeight: '700', color: '#1D1D1F' },
  upiItemId: { fontSize: 12, color: '#4A5A8A', fontWeight: '600' },
  upiActionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#4A5A8A',
    backgroundColor: '#ECEEF5',
  },
  upiActionText: { fontSize: 11, fontWeight: '700', color: '#4A5A8A' },
  upiDeleteBtn: {
    width: 30,
    height: 30,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  upiAddRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  qrThumb: { width: 34, height: 34, borderRadius: 6, borderWidth: 1, borderColor: '#DEDEE3' },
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
