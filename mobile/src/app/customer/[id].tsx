import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useLocalSearchParams, useRouter } from 'expo-router'
import ReminderDraftModal from '@/components/ReminderDraftModal'
import {
  AmountText,
  EmptyState,
  GroupedRow,
  GroupedSection,
  IosButton,
  Sheet,
  StatusPill,
} from '@/components/ios'
import { Palette, Type } from '@/constants/theme'
import { recordCashPayment, upsertCustomer } from '@/db/mutations'
import { getCustomerDetail, useDbTick } from '@/db/queries'
import { evaluateCustomerTrust } from '@/features/credit/trustAdvisor'
import {
  addDaysStr,
  deleteReminderRule,
  getAllReminderRules,
  getLocalTodayStr,
  saveReminderRules,
  type CustomerReminderRule,
  type ReminderFrequency,
} from '@/features/reminders/reminderRules'
import { useTranslation } from '@/i18n/LanguageContext'
import { formatTime } from '@/lib/format'
import type { Customer, LedgerEntry } from '@/types/contract'

export default function CustomerDetailScreen() {
  const { t, displayName } = useTranslation()
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const tick = useDbTick()
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [entries, setEntries] = useState<LedgerEntry[]>([])
  const [reminderOpen, setReminderOpen] = useState(false)
  const [savedRule, setSavedRule] = useState<CustomerReminderRule | null>(null)
  const [frequency, setFrequency] = useState<ReminderFrequency>('WEEKLY')
  const [dueDate, setDueDate] = useState('')
  const [minTrigger, setMinTrigger] = useState('')
  const [editingRule, setEditingRule] = useState(false)
  const [ruleStatusMsg, setRuleStatusMsg] = useState<string | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [editName, setEditName] = useState('')
  const [editPhone, setEditPhone] = useState('')
  const [editLimit, setEditLimit] = useState('')
  const [editError, setEditError] = useState('')

  useEffect(() => {
    if (!id) return
    void Promise.all([
      getCustomerDetail(id),
      getAllReminderRules(),
    ]).then(([detail, rulesMap]) => {
      const rule = rulesMap[id] ?? null
      setCustomer(detail.customer)
      setEntries(detail.entries)
      setSavedRule(rule)
      setFrequency(rule?.frequency ?? 'WEEKLY')
      setDueDate(rule?.nextDueDate ?? getLocalTodayStr())
      setMinTrigger(rule?.minBalanceTrigger != null ? String(rule.minBalanceTrigger) : '')
    })
  }, [id, tick])

  if (!customer) {
    return (
      <View style={styles.container}>
        <View style={styles.navBar}>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name="chevron-back" size={16} color={Palette.tint} />
            <Text style={styles.backText}>{t('customerDetail.back')}</Text>
          </Pressable>
        </View>
        <EmptyState
          title={t('customerDetail.notFound')}
          description={t('customerDetail.notFoundDesc')}
          actionLabel={t('customerDetail.goBack')}
          onAction={() => router.back()}
        />
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <View style={styles.navBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={16} color={Palette.tint} />
          <Text style={styles.backText}>{t('customerDetail.back')}</Text>
        </Pressable>
        <Text style={styles.navTitle} numberOfLines={1}>
          {displayName(customer.name)}
        </Text>
        <Pressable
          onPress={() => {
            setEditName(customer.name)
            setEditPhone(customer.phone)
            setEditLimit(String(Math.round(customer.creditLimit)))
            setEditError('')
            setEditOpen(true)
          }}
          style={styles.backBtn}
        >
          <Ionicons name="create-outline" size={16} color={Palette.tint} />
          <Text style={styles.backText}>{t('settings.edit') ?? 'Edit'}</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <GroupedSection>
          <View style={styles.balanceBlock}>
            <Text style={styles.balanceLabel}>{t('customerDetail.outstanding')}</Text>
            <AmountText value={customer.balance} size="hero" />
            <Text style={styles.meta}>
              {customer.phone} · {t('customers.limitLabel', { amount: Math.round(customer.creditLimit) })}
            </Text>
          </View>
          {customer.balance > 0 && (
            <View style={[styles.actionWrap, { gap: 8 }]}>
              <IosButton
                label={t('reminder.sendItemized')}
                onPress={() => setReminderOpen(true)}
              />
              <IosButton
                label={`Mark Paid (₹${customer.balance.toFixed(0)})`}
                onPress={() =>
                  void recordCashPayment({
                    customerId: customer.id,
                    amount: customer.balance,
                    note: 'UPI / Cash settled',
                  })
                }
                variant="secondary"
              />
            </View>
          )}
        </GroupedSection>

        {(() => {
          if (entries.length === 0 && customer.balance <= 0) {
            return (
              <GroupedSection header={t('trust.creditHealth')}>
                <View style={styles.trustCard}>
                  <View style={styles.trustHeader}>
                    <Text style={[styles.trustScore, { color: '#6E6B64' }]}>0 / 100</Text>
                    <View style={[styles.tierBadge, { borderColor: '#E5E2DA' }]}>
                      <Text style={[styles.tierText, { color: '#6E6B64' }]}>
                        {t('customerDetail.noTx')}
                      </Text>
                    </View>
                  </View>
                </View>
              </GroupedSection>
            )
          }
          const trust = evaluateCustomerTrust(customer, entries)
          const trustColor =
            trust.tier === 'Reliable'
              ? '#15803D'
              : trust.tier === 'Moderate'
                ? '#B45309'
                : '#B91C1C'
          const scorePct = Math.max(0, Math.min(100, trust.score))

          const handleApplyLimit = async () => {
            if (!trust.suggestion) return
            await upsertCustomer({
              id: customer.id,
              name: customer.name,
              phone: customer.phone,
              creditLimit: trust.suggestion.recommendedLimit,
            })
          }

          const tierLabel =
            trust.tier === 'Reliable'
              ? t('trust.reliable')
              : trust.tier === 'Moderate'
                ? t('trust.moderate')
                : t('trust.highRisk')

          return (
            <GroupedSection header={t('trust.creditHealth')}>
              <View style={styles.trustCard}>
                <View style={styles.trustHeader}>
                  <Text style={[styles.trustScore, { color: trustColor }]}>
                    {trust.score} / 100
                  </Text>
                  <View style={[styles.tierBadge, { borderColor: trustColor }]}>
                    <Text style={[styles.tierText, { color: trustColor }]}>{tierLabel}</Text>
                  </View>
                </View>

                <View style={styles.utilTrack}>
                  <View
                    style={[
                      styles.utilFill,
                      { width: `${scorePct}%`, backgroundColor: trustColor },
                    ]}
                  />
                </View>

                <Text style={styles.trustReason}>{trust.reason}</Text>

                {trust.suggestion && (
                  <View style={styles.adviceBox}>
                    <Text style={styles.adviceNote}>{trust.suggestion.note}</Text>
                    <Pressable
                      onPress={() => void handleApplyLimit()}
                      style={styles.adviceBtn}
                    >
                      <Text style={styles.adviceBtnText}>
                        {t('trust.apply', { label: trust.suggestion.label })}
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
            </GroupedSection>
          )
        })()}

        {customer.balance > 0 && (() => {
          const handleSaveRule = async () => {
            setRuleStatusMsg(null)
            const trimmedDate = dueDate.trim() || getLocalTodayStr()
            if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
              setRuleStatusMsg('Use YYYY-MM-DD format for due date.')
              return
            }
            const parsedDate = new Date(`${trimmedDate}T00:00:00`)
            const parsedTrigger = minTrigger.trim() ? Number(minTrigger) : null
            await saveReminderRules([
              {
                customerId: customer.id,
                frequency,
                nextDueDate: trimmedDate,
                dayOfWeek: frequency === 'WEEKLY' ? parsedDate.getDay() : undefined,
                dayOfMonth:
                  frequency === 'MONTHLY' ? Math.min(28, parsedDate.getDate()) : undefined,
                minBalanceTrigger:
                  parsedTrigger !== null && !Number.isNaN(parsedTrigger) ? parsedTrigger : null,
                updatedAt: new Date().toISOString(),
              },
            ])
            setEditingRule(false)
            setRuleStatusMsg('Reminder rule saved.')
          }
          const handleClearRule = async () => {
            await deleteReminderRule(customer.id)
            setDueDate(getLocalTodayStr())
            setMinTrigger('')
            setEditingRule(false)
            setRuleStatusMsg('Reminder cleared.')
          }
          return (
            <GroupedSection header={t('reminder.paymentReminder')}>
              <View style={styles.reminderCard}>
                <View style={styles.ruleTopRow}>
                  {savedRule ? (
                    <StatusPill
                      label={`${
                        savedRule.frequency === 'ONCE'
                          ? t('customers.once')
                          : savedRule.frequency === 'WEEKLY'
                            ? t('customers.weekly')
                            : t('customers.monthly')
                      } • ${savedRule.nextDueDate}`}
                      tone={savedRule.nextDueDate <= getLocalTodayStr() ? 'danger' : 'online'}
                    />
                  ) : (
                    <Text style={styles.fieldHint}>{t('reminder.noSchedule')}</Text>
                  )}
                  <Pressable onPress={() => setEditingRule((prev) => !prev)}>
                    <Text style={styles.editLink}>
                      {editingRule ? t('reminder.close') : t('reminder.editSchedule')}
                    </Text>
                  </Pressable>
                </View>

                {editingRule && (
                  <>
                    <View style={styles.presetRow}>
                      {(['ONCE', 'WEEKLY', 'MONTHLY'] as ReminderFrequency[]).map((f) => {
                        const active = frequency === f
                        return (
                          <Pressable
                            key={f}
                            onPress={() => setFrequency(f)}
                            style={[styles.presetBtn, active && styles.presetBtnActive]}
                          >
                            <Text style={[styles.presetText, active && styles.presetTextActive]}>
                              {f === 'ONCE' ? t('customers.once') : f === 'WEEKLY' ? t('customers.weekly') : t('customers.monthly')}
                            </Text>
                          </Pressable>
                        )
                      })}
                    </View>

                    <View style={styles.presetRow}>
                      <Pressable
                        onPress={() => setDueDate(getLocalTodayStr())}
                        style={styles.presetBtn}
                      >
                        <Text style={styles.presetText}>{t('customers.today')}</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => setDueDate(addDaysStr(3))}
                        style={styles.presetBtn}
                      >
                        <Text style={styles.presetText}>{t('customers.plus3Days')}</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => setDueDate(addDaysStr(7))}
                        style={styles.presetBtn}
                      >
                        <Text style={styles.presetText}>+7D</Text>
                      </Pressable>
                    </View>

                    <TextInput
                      placeholder="Custom due date (YYYY-MM-DD)"
                      placeholderTextColor="#A1A1AA"
                      value={dueDate}
                      onChangeText={setDueDate}
                      style={styles.ruleInput}
                    />

                    <TextInput
                      placeholder="Alert when due ≥ ₹ (e.g. 1000)"
                      placeholderTextColor="#A1A1AA"
                      keyboardType="numeric"
                      value={minTrigger}
                      onChangeText={setMinTrigger}
                      style={styles.ruleInput}
                    />

                    <View style={styles.ruleActions}>
                      <Pressable onPress={() => void handleSaveRule()} style={styles.saveRuleBtn}>
                        <Text style={styles.saveRuleText}>{t('reminder.saveReminder')}</Text>
                      </Pressable>
                      <Pressable onPress={() => void handleClearRule()} style={styles.clearRuleBtn}>
                        <Text style={styles.clearRuleText}>{t('reminder.clear')}</Text>
                      </Pressable>
                    </View>
                  </>
                )}

                {ruleStatusMsg && <Text style={styles.ruleMsg}>{ruleStatusMsg}</Text>}
              </View>
            </GroupedSection>
          )
        })()}

        <GroupedSection header={t('customerDetail.ledger', { count: entries.length })}>
          {entries.length === 0 ? (
            <GroupedRow>
              <Text style={styles.meta}>{t('customerDetail.noTx')}</Text>
            </GroupedRow>
          ) : (
            entries.map((entry, index) => {
              const isPayment = entry.type === 'CASH_PAYMENT'
              return (
                <GroupedRow key={entry.id} showSeparator={index > 0}>
                  <View style={styles.entryMain}>
                    <View style={styles.entryTop}>
                      <StatusPill
                        label={isPayment ? t('customerDetail.payment') : t('customerDetail.creditSale')}
                        tone={isPayment ? 'received' : 'pending'}
                      />
                      <Text style={styles.syncText}>
                        {entry.syncStatus === 'pending'
                          ? t('home.pendingSync')
                          : entry.syncStatus === 'conflict'
                            ? t('home.needsReview')
                            : t('home.synced')}
                      </Text>
                    </View>
                    <Text style={styles.meta}>{formatTime(entry.createdAt)}</Text>
                    {entry.note ? <Text style={styles.note}>{entry.note}</Text> : null}
                  </View>
                  <AmountText
                    value={entry.amount}
                    prefix={isPayment ? '-' : '+'}
                    tone={isPayment ? 'received' : 'default'}
                  />
                </GroupedRow>
              )
            })
          )}
        </GroupedSection>
      </ScrollView>

      <ReminderDraftModal
        visible={reminderOpen}
        onClose={() => setReminderOpen(false)}
        customer={customer}
        recentSales={entries}
        rule={savedRule}
      />

      <Sheet visible={editOpen} onClose={() => setEditOpen(false)} title={t('customers.saveCustomer')}>
        <View style={styles.editFieldGroup}>
          <Text style={styles.editFieldLabel}>{t('customers.name')}</Text>
          <TextInput
            value={editName}
            onChangeText={setEditName}
            placeholder="Ramesh Kumar"
            placeholderTextColor="#78756E"
            style={styles.editInput}
          />
        </View>
        <View style={styles.editFieldGroup}>
          <Text style={styles.editFieldLabel}>{t('customers.phone')}</Text>
          <TextInput
            keyboardType="phone-pad"
            maxLength={10}
            value={editPhone}
            onChangeText={setEditPhone}
            placeholder="9876543210"
            placeholderTextColor="#78756E"
            style={styles.editInput}
          />
        </View>
        <View style={styles.editFieldGroup}>
          <Text style={styles.editFieldLabel}>{t('customers.creditLimit')}</Text>
          <TextInput
            keyboardType="number-pad"
            value={editLimit}
            onChangeText={setEditLimit}
            placeholder="5000"
            placeholderTextColor="#78756E"
            style={styles.editInput}
          />
        </View>
        {editError ? <Text style={styles.editErrorText}>{editError}</Text> : null}
        <IosButton
          label={t('customers.saveCustomer')}
          onPress={() => {
            if (!editName.trim()) {
              setEditError('Enter a customer name.')
              return
            }
            if (!/^[6-9]\d{9}$/.test(editPhone.trim())) {
              setEditError('Enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.')
              return
            }
            setEditError('')
            void upsertCustomer({
              id: customer.id,
              name: editName.trim(),
              phone: editPhone.trim(),
              creditLimit: Math.max(0, Number(editLimit) || 0),
            }).then(() => setEditOpen(false))
          }}
        />
      </Sheet>
    </View>
  )
}

const styles = StyleSheet.create({
  editFieldGroup: { gap: 6 },
  editFieldLabel: { fontSize: 12, fontWeight: '700', color: '#1D1D1F' },
  editInput: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#FFFFFF',
    fontSize: 14,
    color: '#1D1D1F',
  },
  editErrorText: { fontSize: 12, fontWeight: '700', color: '#B91C1C' },
  container: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  navBar: {
    minHeight: 48,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Palette.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.separator,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Palette.hairline,
    backgroundColor: Palette.surface,
    justifyContent: 'center',
  },
  backText: {
    ...Type.footnote,
    fontWeight: '700',
    color: Palette.tint,
  },
  navTitle: {
    ...Type.headline,
    color: Palette.text,
    flex: 1,
    textAlign: 'center',
  },
  navSpacer: {
    width: 52,
  },
  reminderCard: {
    padding: 14,
    gap: 10,
  },
  ruleTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  editLink: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4A5A8A',
  },
  presetBtnActive: {
    backgroundColor: '#4A5A8A',
    borderColor: '#4A5A8A',
  },
  presetTextActive: {
    color: '#F5F5F7',
  },
  badgeRow: {
    flexDirection: 'row',
  },
  fieldHint: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
  },
  presetBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#F5F5F7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4A5A8A',
  },
  ruleInput: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#F5F5F7',
    fontSize: 13,
    color: '#4A5A8A',
  },
  ruleMsg: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4A5A8A',
  },
  ruleActions: {
    flexDirection: 'row',
    gap: 8,
  },
  saveRuleBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 8,
    backgroundColor: '#4A5A8A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveRuleText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  clearRuleBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearRuleText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#4A5A8A',
  },
  trustCard: {
    padding: 14,
    gap: 10,
  },
  trustHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  trustScore: {
    fontSize: 22,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  tierBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: '#FFFFFF',
  },
  tierText: {
    fontSize: 11,
    fontWeight: '700',
  },
  utilTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: '#ECEEF5',
    overflow: 'hidden',
  },
  utilFill: {
    height: 6,
    borderRadius: 999,
  },
  trustReason: {
    fontSize: 12,
    color: '#62626A',
    fontVariant: ['tabular-nums'],
  },
  adviceBox: {
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#F5F5F7',
    gap: 8,
  },
  adviceNote: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1D1D1F',
  },
  adviceBtn: {
    minHeight: 44,
    borderRadius: 8,
    backgroundColor: '#4A5A8A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  adviceBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  body: {
    padding: 16,
    gap: 20,
    paddingBottom: 32,
  },
  balanceBlock: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 12,
    gap: 4,
  },
  balanceLabel: {
    ...Type.footnote,
    color: Palette.textSecondary,
  },
  meta: {
    ...Type.footnote,
    color: Palette.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  actionWrap: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  entryMain: {
    flex: 1,
    gap: 4,
  },
  entryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  syncText: {
    ...Type.caption,
    color: Palette.textSecondary,
  },
  note: {
    ...Type.footnote,
    color: Palette.text,
  },
})
