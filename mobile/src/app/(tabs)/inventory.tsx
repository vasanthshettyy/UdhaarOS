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
import { getProducts, useDbTick } from '@/db/queries'
import { formatINR } from '@/lib/format'
import type { Product } from '@/types/contract'

type StockFilter = 'all' | 'low'

export default function StockScreen() {
  const tick = useDbTick()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<StockFilter>('all')
  const [products, setProducts] = useState<Product[]>([])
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
              const isLow = p.stockQty <= p.lowStockThreshold
              return (
                <GroupedRow key={p.id} showSeparator={index > 0}>
                  <View style={styles.infoCol}>
                    <Text style={styles.name}>{p.name}</Text>
                    <Text style={styles.meta}>
                      {p.sku} · {formatINR(p.price)}/{p.unit}
                    </Text>
                    <View style={styles.statusRow}>
                      <StatusPill
                        label={`${p.stockQty} ${p.unit}${isLow ? ' low' : ''}`}
                        tone={p.stockQty <= 0 ? 'danger' : isLow ? 'lowStock' : 'online'}
                      />
                    </View>
                  </View>

                  <View style={styles.steppers}>
                    <Pressable
                      onPress={() => void adjustStock(p.id, -1, 'Counter adjust')}
                      style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}
                    >
                      <Text style={styles.stepText}>-1</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => void adjustStock(p.id, 5, 'Restock')}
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
                placeholder="Sona Masoori Rice"
                placeholderTextColor={Palette.textSecondary}
                value={name}
                onChangeText={setName}
                style={styles.inputField}
              />
            </View>
            <View style={[styles.inputRow, styles.rowBorder]}>
              <Text style={styles.inputLabel}>SKU</Text>
              <TextInput
                placeholder="RICE-01"
                placeholderTextColor={Palette.textSecondary}
                value={sku}
                onChangeText={setSku}
                autoCapitalize="characters"
                style={styles.inputField}
              />
            </View>
            <View style={[styles.inputRow, styles.rowBorder]}>
              <Text style={styles.inputLabel}>Unit</Text>
              <TextInput
                placeholder="kg"
                placeholderTextColor={Palette.textSecondary}
                value={unit}
                onChangeText={setUnit}
                style={styles.inputField}
              />
            </View>
            <View style={[styles.inputRow, styles.rowBorder]}>
              <Text style={styles.inputLabel}>Price</Text>
              <TextInput
                placeholder="65"
                placeholderTextColor={Palette.textSecondary}
                keyboardType="numeric"
                value={price}
                onChangeText={setPrice}
                style={styles.inputField}
              />
            </View>
            <View style={[styles.inputRow, styles.rowBorder]}>
              <Text style={styles.inputLabel}>Stock qty</Text>
              <TextInput
                placeholder="20"
                placeholderTextColor={Palette.textSecondary}
                keyboardType="numeric"
                value={stockQty}
                onChangeText={setStockQty}
                style={styles.inputField}
              />
            </View>
            <View style={[styles.inputRow, styles.rowBorder]}>
              <Text style={styles.inputLabel}>Low threshold</Text>
              <TextInput
                placeholder="5"
                placeholderTextColor={Palette.textSecondary}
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
    marginTop: 2,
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
