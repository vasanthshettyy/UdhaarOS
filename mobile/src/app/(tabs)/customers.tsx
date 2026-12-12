import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useRouter } from 'expo-router'
import ReminderDraftModal from '@/components/ReminderDraftModal'
import {
  AmountText,
  EmptyState,
  GroupedRow,
  GroupedSection,
  IosButton,
  ScreenHeader,
  SegmentedControl,
  Sheet,
  StatusPill,
} from '@/components/ios'
import { Palette, Radius, Type } from '@/constants/theme'
import { recordCashPayment, upsertCustomer } from '@/db/mutations'
import { getAllLedgerHistory, getCustomerDetail, getCustomers, useDbTick } from '@/db/queries'
import { getAppMeta } from '@/db/sqlite'
import {
  addDaysStr,
  getAllReminderRules,
  getFirstOfNextMonthStr,
  getLocalTodayStr,
  getNextSundayStr,
  getSuggestedReminders,
  saveReminderRules,
  type CustomerReminderRule,
  type ReminderFrequency,
  type SuggestedReminder,
} from '@/features/reminders/reminderRules'
import { evaluateCustomerTrust } from '@/features/credit/trustAdvisor'
import { localizePersonName } from '@/i18n/hindiLocalizer'
import { localizePersonNameKn } from '@/i18n/kannadaLocalizer'
import { useTranslation } from '@/i18n/LanguageContext'
import { formatINR, maskPhone } from '@/lib/format'
import type { Customer, LedgerEntry } from '@/types/contract'

export default function CustomersScreen() {
  const { t, displayName } = useTranslation()
  const router = useRouter()
  const tick = useDbTick()
  const [search, setSearch] = useState('')
  const [maskPii, setMaskPii] = useState(false)
  const [customers, setCustomers] = useState<Customer[]>([])
  const [entriesByCustomer, setEntriesByCustomer] = useState<Map<string, LedgerEntry[]>>(
    () => new Map(),
  )
  const [rulesMap, setRulesMap] = useState<Record<string, CustomerReminderRule>>({})
  const [suggested, setSuggested] = useState<SuggestedReminder[]>([])
  const [section, setSection] = useState<'customers' | 'reminders'>('customers')

  const [draftOpen, setDraftOpen] = useState(false)
  const [draftCustomer, setDraftCustomer] = useState<Customer | null>(null)
  const [draftSales, setDraftSales] = useState<LedgerEntry[]>([])
  const [draftRule, setDraftRule] = useState<CustomerReminderRule | null>(null)

  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkFilter, setBulkFilter] = useState<'WITH_BALANCE' | 'UNSCHEDULED'>('WITH_BALANCE')
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({})
  const [bulkFreq, setBulkFreq] = useState<ReminderFrequency>('WEEKLY')
  const [bulkDate, setBulkDate] = useState(() => getLocalTodayStr())
  const [bulkMinTrigger, setBulkMinTrigger] = useState('')

  const [addOpen, setAddOpen] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [creditLimit, setCreditLimit] = useState('5000')
  const [error, setError] = useState('')

  useEffect(() => {
    void Promise.all([
      getCustomers(''),
      getAppMeta<boolean>('maskPii'),
      getAllReminderRules(),
      getAllLedgerHistory(),
    ]).then(([list, mask, rules, ledger]) => {
      const q = search.trim().toLowerCase()
      const filteredList = q
        ? list.filter(
            (c) =>
              c.name.toLowerCase().includes(q) ||
              localizePersonNameKn(c.name).toLowerCase().includes(q) ||
              localizePersonName(c.name, 'hi').toLowerCase().includes(q) ||
              c.phone.includes(q),
          )
        : list
      const grouped = new Map<string, LedgerEntry[]>()
      for (const entry of ledger) {
        const arr = grouped.get(entry.customerId) ?? []
        arr.push(entry)
        grouped.set(entry.customerId, arr)
      }
      setEntriesByCustomer(grouped)
      setCustomers(filteredList)
      setMaskPii(mask === true)
      setRulesMap(rules)
      setSuggested(getSuggestedReminders(filteredList, rules, getLocalTodayStr(), ledger))
    })
  }, [search, tick])

  const openDraftForCustomer = async (customer: Customer) => {
    const detail = await getCustomerDetail(customer.id)
    setDraftCustomer(customer)
    setDraftSales(detail.entries)
    setDraftRule(rulesMap[customer.id] ?? null)
    setDraftOpen(true)
  }

  const bulkCandidates = customers.filter((c) => {
    if (c.balance <= 0) return false
    if (bulkFilter === 'UNSCHEDULED') return !rulesMap[c.id]
    return true
  })

  const handleSaveBulk = async () => {
    const ids = Object.keys(selectedIds).filter((id) => selectedIds[id])
    if (ids.length === 0) return
    const dateVal = /^\d{4}-\d{2}-\d{2}$/.test(bulkDate.trim())
      ? bulkDate.trim()
      : getLocalTodayStr()
    const parsedDate = new Date(`${dateVal}T00:00:00`)
    const triggerVal = bulkMinTrigger.trim() ? Number(bulkMinTrigger) : null
    const nowIso = new Date().toISOString()

    const rules: CustomerReminderRule[] = ids.map((customerId) => ({
      customerId,
      frequency: bulkFreq,
      nextDueDate: dateVal,
      dayOfWeek: bulkFreq === 'WEEKLY' ? parsedDate.getDay() : undefined,
      dayOfMonth: bulkFreq === 'MONTHLY' ? Math.min(28, parsedDate.getDate()) : undefined,
      minBalanceTrigger:
        triggerVal !== null && !Number.isNaN(triggerVal) ? triggerVal : null,
      updatedAt: nowIso,
    }))

    await saveReminderRules(rules)
    setSelectedIds({})
    setBulkOpen(false)
  }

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
          title={t('customers.title')}
          trailing={
            <IosButton label={t('customers.add')} onPress={() => setAddOpen(true)} compact />
          }
        />

        <SegmentedControl
          value={section}
          onChange={setSection}
          options={[
            { value: 'customers', label: t('customers.tabCustomers', { count: customers.length }) },
            { value: 'reminders', label: t('customers.tabReminders', { count: suggested.length }) },
          ]}
        />

        {section === 'reminders' ? (
          <>
            <IosButton
              label={t('customers.bulkSchedule')}
              onPress={() => {
                setBulkDate(getLocalTodayStr())
                setSelectedIds({})
                setBulkOpen(true)
              }}
              variant="secondary"
            />

            {suggested.length === 0 ? (
              <GroupedSection>
                <EmptyState
                  title={t('customers.noRemindersTitle')}
                  description={t('customers.noRemindersDesc')}
                />
              </GroupedSection>
            ) : (
              <View style={styles.suggestedCard}>
                <View style={styles.suggestedHeader}>
                  <Text style={styles.suggestedTitle}>
                    {t('customers.dueSuggested', { count: suggested.length })}
                  </Text>
                </View>

                {suggested.map((item, idx) => {
                  const badgeLabel =
                    item.status === 'OVERDUE'
                      ? t('reminder.overdue')
                      : item.status === 'DUE_TODAY'
                        ? t('reminder.dueToday')
                        : item.status === 'UPCOMING'
                          ? t('reminder.upcoming', { days: item.daysUntilDue ?? 1 })
                          : item.status === 'THRESHOLD'
                            ? t('reminder.threshold')
                            : t('reminder.suggested')
                  return (
                    <View
                      key={item.customer.id}
                      style={[styles.suggestedRow, idx > 0 && styles.rowBorder]}
                    >
                      <View style={styles.suggestedInfo}>
                        <Text style={styles.name}>{displayName(item.customer.name)}</Text>
                        <View style={styles.badgeLine}>
                          <StatusPill
                            label={badgeLabel}
                            tone={
                              item.status === 'OVERDUE' || item.status === 'DUE_TODAY'
                                ? 'danger'
                                : 'lowStock'
                            }
                          />
                          {item.rule && (
                            <StatusPill
                              label={
                                item.rule.frequency === 'ONCE'
                                  ? t('customers.once')
                                  : item.rule.frequency === 'WEEKLY'
                                    ? t('customers.weekly')
                                    : t('customers.monthly')
                              }
                              tone="online"
                            />
                          )}
                          <Text style={styles.pendingAmt}>
                            {formatINR(item.customer.balance)}
                          </Text>
                        </View>
                      </View>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        <Pressable
                          onPress={() =>
                            void recordCashPayment({
                              customerId: item.customer.id,
                              amount: item.customer.balance,
                              note: 'UPI / Cash settled',
                            })
                          }
                          style={styles.markPaidBtn}
                        >
                          <Text style={styles.markPaidText}>Mark Paid</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => void openDraftForCustomer(item.customer)}
                          style={styles.draftBtn}
                        >
                          <Text style={styles.draftBtnText}>{t('customers.draftAndSend')}</Text>
                        </Pressable>
                      </View>
                    </View>
                  )
                })}
              </View>
            )}
          </>
        ) : (
          <>
            <TextInput
              placeholder={t('customers.searchPlaceholder')}
              placeholderTextColor={Palette.textSecondary}
              value={search}
              onChangeText={setSearch}
              style={styles.searchInput}
            />

            <GroupedSection>
          {customers.length === 0 ? (
            <EmptyState
              title={t('customers.emptyTitle')}
              description={t('customers.emptyDesc')}
              actionLabel={t('customers.addCustomer')}
              onAction={() => setAddOpen(true)}
            />
          ) : (
            customers.map((c, index) => {
              const ratio =
                c.creditLimit > 0 ? Math.min(1, Math.max(0, c.balance / c.creditLimit)) : 0
              const overLimit = c.creditLimit > 0 && c.balance >= c.creditLimit
              const trust = evaluateCustomerTrust(c, entriesByCustomer.get(c.id) ?? [])
              const trustColor =
                trust.tier === 'Reliable'
                  ? '#15803D'
                  : trust.tier === 'Moderate'
                    ? '#B45309'
                    : '#B91C1C'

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
                        <View style={styles.nameTrustRow}>
                          <Text style={styles.name}>{displayName(c.name)}</Text>
                          <View style={[styles.trustPill, { borderColor: trustColor }]}>
                            <Text style={[styles.trustText, { color: trustColor }]}>
                              {trust.score} · {trust.tier === 'Reliable' ? t('trust.reliable') : trust.tier === 'Moderate' ? t('trust.moderate') : t('trust.highRisk')}
                            </Text>
                            {trust.suggestion && (
                              <View
                                style={[styles.adviceDot, { backgroundColor: trustColor }]}
                              />
                            )}
                          </View>
                        </View>
                        <Text style={styles.phone}>{maskPhone(c.phone, maskPii)}</Text>
                      </View>
                      <View style={styles.amountCol}>
                        <AmountText
                          value={c.balance}
                          tone={overLimit ? 'danger' : 'default'}
                        />
                        <Text style={styles.limitText}>
                          {t('customers.limitLabel', { amount: Math.round(c.creditLimit) })}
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
                          label={c.syncStatus === 'conflict' ? t('customers.conflict') : t('customers.pending')}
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
          </>
        )}
      </ScrollView>

      <Sheet visible={addOpen} title={t('customers.addCustomer')} onClose={() => setAddOpen(false)}>
        <ScrollView contentContainerStyle={styles.sheetBody}>
          <GroupedSection header="Details">
            <View style={styles.inputRow}>
              <Text style={styles.inputLabel}>{t('customers.name')}</Text>
              <TextInput
                placeholder="e.g. Ramesh Kumar"
                placeholderTextColor="#A1A1AA"
                value={name}
                onChangeText={setName}
                style={styles.inputField}
              />
            </View>
            <View style={[styles.inputRow, styles.rowBorder]}>
              <Text style={styles.inputLabel}>{t('customers.phone')}</Text>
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
              <Text style={styles.inputLabel}>{t('customers.creditLimit')}</Text>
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

          <IosButton label={t('customers.saveCustomer')} onPress={() => void handleSave()} />
        </ScrollView>
      </Sheet>

      <Sheet visible={bulkOpen} title={t('customers.bulkTitle')} onClose={() => setBulkOpen(false)}>
        <ScrollView contentContainerStyle={styles.sheetBody}>
          <Text style={styles.bulkLabel}>{t('customers.frequency')}</Text>
          <View style={styles.freqRow}>
            {(['ONCE', 'WEEKLY', 'MONTHLY'] as ReminderFrequency[]).map((f) => {
              const active = bulkFreq === f
              return (
                <Pressable
                  key={f}
                  onPress={() => setBulkFreq(f)}
                  style={[styles.freqBtn, active && styles.freqBtnActive]}
                >
                  <Text style={[styles.freqText, active && styles.freqTextActive]}>
                    {f === 'ONCE' ? t('customers.once') : f === 'WEEKLY' ? t('customers.weekly') : t('customers.monthly')}
                  </Text>
                </Pressable>
              )
            })}
          </View>

          <Text style={styles.bulkLabel}>{t('customers.nextDueDate')}</Text>
          <View style={styles.freqRow}>
            <Pressable onPress={() => setBulkDate(getLocalTodayStr())} style={styles.presetChip}>
              <Text style={styles.presetChipText}>{t('customers.today')}</Text>
            </Pressable>
            <Pressable onPress={() => setBulkDate(addDaysStr(3))} style={styles.presetChip}>
              <Text style={styles.presetChipText}>{t('customers.plus3Days')}</Text>
            </Pressable>
            <Pressable onPress={() => setBulkDate(getNextSundayStr())} style={styles.presetChip}>
              <Text style={styles.presetChipText}>{t('customers.nextSun')}</Text>
            </Pressable>
            <Pressable
              onPress={() => setBulkDate(getFirstOfNextMonthStr())}
              style={styles.presetChip}
            >
              <Text style={styles.presetChipText}>{t('customers.firstMonth')}</Text>
            </Pressable>
          </View>

          <TextInput
            placeholder="YYYY-MM-DD"
            placeholderTextColor="#A1A1AA"
            value={bulkDate}
            onChangeText={setBulkDate}
            style={styles.bulkInput}
          />

          <TextInput
            placeholder="Min pending ₹ trigger (optional)"
            placeholderTextColor="#A1A1AA"
            keyboardType="numeric"
            value={bulkMinTrigger}
            onChangeText={setBulkMinTrigger}
            style={styles.bulkInput}
          />

          <View style={styles.bulkFilterRow}>
            <Pressable
              onPress={() => setBulkFilter('WITH_BALANCE')}
              style={[
                styles.presetChip,
                bulkFilter === 'WITH_BALANCE' && styles.freqBtnActive,
              ]}
            >
                <Text
                style={[
                  styles.presetChipText,
                  bulkFilter === 'WITH_BALANCE' && styles.freqTextActive,
                ]}
              >
                {t('customers.allWithBalance')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setBulkFilter('UNSCHEDULED')}
              style={[
                styles.presetChip,
                bulkFilter === 'UNSCHEDULED' && styles.freqBtnActive,
              ]}
            >
              <Text
                style={[
                  styles.presetChipText,
                  bulkFilter === 'UNSCHEDULED' && styles.freqTextActive,
                ]}
              >
                {t('customers.unscheduled')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                const next: Record<string, boolean> = {}
                for (const c of bulkCandidates) next[c.id] = true
                setSelectedIds(next)
              }}
              style={styles.presetChip}
            >
              <Text style={styles.presetChipText}>{t('customers.selectAll')}</Text>
            </Pressable>
          </View>

          <GroupedSection>
            {bulkCandidates.map((c, idx) => {
              const checked = Boolean(selectedIds[c.id])
              return (
                <GroupedRow
                  key={c.id}
                  showSeparator={idx > 0}
                  onPress={() =>
                    setSelectedIds((prev) => ({ ...prev, [c.id]: !prev[c.id] }))
                  }
                >
                  <View style={styles.checkRow}>
                    <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
                      {checked && <Text style={styles.checkMark}>✓</Text>}
                    </View>
                    <Text style={styles.name}>{displayName(c.name)}</Text>
                  </View>
                  <AmountText value={c.balance} />
                </GroupedRow>
              )
            })}
          </GroupedSection>

          <IosButton
            label={t('customers.saveSchedule', { count: Object.values(selectedIds).filter(Boolean).length })}
            onPress={() => void handleSaveBulk()}
          />
        </ScrollView>
      </Sheet>

      <ReminderDraftModal
        visible={draftOpen}
        onClose={() => setDraftOpen(false)}
        customer={draftCustomer}
        recentSales={draftSales}
        rule={draftRule}
        maskPii={maskPii}
      />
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
  nameTrustRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  trustPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: '#FFFFFF',
  },
  trustText: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  adviceDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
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
  headerBtns: {
    flexDirection: 'row',
    gap: 8,
  },
  suggestedCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 10,
    overflow: 'hidden',
  },
  suggestedHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#F5F5F7',
    borderBottomWidth: 1,
    borderColor: '#DEDEE3',
  },
  suggestedTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4A5A8A',
    letterSpacing: 1,
  },
  suggestedToggle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4A5A8A',
  },
  suggestedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  suggestedInfo: {
    flex: 1,
    gap: 4,
  },
  badgeLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  pendingAmt: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4A5A8A',
    fontVariant: ['tabular-nums'],
  },
  draftBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 6,
    backgroundColor: '#4A5A8A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  draftBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  markPaidBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#15803D',
    backgroundColor: '#ECFDF5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  markPaidText: { fontSize: 12, fontWeight: '700', color: '#15803D' },
  bulkLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#62626A',
    letterSpacing: 1,
  },
  freqRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  freqBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  freqBtnActive: {
    backgroundColor: '#4A5A8A',
    borderColor: '#4A5A8A',
  },
  freqText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4A5A8A',
  },
  freqTextActive: {
    color: '#F5F5F7',
  },
  presetChip: {
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#4A5A8A',
  },
  bulkInput: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#FFFFFF',
    fontSize: 13,
    color: '#4A5A8A',
  },
  bulkFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    backgroundColor: '#4A5A8A',
    borderColor: '#4A5A8A',
  },
  checkMark: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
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
