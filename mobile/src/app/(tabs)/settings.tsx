import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import * as Linking from 'expo-linking'
import * as LocalAuthentication from 'expo-local-authentication'
import * as WebBrowser from 'expo-web-browser'
import { useDbTick } from '@/db/queries'
import { deleteAppMeta, getAppMeta, setAppMeta } from '@/db/sqlite'
import { API_BASE, loginMerchant, registerMerchant } from '@/lib/api'
import { clearAuthSession, getMerchantProfile, saveAuthSession } from '@/lib/authStore'
import { runSync } from '@/sync/engine'

export default function SettingsScreen() {
  const tick = useDbTick()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [shopName, setShopName] = useState('')
  const [email, setEmail] = useState('')
  const [upiId, setUpiId] = useState('')
  const [password, setPassword] = useState('')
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
    await deleteAppMeta('lastSyncAt')
    setProfile(null)
    setEmail('')
    setPassword('')
    setStatusMsg('Signed out. You can now sign in with another account.')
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
        <Text style={styles.sectionTitle}>MERCHANT PROFILE</Text>
        {profile ? (
          <View style={styles.profileBox}>
            <Text style={styles.profileName}>{profile.shopName}</Text>
            <Text style={styles.profileMeta}>
              {profile.email} • {profile.upiId || 'No UPI ID'}
            </Text>
            <Pressable onPress={() => void handleSignOut()} style={styles.signOutBtn}>
              <Text style={styles.signOutText}>SIGN OUT &amp; SWITCH ACCOUNT</Text>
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
                  LOGIN
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setMode('register')}
                style={[styles.segBtn, mode === 'register' && styles.segActive]}
              >
                <Text style={[styles.segText, mode === 'register' && styles.segTextActive]}>
                  REGISTER
                </Text>
              </Pressable>
            </View>

            {mode === 'register' && (
              <TextInput
                placeholder="Shop Name"
                value={shopName}
                onChangeText={setShopName}
                style={styles.input}
              />
            )}
            <TextInput
              placeholder="Email"
              autoCapitalize="none"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              style={styles.input}
            />
            {mode === 'register' && (
              <TextInput
                placeholder="UPI ID (shop@upi)"
                autoCapitalize="none"
                value={upiId}
                onChangeText={setUpiId}
                style={styles.input}
              />
            )}
            <TextInput
              placeholder="Password (min 6 chars)"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              style={styles.input}
            />
            <Pressable onPress={() => void handleAuth()} style={styles.primaryBtn}>
              <Text style={styles.primaryText}>
                {mode === 'login' ? 'SIGN IN & SYNC' : 'REGISTER & SYNC'}
              </Text>
            </Pressable>

            <Pressable onPress={() => void handleGoogleLogin()} style={styles.secondaryBtn}>
              <Text style={styles.secondaryText}>CONTINUE WITH GOOGLE</Text>
            </Pressable>
          </View>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>PRIVACY &amp; LOCK</Text>
        <Pressable onPress={() => void handleToggleBioLock()} style={styles.secondaryBtn}>
          <Text style={styles.secondaryText}>
            BIOMETRIC / PIN LOCK: {bioLock ? 'ON' : 'OFF'}
          </Text>
        </Pressable>
        <Pressable onPress={() => void setAppMeta('maskPii', !maskPii)} style={styles.secondaryBtn}>
          <Text style={styles.secondaryText}>
            MASK CUSTOMER PHONES: {maskPii ? 'ON' : 'OFF'}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F6F2' },
  body: { padding: 16, gap: 14 },
  banner: {
    padding: 12,
    backgroundColor: '#141413',
    borderRadius: 6,
  },
  bannerText: { color: '#F7F6F2', fontSize: 12, fontWeight: '600' },
  card: {
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E2DA',
    borderRadius: 6,
    gap: 10,
  },
  sectionTitle: { fontSize: 11, fontWeight: '700', color: '#6B675E', letterSpacing: 1 },
  profileBox: { gap: 6 },
  profileName: { fontSize: 16, fontWeight: '700', color: '#141413' },
  profileMeta: { fontSize: 12, color: '#6B675E' },
  form: { gap: 10 },
  segment: {
    flexDirection: 'row',
    padding: 4,
    backgroundColor: '#F7F6F2',
    borderWidth: 1,
    borderColor: '#E5E2DA',
    borderRadius: 6,
  },
  segBtn: { flex: 1, minHeight: 40, justifyContent: 'center', alignItems: 'center', borderRadius: 4 },
  segActive: { backgroundColor: '#141413' },
  segText: { fontSize: 12, fontWeight: '700', color: '#6B675E' },
  segTextActive: { color: '#F7F6F2' },
  input: {
    minHeight: 48,
    paddingHorizontal: 12,
    backgroundColor: '#F7F6F2',
    borderWidth: 1,
    borderColor: '#E5E2DA',
    borderRadius: 6,
    fontSize: 14,
  },
  primaryBtn: {
    minHeight: 48,
    backgroundColor: '#D9480F',
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  secondaryBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    backgroundColor: '#F7F6F2',
    borderWidth: 1,
    borderColor: '#E5E2DA',
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryText: { fontSize: 12, fontWeight: '700', color: '#141413' },
  signOutBtn: {
    minHeight: 48,
    paddingHorizontal: 12,
    marginTop: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D9480F',
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  signOutText: { fontSize: 12, fontWeight: '700', color: '#D9480F' },
})
