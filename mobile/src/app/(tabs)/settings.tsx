import { useEffect, useState } from 'react'
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native'
import * as LocalAuthentication from 'expo-local-authentication'
import {
  GroupedRow,
  GroupedSection,
  IosButton,
  ScreenHeader,
  SegmentedControl,
} from '@/components/ios'
import { Palette, Radius, Type } from '@/constants/theme'
import { useDbTick } from '@/db/queries'
import { clearLocalDatabase, seedSampleKiranaStore } from '@/db/seed'
import { getAppMeta, setAppMeta } from '@/db/sqlite'
import { loginMerchant, registerMerchant } from '@/lib/api'
import { clearAuthSession, getMerchantProfile, saveAuthSession } from '@/lib/authStore'
import { runSync } from '@/sync/engine'
import {
  replayLastSyncedPacket,
  toggleSimulateOffline,
  triggerDemoConflict,
} from '@/sync/simulator'

export default function SettingsScreen() {
  const tick = useDbTick()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [shopName, setShopName] = useState('')
  const [email, setEmail] = useState('')
  const [upiId, setUpiId] = useState('')
  const [password, setPassword] = useState('')
  const [profile, setProfile] = useState(() => getMerchantProfile())
  const [simOffline, setSimOffline] = useState(false)
  const [maskPii, setMaskPii] = useState(false)
  const [bioLock, setBioLock] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  useEffect(() => {
    setProfile(getMerchantProfile())
    void Promise.all([
      getAppMeta<boolean>('simulateOffline'),
      getAppMeta<boolean>('maskPii'),
      getAppMeta<boolean>('bioLock'),
    ]).then(([sim, mask, bio]) => {
      setSimOffline(sim === true)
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
      setStatusMsg(err instanceof Error ? err.message : 'Sign in failed.')
    }
  }

  const handleSignOut = async () => {
    await clearAuthSession()
    setProfile(null)
    setStatusMsg('Signed out.')
  }

  const handleToggleBioLock = async () => {
    if (!bioLock) {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Enable Udhaar OS lock',
      })
      if (!result.success) return
    }
    await setAppMeta('bioLock', !bioLock)
    setBioLock(!bioLock)
  }

  const handleReplay = async () => {
    try {
      const res = await replayLastSyncedPacket()
      setStatusMsg(`Replay result: ${res.status}`)
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Replay failed.')
    }
  }

  const handleInjectConflict = async () => {
    try {
      await triggerDemoConflict()
      setStatusMsg('Conflict created for demo.')
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Could not create conflict.')
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.body}>
      <ScreenHeader title="Settings" />

      {statusMsg && (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>{statusMsg}</Text>
        </View>
      )}

      <GroupedSection header="Shop account & sync">
        {profile ? (
          <View style={styles.profileBlock}>
            <Text style={styles.profileName}>{profile.shopName}</Text>
            <Text style={styles.profileMeta}>
              {profile.email} · {profile.upiId}
            </Text>
            <View style={styles.profileAction}>
              <IosButton
                label="Sign out"
                variant="secondary"
                compact
                onPress={() => void handleSignOut()}
              />
            </View>
          </View>
        ) : (
          <View style={styles.formBlock}>
            <SegmentedControl
              value={mode}
              onChange={setMode}
              options={[
                { value: 'login', label: 'Sign in' },
                { value: 'register', label: 'Create account' },
              ]}
            />

            {mode === 'register' && (
              <TextInput
                placeholder="Shop name"
                placeholderTextColor={Palette.textSecondary}
                value={shopName}
                onChangeText={setShopName}
                style={styles.input}
              />
            )}
            <TextInput
              placeholder="Email"
              placeholderTextColor={Palette.textSecondary}
              autoCapitalize="none"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              style={styles.input}
            />
            {mode === 'register' && (
              <TextInput
                placeholder="UPI ID (shop@upi)"
                placeholderTextColor={Palette.textSecondary}
                autoCapitalize="none"
                value={upiId}
                onChangeText={setUpiId}
                style={styles.input}
              />
            )}
            <TextInput
              placeholder="Password"
              placeholderTextColor={Palette.textSecondary}
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              style={styles.input}
            />
            <IosButton
              label={mode === 'login' ? 'Sign in and sync' : 'Create account and sync'}
              onPress={() => void handleAuth()}
            />
          </View>
        )}
      </GroupedSection>

      <GroupedSection header="Privacy & lock">
        <GroupedRow>
          <Text style={styles.rowLabel}>Biometric / PIN lock</Text>
          <Switch
            value={bioLock}
            onValueChange={() => void handleToggleBioLock()}
            trackColor={{ true: Palette.tint, false: Palette.surfaceSecondary }}
          />
        </GroupedRow>
        <GroupedRow showSeparator>
          <Text style={styles.rowLabel}>Mask phone numbers</Text>
          <Switch
            value={maskPii}
            onValueChange={() => void setAppMeta('maskPii', !maskPii)}
            trackColor={{ true: Palette.tint, false: Palette.surfaceSecondary }}
          />
        </GroupedRow>
      </GroupedSection>

      <GroupedSection header="Demo tools">
        <GroupedRow onPress={() => void seedSampleKiranaStore()}>
          <Text style={styles.rowLabel}>Load sample store</Text>
        </GroupedRow>
        <GroupedRow showSeparator onPress={() => void toggleSimulateOffline()}>
          <Text style={styles.rowLabel}>Simulate offline</Text>
          <Text style={[styles.rowValue, simOffline && styles.lowStockText]}>
            {simOffline ? 'On' : 'Off'}
          </Text>
        </GroupedRow>
        <GroupedRow showSeparator onPress={() => void handleReplay()}>
          <Text style={styles.rowLabel}>Replay last packet</Text>
        </GroupedRow>
        <GroupedRow showSeparator onPress={() => void handleInjectConflict()}>
          <Text style={styles.rowLabel}>Create conflict</Text>
        </GroupedRow>
        <GroupedRow showSeparator onPress={() => void clearLocalDatabase()}>
          <Text style={[styles.rowLabel, styles.dangerText]}>Clear local data</Text>
        </GroupedRow>
      </GroupedSection>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  body: {
    paddingHorizontal: 16,
    paddingBottom: 32,
    gap: 20,
  },
  banner: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radius.md,
    backgroundColor: Palette.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Palette.hairline,
  },
  bannerText: {
    ...Type.footnote,
    color: Palette.text,
  },
  profileBlock: {
    padding: 16,
    gap: 4,
  },
  profileName: {
    ...Type.headline,
    color: Palette.text,
  },
  profileMeta: {
    ...Type.footnote,
    color: Palette.textSecondary,
  },
  profileAction: {
    marginTop: 10,
    alignSelf: 'flex-start',
  },
  formBlock: {
    padding: 16,
    gap: 10,
  },
  input: {
    minHeight: 44,
    paddingHorizontal: 12,
    backgroundColor: Palette.background,
    borderRadius: Radius.sm,
    ...Type.body,
    color: Palette.text,
  },
  rowLabel: {
    ...Type.body,
    color: Palette.text,
  },
  rowValue: {
    ...Type.body,
    color: Palette.textSecondary,
  },
  lowStockText: {
    color: Palette.lowStock,
    fontWeight: '600',
  },
  dangerText: {
    color: Palette.danger,
  },
})
