import { useEffect, useState } from 'react'
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useRouter } from 'expo-router'
import {
  AmountText,
  EmptyState,
  GroupedRow,
  GroupedSection,
  IosButton,
  ScreenHeader,
  Sheet,
  StatusPill,
} from '@/components/ios'
import { Palette, Radius, Type } from '@/constants/theme'
import { upsertCustomer } from '@/db/mutations'
import { getCustomers, useDbTick } from '@/db/queries'
import { getAppMeta } from '@/db/sqlite'
import { maskPhone } from '@/lib/format'
import type { Customer } from '@/types/contract'

export default function CustomersScreen() {
  const router = useRouter()
  const tick = useDbTick()
  const [search, setSearch] = useState('')
  const [maskPii, setMaskPii] = useState(false)
  const [customers, setCustomers] = useState<Customer[]>([])
  const [addOpen, setAddOpen] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [creditLimit, setCreditLimit] = useState('5000')
  const [error, setError] = useState('')

  useEffect(() => {
    void Promise.all([getCustomers(search), getAppMeta<boolean>('maskPii')]).then(
      ([list, mask]) => {
        setCustomers(list)
        setMaskPii(mask === true)
      },
    )
  }, [search, tick])

  const handleSave = async () => {
    if (!name.trim()) {
      setError('Enter a customer name.')
      return
    }
    if (!/^[6-9]\d{9}$/.test(phone.trim())) {
      setError('Enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.')
      return
    }
    setError('')
    await upsertCustomer({
      name: name.trim(),
      phone: phone.trim(),
      creditLimit: Math.max(0, Number(creditLimit) || 0),
    })
    setName('')
    setPhone('')
    setCreditLimit('5000')
    setAddOpen(false)
  }

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.body}>
        <ScreenHeader
          title="Customers"
          trailing={
            <IosButton label="Add" onPress={() => setAddOpen(true)} compact />
          }
        />

        <TextInput
          placeholder="Search name or phone"
          placeholderTextColor={Palette.textSecondary}
          value={search}
          onChangeText={setSearch}
          style={styles.searchInput}
        />

        <GroupedSection>
          {customers.length === 0 ? (
            <EmptyState
              title="No customers found"
              description="Add a customer to start tracking udhaar and payments."
              actionLabel="Add customer"
              onAction={() => setAddOpen(true)}
            />
          ) : (
            customers.map((c, index) => {
              const ratio =
                c.creditLimit > 0 ? Math.min(1, Math.max(0, c.balance / c.creditLimit)) : 0
              const overLimit = c.creditLimit > 0 && c.balance >= c.creditLimit

              return (
                <GroupedRow
                  key={c.id}
                  showSeparator={index > 0}
                  onPress={() =>
                    router.push({ pathname: '/customer/[id]', params: { id: c.id } })
                  }
                >
                  <View style={styles.rowBody}>
                    <View style={styles.topRow}>
                      <View style={styles.infoCol}>
                        <Text style={styles.name}>{c.name}</Text>
                        <Text style={styles.phone}>{maskPhone(c.phone, maskPii)}</Text>
                      </View>
                      <View style={styles.amountCol}>
                        <AmountText
                          value={c.balance}
                          tone={overLimit ? 'danger' : 'default'}
                        />
                        <Text style={styles.limitText}>
                          Limit {Math.round(c.creditLimit)}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.barRow}>
                      <View style={styles.barTrack}>
                        <View
                          style={[
                            styles.barFill,
                            {
                              width: `${Math.round(ratio * 100)}%`,
                              backgroundColor: overLimit
                                ? Palette.danger
                                : ratio >= 0.8
                                  ? Palette.lowStock
                                  : Palette.tint,
                            },
                          ]}
                        />
                      </View>
                      {c.syncStatus !== 'synced' && (
                        <StatusPill
                          label={c.syncStatus === 'conflict' ? 'Conflict' : 'Pending'}
                          tone={c.syncStatus === 'conflict' ? 'danger' : 'pending'}
                        />
                      )}
                    </View>
                  </View>
                </GroupedRow>
              )
            })
          )}
        </GroupedSection>
      </ScrollView>

      <Sheet visible={addOpen} title="Add customer" onClose={() => setAddOpen(false)}>
        <ScrollView contentContainerStyle={styles.sheetBody}>
          <GroupedSection header="Details">
            <View style={styles.inputRow}>
              <Text style={styles.inputLabel}>Name</Text>
              <TextInput
                placeholder="e.g. Ramesh Kumar"
                placeholderTextColor="#A1A1AA"
                value={name}
                onChangeText={setName}
                style={styles.inputField}
              />
            </View>
            <View style={[styles.inputRow, styles.rowBorder]}>
              <Text style={styles.inputLabel}>Phone</Text>
              <TextInput
                placeholder="10-digit (6-9...)"
                placeholderTextColor="#A1A1AA"
                keyboardType="phone-pad"
                maxLength={10}
                value={phone}
                onChangeText={(val) => setPhone(val.replace(/\D/g, '').slice(0, 10))}
                style={styles.inputField}
              />
            </View>
            <View style={[styles.inputRow, styles.rowBorder]}>
              <Text style={styles.inputLabel}>Credit limit</Text>
              <TextInput
                placeholder="e.g. 5000"
                placeholderTextColor="#A1A1AA"
                keyboardType="numeric"
                value={creditLimit}
                onChangeText={setCreditLimit}
                style={styles.inputField}
              />
            </View>
          </GroupedSection>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <IosButton label="Save customer" onPress={() => void handleSave()} />
        </ScrollView>
      </Sheet>
    </View>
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
    gap: 14,
  },
  searchInput: {
    minHeight: 44,
    paddingHorizontal: 14,
    backgroundColor: Palette.surfaceSecondary,
    borderRadius: Radius.md,
    ...Type.body,
    color: Palette.text,
  },
  rowBody: {
    flex: 1,
    gap: 8,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  infoCol: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...Type.body,
    fontWeight: '500',
    color: Palette.text,
  },
  phone: {
    ...Type.footnote,
    color: Palette.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  amountCol: {
    alignItems: 'flex-end',
    gap: 2,
  },
  limitText: {
    ...Type.caption,
    color: Palette.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  barTrack: {
    flex: 1,
    height: 4,
    borderRadius: Radius.pill,
    backgroundColor: Palette.surfaceSecondary,
    overflow: 'hidden',
  },
  barFill: {
    height: 4,
    borderRadius: Radius.pill,
  },
  sheetBody: {
    padding: 16,
    gap: 16,
  },
  inputRow: {
    minHeight: 48,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  inputLabel: {
    width: 96,
    ...Type.body,
    color: Palette.text,
  },
  inputField: {
    flex: 1,
    ...Type.body,
    color: Palette.text,
    textAlign: 'right',
    minHeight: 44,
  },
  errorText: {
    ...Type.footnote,
    color: Palette.danger,
    paddingHorizontal: 4,
  },
})
