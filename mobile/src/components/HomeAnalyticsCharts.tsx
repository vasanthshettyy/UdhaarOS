import { useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Svg, { Circle } from 'react-native-svg'
import { useRouter } from 'expo-router'
import { buildHomeChartsData } from '@/features/analytics/homeChartsData'
import { useTranslation } from '@/i18n/LanguageContext'
import { formatINR } from '@/lib/format'
import type { Customer, LedgerEntry, Product } from '@/types/contract'

interface HomeAnalyticsChartsProps {
  customers: Customer[]
  products: Product[]
  entries: LedgerEntry[]
  monthCredit?: number
  monthCash?: number
}

type AnalyticsTab = 'cashflow' | 'risk' | 'stock'

const CHART_HEIGHT = 96

export default function HomeAnalyticsCharts({
  customers,
  products,
  entries,
  monthCredit = 0,
  monthCash = 0,
}: HomeAnalyticsChartsProps) {
  const router = useRouter()
  const { t, displayProduct, displayUnit } = useTranslation()
  const [activeTab, setActiveTab] = useState<AnalyticsTab>('cashflow')
  const data = useMemo(
    () => buildHomeChartsData(customers, products, entries),
    [customers, products, entries],
  )
  const [selectedDayKey, setSelectedDayKey] = useState<string>(
    () => data.last7Days[data.last7Days.length - 1]?.dateKey ?? '',
  )

  const inspectedDay =
    data.last7Days.find((d) => d.dateKey === selectedDayKey) ??
    data.last7Days[data.last7Days.length - 1]

  const { trustBreakdown, stockOverview } = data
  const totalStockItems = Math.max(
    1,
    stockOverview.healthyCount + stockOverview.lowCount + stockOverview.emptyCount,
  )
  const maxUnitsSold = Math.max(1, stockOverview.topProducts[0]?.unitsSold ?? 1)

  return (
    <View style={styles.wrap}>
      <View style={styles.card}>
        <View style={styles.pillSegment}>
          {(
            [
              ['cashflow', t('charts.tabCashflow')],
              ['risk', t('charts.tabRisk')],
              ['stock', t('charts.tabStock')],
            ] as const
          ).map(([key, label]) => {
            const active = activeTab === key
            return (
              <Pressable
                key={key}
                onPress={() => setActiveTab(key)}
                style={[styles.pillBtn, active && styles.pillBtnActive]}
              >
                <Text style={[styles.pillText, active && styles.pillTextActive]} numberOfLines={1}>
                  {label}
                </Text>
              </Pressable>
            )
          })}
        </View>

        {activeTab === 'cashflow' && (
          <>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>{t('charts.cashflowTitle')}</Text>
              <View style={styles.ratePill}>
                <Text style={styles.ratePillText}>
                  {t('charts.collectedPct', { pct: data.collectionRatePct })}
                </Text>
              </View>
            </View>

            <View style={styles.headlineRow}>
              <View style={styles.headlineCol}>
                <Text style={styles.headlineLabel}>{t('charts.creditGiven')}</Text>
                <Text style={[styles.headlineValue, styles.creditColor]}>
                  {formatINR(data.weekCreditTotal)}
                </Text>
              </View>
              <View style={styles.headlineCol}>
                <Text style={styles.headlineLabel}>{t('charts.cashReceived')}</Text>
                <Text style={[styles.headlineValue, styles.cashColor]}>
                  {formatINR(data.weekCashTotal)}
                </Text>
              </View>
            </View>

            <View style={styles.chartArea}>
              <View style={styles.midGuide} />
              <View style={styles.barsRow}>
                {data.last7Days.map((day) => {
                  const selected = day.dateKey === inspectedDay?.dateKey
                  const creditH =
                    day.creditGiven > 0
                      ? Math.max(4, Math.round((day.creditGiven / data.maxDailyValue) * CHART_HEIGHT))
                      : 0
                  const cashH =
                    day.cashCollected > 0
                      ? Math.max(4, Math.round((day.cashCollected / data.maxDailyValue) * CHART_HEIGHT))
                      : 0
                  return (
                    <Pressable
                      key={day.dateKey}
                      onPress={() => setSelectedDayKey(day.dateKey)}
                      style={[styles.dayCol, selected && styles.dayColSelected]}
                    >
                      <View style={styles.barPair}>
                        <View style={[styles.bar, styles.barCredit, { height: creditH }]} />
                        <View style={[styles.bar, styles.barCash, { height: cashH }]} />
                      </View>
                      <Text style={[styles.dayLabel, selected && styles.dayLabelSelected]}>
                        {t(`charts.day${day.dayIndex}`)}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>
            </View>

            {inspectedDay && (
              <View style={styles.inspectStrip}>
                <Text style={styles.inspectText}>
                  {inspectedDay.dateKey} · {t('charts.creditGiven')}: {formatINR(inspectedDay.creditGiven)} ·{' '}
                  {t('charts.cashReceived')}: {formatINR(inspectedDay.cashCollected)} ·{' '}
                  {t('charts.billsCount', { count: inspectedDay.billCount })}
                </Text>
              </View>
            )}

            <View style={styles.monthStrip}>
              <View style={styles.monthCell}>
                <Text style={styles.monthLabel}>{t('home.monthUdhaar')}</Text>
                <Text style={styles.monthVal}>{formatINR(monthCredit)}</Text>
              </View>
              <View style={styles.monthCell}>
                <Text style={styles.monthLabel}>{t('home.monthCash')}</Text>
                <Text style={styles.monthVal}>{formatINR(monthCash)}</Text>
              </View>
              <View style={styles.monthCell}>
                <Text style={styles.monthLabel}>{t('charts.collectionRate')}</Text>
                <Text style={[styles.monthVal, styles.cashColor]}>{data.collectionRatePct}%</Text>
              </View>
            </View>
          </>
        )}

        {activeTab === 'risk' && (
          <>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>{t('charts.creditRiskTitle')}</Text>
              <Text style={styles.cardAmount}>{formatINR(trustBreakdown.totalReceivable)}</Text>
            </View>
            <Text style={styles.subMeta}>
              {t('charts.limitUsed', {
                pct: trustBreakdown.overallUtilizationPct,
                limit: formatINR(trustBreakdown.totalCreditLimit),
              })}
            </Text>

            <View style={styles.utilTrack}>
              <View
                style={[
                  styles.utilFill,
                  {
                    width: `${Math.min(100, Math.max(0, trustBreakdown.overallUtilizationPct))}%`,
                  },
                ]}
              />
            </View>

            {(() => {
              const r = 26
              const circumference = 2 * Math.PI * r
              const slices = [
                { value: trustBreakdown.reliable.totalDue, color: '#15803D' },
                { value: trustBreakdown.moderate.totalDue, color: '#B45309' },
                { value: trustBreakdown.highRisk.totalDue, color: '#B91C1C' },
              ].filter((s) => s.value > 0)
              const total = slices.reduce((sum, s) => sum + s.value, 0)
              let offset = 0
              return (
                <View style={styles.pieWrap}>
                  <Svg width={116} height={116} viewBox="0 0 116 116">
                    {total <= 0 ? (
                      <Circle cx={58} cy={58} r={r} stroke="#DEDEE3" strokeWidth={52} fill="none" />
                    ) : (
                      slices.map((slice, idx) => {
                        const segLen = (slice.value / total) * circumference
                        const dashOffset = -offset
                        offset += segLen
                        return (
                          <Circle
                            key={idx}
                            cx={58}
                            cy={58}
                            r={r}
                            stroke={slice.color}
                            strokeWidth={52}
                            strokeDasharray={`${segLen} ${circumference}`}
                            strokeDashoffset={dashOffset}
                            rotation={-90}
                            origin="58, 58"
                            fill="none"
                          />
                        )
                      })
                    )}
                  </Svg>
                </View>
              )
            })()}

            <View style={styles.tierTable}>
              {[
                {
                  label: t('trust.reliable'),
                  color: '#15803D',
                  bucket: trustBreakdown.reliable,
                },
                {
                  label: t('trust.moderate'),
                  color: '#B45309',
                  bucket: trustBreakdown.moderate,
                },
                {
                  label: t('trust.highRisk'),
                  color: '#B91C1C',
                  bucket: trustBreakdown.highRisk,
                },
              ].map((row, idx) => (
                <View key={row.label} style={[styles.tierRow, idx > 0 && styles.rowBorder]}>
                  <View style={styles.tierLeft}>
                    <View style={[styles.swatch, { backgroundColor: row.color }]} />
                    <Text style={styles.tierName}>{row.label}</Text>
                    <View style={styles.countPill}>
                      <Text style={styles.countPillText}>
                        {t('charts.customersCount', { count: row.bucket.count })}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.tierAmount}>{formatINR(row.bucket.totalDue)}</Text>
                </View>
              ))}
            </View>
          </>
        )}

        {activeTab === 'stock' && (
          <>
            <View style={styles.cardHeader}>
              <View>
                <Text style={styles.cardTitle}>{t('charts.stockHealthTitle')}</Text>
                <Text style={styles.subMeta}>{formatINR(stockOverview.totalStockValue)}</Text>
              </View>
              <Pressable
                onPress={() => router.push('/(tabs)/inventory')}
                style={styles.viewStockBtn}
              >
                <Text style={styles.viewStockText}>{t('charts.viewStock')}</Text>
              </Pressable>
            </View>

            <View style={styles.stackedTrack}>
              <View
                style={{
                  flex: Math.max(0.01, stockOverview.healthyCount / totalStockItems),
                  backgroundColor: '#15803D',
                }}
              />
              <View
                style={{
                  flex: Math.max(0.01, stockOverview.lowCount / totalStockItems),
                  backgroundColor: '#B45309',
                }}
              />
              <View
                style={{
                  flex: Math.max(0.01, stockOverview.emptyCount / totalStockItems),
                  backgroundColor: '#B91C1C',
                }}
              />
            </View>

            <View style={styles.legendRow}>
              <View style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: '#15803D' }]} />
                <Text style={styles.legendText}>
                  {t('charts.healthyCount', { count: stockOverview.healthyCount })}
                </Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: '#B45309' }]} />
                <Text style={styles.legendText}>
                  {t('charts.lowCount', { count: stockOverview.lowCount })}
                </Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: '#B91C1C' }]} />
                <Text style={styles.legendText}>
                  {t('charts.emptyCount', { count: stockOverview.emptyCount })}
                </Text>
              </View>
            </View>

            <Text style={styles.sectionMiniLabel}>{t('charts.topSelling')}</Text>

            {stockOverview.topProducts.length === 0 ? (
              <Text style={styles.subMeta}>{t('charts.noSalesYet')}</Text>
            ) : (
              <View style={styles.topList}>
                {stockOverview.topProducts.map((item) => {
                  const pct = Math.max(8, Math.round((item.unitsSold / maxUnitsSold) * 100))
                  return (
                    <View key={item.id} style={styles.topItem}>
                      <View style={styles.topItemHead}>
                        <Text style={styles.topName} numberOfLines={1}>
                          {displayProduct(item.name)}
                        </Text>
                        <Text style={styles.topStats}>
                          {item.unitsSold} {displayUnit(item.unit)} · {formatINR(item.revenue)}
                        </Text>
                      </View>
                      <View style={styles.progressTrack}>
                        <View style={[styles.progressFill, { width: `${pct}%` }]} />
                      </View>
                    </View>
                  )
                })}
              </View>
            )}
          </>
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  pillSegment: {
    flexDirection: 'row',
    backgroundColor: '#ECEEF5',
    borderRadius: 999,
    padding: 3,
    gap: 2,
  },
  pillBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  pillBtnActive: { backgroundColor: '#4A5A8A' },
  pillText: { fontSize: 12, fontWeight: '700', color: '#62626A' },
  pillTextActive: { color: '#FFFFFF' },
  monthStrip: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 10,
    backgroundColor: '#F5F5F7',
    paddingVertical: 8,
    paddingHorizontal: 10,
    gap: 8,
  },
  monthCell: { flex: 1, gap: 2 },
  monthLabel: { fontSize: 10, fontWeight: '600', color: '#62626A' },
  monthVal: { fontSize: 13, fontWeight: '700', color: '#1D1D1F', fontVariant: ['tabular-nums'] },
  utilTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ECEEF5',
    overflow: 'hidden',
  },
  utilFill: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#4A5A8A',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#1D1D1F' },
  cardAmount: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1D1D1F',
    fontVariant: ['tabular-nums'],
  },
  ratePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  ratePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#15803D',
    fontVariant: ['tabular-nums'],
  },
  headlineRow: { flexDirection: 'row', gap: 16 },
  headlineCol: { flex: 1, gap: 2 },
  headlineLabel: { fontSize: 11, fontWeight: '600', color: '#62626A' },
  headlineValue: { fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  creditColor: { color: '#D9480F' },
  cashColor: { color: '#15803D' },
  chartArea: {
    position: 'relative',
    paddingTop: 10,
    paddingBottom: 4,
  },
  midGuide: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 58,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#DEDEE3',
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 4,
  },
  dayCol: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    borderRadius: 8,
  },
  dayColSelected: {
    backgroundColor: '#ECEEF5',
  },
  barPair: {
    height: CHART_HEIGHT,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 3,
  },
  bar: { width: 10, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  barCredit: { backgroundColor: '#D9480F' },
  barCash: { backgroundColor: '#15803D' },
  dayLabel: { fontSize: 11, fontWeight: '600', color: '#62626A' },
  dayLabelSelected: { color: '#4A5A8A', fontWeight: '800' },
  inspectStrip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#F5F5F7',
    borderWidth: 1,
    borderColor: '#DEDEE3',
  },
  inspectText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#1D1D1F',
    fontVariant: ['tabular-nums'],
  },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11, fontWeight: '600', color: '#62626A' },
  subMeta: { fontSize: 12, color: '#62626A', fontVariant: ['tabular-nums'] },
  pieWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  stackedTrack: {
    height: 14,
    borderRadius: 7,
    overflow: 'hidden',
    flexDirection: 'row',
    backgroundColor: '#ECEEF5',
  },
  tierTable: {
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 10,
    backgroundColor: '#F5F5F7',
  },
  tierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  rowBorder: { borderTopWidth: 1, borderColor: '#DEDEE3' },
  tierLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  tierName: { fontSize: 13, fontWeight: '700', color: '#1D1D1F' },
  countPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
  },
  countPillText: { fontSize: 10, fontWeight: '600', color: '#62626A' },
  tierAmount: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1D1D1F',
    fontVariant: ['tabular-nums'],
  },
  viewStockBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#ECEEF5',
    borderWidth: 1,
    borderColor: '#4A5A8A',
  },
  viewStockText: { fontSize: 11, fontWeight: '700', color: '#4A5A8A' },
  sectionMiniLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#62626A',
    letterSpacing: 0.6,
    marginTop: 4,
  },
  topList: { gap: 10 },
  topItem: { gap: 5 },
  topItemHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  topName: { flex: 1, fontSize: 13, fontWeight: '600', color: '#1D1D1F' },
  topStats: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4A5A8A',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ECEEF5',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: '#4A5A8A',
  },
})

