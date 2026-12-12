import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import {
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
import { adjustStock, upsertProduct } from '@/db/mutations'
import { getProducts, useDbTick, type ProductWithUsage } from '@/db/queries'
import { formatINR } from '@/lib/format'

type StockFilter = 'all' | 'low'

export default function StockScreen() {
  const tick = useDbTick()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<StockFilter>('all')
  const [products, setProducts] = useState<ProductWithUsage[]>([])
  const [addOpen, setAddOpen] = useState(false)
  const [name, setName] = useState('')
  const [sku, setSku] = useState('')
  const [unit, setUnit] = useState('kg')
  const [price, setPrice] = useState('')
  const [stockQty, setStockQty] = useState('')
  const [threshold, setThreshold] = useState('5')
  const [error, setError] = useState('')

  useEffect(() => {
    void getProducts(search, filter === 'low').then(setProducts)
  }, [search, filter, tick])

  const handleSave = async () => {
    if (!name.trim() || !sku.trim()) {
      setError('Enter both a product name and SKU.')
      return
    }
    setError('')
    await upsertProduct({
      name: name.trim(),
      sku: sku.trim(),
      unit: unit.trim() || 'unit',
      price: Math.max(0, Number(price) || 0),
      stockQty: Math.max(0, Number(stockQty) || 0),
      lowStockThreshold: Math.max(0, Number(threshold) || 5),
    })
    setName('')
    setSku('')
    setPrice('')
    setStockQty('')
    setThreshold('5')
    setAddOpen(false)
  }

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.body}>
        <ScreenHeader
          title="Stock"
          trailing={<IosButton label="Add" onPress={() => setAddOpen(true)} compact />}
        />

        <TextInput
          placeholder="Search product or SKU"
          placeholderTextColor={Palette.textSecondary}
          value={search}
          onChangeText={setSearch}
          style={styles.searchInput}
        />

        <SegmentedControl
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All items' },
            { value: 'low', label: 'Low stock' },
          ]}
        />

        <GroupedSection>
          {products.length === 0 ? (
            <EmptyState
              title="No products found"
              description={
                filter === 'low'
                  ? 'Every product is above its low-stock threshold.'
                  : 'Add products to track inventory and build bills faster.'
              }
              actionLabel={filter === 'all' ? 'Add product' : undefined}
              onAction={filter === 'all' ? () => setAddOpen(true) : undefined}
            />
          ) : (
            products.map((p, index) => {
              const handleThresholdStep = (delta: number) => {
                const next = Math.max(0, p.lowStockThreshold + delta)
                void upsertProduct({
                  id: p.id,
                  name: p.name,
                  sku: p.sku,
                  unit: p.unit,
                  price: p.price,
                  stockQty: p.stockQty,
                  lowStockThreshold: next,
                })
              }

              return (
                <GroupedRow key={p.id} showSeparator={index > 0}>
                  <View style={styles.infoCol}>
                    <Text style={styles.name}>{p.name}</Text>
                    <Text style={styles.meta}>
                      {p.sku} · {formatINR(p.price)}/{p.unit}
                    </Text>
                    <View style={styles.statusRow}>
                      <StatusPill
                        label={`${p.stockQty} ${p.unit} left`}
                        tone={p.stockQty <= 0 ? 'danger' : p.isLowStock ? 'lowStock' : 'online'}
                      />
                      {p.todayUsed > 0 && (
                        <View style={styles.usedPill}>
                          <Text style={styles.usedText}>-{p.todayUsed} used today</Text>
                        </View>
                      )}
                      {p.isLowStock && (
                        <StatusPill
                          label={p.stockQty <= 0 ? 'OUT OF STOCK' : 'LOW STOCK'}
                          tone="danger"
                        />
                      )}
                    </View>
                    <View style={styles.thresholdRow}>
                      <Text style={styles.thresholdLabel}>Alert at ≤ {p.lowStockThreshold}</Text>
                      <Pressable
                        onPress={() => handleThresholdStep(-1)}
                        style={styles.threshBtn}
                      >
                        <Text style={styles.threshBtnText}>-</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => handleThresholdStep(1)}
                        style={styles.threshBtn}
                      >
                        <Text style={styles.threshBtnText}>+</Text>
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.steppers}>
                    <Pressable
                      disabled={p.stockQty <= 0}
                      onPress={() => void adjustStock(p.id, -1, 'Counter adjust').catch(() => undefined)}
                      style={({ pressed }) => [
                        styles.stepBtn,
                        p.stockQty <= 0 && styles.stepDisabled,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={styles.stepText}>-1</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => void adjustStock(p.id, 5, 'Restock').catch(() => undefined)}
                      style={({ pressed }) => [styles.stepBtn, styles.stepAdd, pressed && styles.pressed]}
                    >
                      <Text style={[styles.stepText, styles.stepAddText]}>+5</Text>
                    </Pressable>
                  </View>
                </GroupedRow>
              )
            })
          )}
        </GroupedSection>
      </ScrollView>

      <Sheet visible={addOpen} title="Add product" onClose={() => setAddOpen(false)}>
        <ScrollView contentContainerStyle={styles.sheetBody}>
          <GroupedSection header="Product details">
            <View style={styles.inputRow}>
              <Text style={styles.inputLabel}>Name</Text>
              <TextInput
                placeholder="e.g. Sona Masoori Rice"
                placeholderTextColor="#A1A1AA"
                value={name}
                onChangeText={setName}
                style={styles.inputField}
              />
            </View>
            <View style={[styles.inputRow, styles.rowBorder]}>
              <Text style={styles.inputLabel}>SKU</Text>
              <TextInput
                placeholder="e.g. RICE-01"
                placeholderTextColor="#A1A1AA"
                value={sku}
                onChangeText={setSku}
                autoCapitalize="characters"
                style={styles.inputField}
              />
            </View>
            <View style={[styles.inputRow, styles.rowBorder]}>
              <Text style={styles.inputLabel}>Unit</Text>
              <TextInput
                placeholder="e.g. kg"
                placeholderTextColor="#A1A1AA"
                value={unit}
                onChangeText={setUnit}
                style={styles.inputField}
              />
            </View>
            <View style={[styles.inputRow, styles.rowBorder]}>
              <Text style={styles.inputLabel}>Price</Text>
              <TextInput
                placeholder="e.g. 65"
                placeholderTextColor="#A1A1AA"
                keyboardType="numeric"
                value={price}
                onChangeText={setPrice}
                style={styles.inputField}
              />
            </View>
            <View style={[styles.inputRow, styles.rowBorder]}>
              <Text style={styles.inputLabel}>Stock qty</Text>
              <TextInput
                placeholder="e.g. 20"
                placeholderTextColor="#A1A1AA"
                keyboardType="numeric"
                value={stockQty}
                onChangeText={setStockQty}
                style={styles.inputField}
              />
            </View>
            <View style={[styles.inputRow, styles.rowBorder]}>
              <Text style={styles.inputLabel}>Low threshold</Text>
              <TextInput
                placeholder="e.g. 5"
                placeholderTextColor="#A1A1AA"
                keyboardType="numeric"
                value={threshold}
                onChangeText={setThreshold}
                style={styles.inputField}
              />
            </View>
          </GroupedSection>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <IosButton label="Save product" onPress={() => void handleSave()} />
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
  infoCol: {
    flex: 1,
    gap: 3,
  },
  name: {
    ...Type.body,
    fontWeight: '500',
    color: Palette.text,
  },
  meta: {
    ...Type.footnote,
    color: Palette.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  usedPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#F7ECEB',
  },
  usedText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4A5A8A',
    fontVariant: ['tabular-nums'],
  },
  thresholdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  thresholdLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: Palette.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  threshBtn: {
    minWidth: 26,
    minHeight: 26,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Palette.hairline,
    backgroundColor: Palette.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  threshBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.text,
  },
  steppers: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepBtn: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: Radius.sm,
    backgroundColor: Palette.surfaceSecondary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepAdd: {
    backgroundColor: Palette.tintSubtle,
  },
  stepText: {
    ...Type.footnote,
    fontWeight: '600',
    color: Palette.text,
    fontVariant: ['tabular-nums'],
  },
  stepAddText: {
    color: Palette.tint,
  },
  pressed: {
    opacity: 0.7,
  },
  stepDisabled: {
    opacity: 0.35,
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
    width: 112,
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
