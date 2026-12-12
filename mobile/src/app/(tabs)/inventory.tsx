import { useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Sheet } from '@/components/ios'
import { adjustStock, upsertProduct } from '@/db/mutations'
import { getAllLedgerHistory, getProducts, useDbTick, type ProductWithUsage } from '@/db/queries'
import {
  CATEGORY_PRESETS,
  computeInventoryInsights,
  getProductCategoryMap,
  inferProductCategory,
  saveProductCategory,
} from '@/features/inventory/inventoryInsights'
import { localizeProductName } from '@/i18n/hindiLocalizer'
import { localizeProductNameKn } from '@/i18n/kannadaLocalizer'
import { useTranslation } from '@/i18n/LanguageContext'
import { formatINR } from '@/lib/format'
import type { LedgerEntry } from '@/types/contract'

type InventoryTab = 'all' | 'low' | 'insights'
const UNIT_CHIPS = ['pcs', 'kg', 'gm', 'ltr', 'ml', 'pkt']
const THRESHOLD_CHIPS = [3, 5, 10]
const STOCK_QUICK_CHIPS = [5, 10, 25]

export default function StockScreen() {
  const { t, displayProduct, displayCategory, displayUnit } = useTranslation()
  const tick = useDbTick()

  const [tab, setTab] = useState<InventoryTab>('all')
  const [search, setSearch] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL')
  const [products, setProducts] = useState<ProductWithUsage[]>([])
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([])
  const [categoryMap, setCategoryMap] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)

  const [modalOpen, setModalOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<ProductWithUsage | null>(null)
  const [orderSheetOpen, setOrderSheetOpen] = useState(false)
  const [orderPickerOpen, setOrderPickerOpen] = useState(false)
  const [orderPickerSearch, setOrderPickerSearch] = useState('')
  const [orderItems, setOrderItems] = useState<
    Array<{ id: string; name: string; unit: string; qty: number }>
  >([])
  const [name, setName] = useState('')
  const [category, setCategory] = useState<string>(CATEGORY_PRESETS[0])
  const [price, setPrice] = useState('')
  const [stockQty, setStockQty] = useState('')
  const [unit, setUnit] = useState('pcs')
  const [threshold, setThreshold] = useState('5')
  const [error, setError] = useState('')

  useEffect(() => {
    void Promise.all([
      getProducts('', false),
      getAllLedgerHistory(),
      getProductCategoryMap(),
    ]).then(([prodList, entries, catMap]) => {
      setProducts(prodList)
      setLedgerEntries(entries)
      setCategoryMap(catMap)
      setLoading(false)
    })
  }, [tick])

  const insights = useMemo(
    () => computeInventoryInsights(products, ledgerEntries),
    [products, ledgerEntries],
  )

  const lowAndEmptyList = useMemo(
    () => [...insights.outOfStock, ...insights.lowStock],
    [insights],
  )

  const allCategories = useMemo(() => {
    const set = new Set<string>(CATEGORY_PRESETS)
    for (const val of Object.values(categoryMap)) {
      if (val) set.add(val)
    }
    return Array.from(set)
  }, [categoryMap])

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter((p) => {
      const cat = inferProductCategory(p.name, p.sku, categoryMap, p.id)
      if (selectedCategory !== 'ALL' && cat !== selectedCategory) return false
      if (!q) return true
      return (
        p.name.toLowerCase().includes(q) ||
        localizeProductNameKn(p.name).toLowerCase().includes(q) ||
        localizeProductName(p.name, 'hi').toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      )
    })
  }, [products, search, selectedCategory, categoryMap])

  const openAddModal = () => {
    setEditingProduct(null)
    setName('')
    setCategory(CATEGORY_PRESETS[0])
    setPrice('')
    setStockQty('')
    setUnit('pcs')
    setThreshold('5')
    setError('')
    setModalOpen(true)
  }

  const openEditModal = (p: ProductWithUsage) => {
    setEditingProduct(p)
    setName(p.name)
    setCategory(inferProductCategory(p.name, p.sku, categoryMap, p.id))
    setPrice(String(p.price))
    setStockQty(String(p.stockQty))
    setUnit(p.unit || 'pcs')
    setThreshold(String(p.lowStockThreshold))
    setError('')
    setModalOpen(true)
  }

  const handleSaveItem = async () => {
    const trimmedName = name.trim()
    if (!trimmedName) {
      setError('Enter an item name.')
      return
    }
    setError('')
    const sku =
      editingProduct?.sku ||
      `${trimmedName.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'ITEM'}-${Date.now().toString(36).slice(-4).toUpperCase()}`

    const saved = await upsertProduct({
      id: editingProduct?.id,
      name: trimmedName,
      sku,
      unit: unit.trim() || 'pcs',
      price: Math.max(0, Number(price) || 0),
      stockQty: Math.max(0, Number(stockQty) || 0),
      lowStockThreshold: Math.max(0, Number(threshold) || 5),
    })
    await saveProductCategory(saved.id, category)
    setCategoryMap((prev) => ({ ...prev, [saved.id]: category }))
    setModalOpen(false)
  }

  const openShareOrderSheet = () => {
    if (lowAndEmptyList.length === 0) return
    setOrderItems(
      lowAndEmptyList.map((p) => ({
        id: p.id,
        name: p.name,
        unit: p.unit,
        qty: Math.max(1, p.lowStockThreshold * 2 - p.stockQty),
      })),
    )
    setOrderPickerOpen(false)
    setOrderPickerSearch('')
    setOrderSheetOpen(true)
  }

  const buildOrderMessage = () =>
    [
      'Order List:',
      ...orderItems.map((item) => `• ${item.name} - ${item.qty} ${item.unit}`),
    ].join('\n')

  const handleSendOrder = async (channel: 'whatsapp' | 'sms') => {
    if (orderItems.length === 0) return
    const text = buildOrderMessage()
    if (channel === 'whatsapp') {
      await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`)
    } else {
      await Linking.openURL(`sms:?body=${encodeURIComponent(text)}`)
    }
    setOrderSheetOpen(false)
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle}>{t('stock.title')}</Text>
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>{products.length}</Text>
          </View>
        </View>
        <Pressable onPress={openAddModal} style={styles.addBtn}>
          <Text style={styles.addBtnText}>{t('stock.addItem')}</Text>
        </Pressable>
      </View>

      <View style={styles.subTabsRow}>
        <Pressable
          onPress={() => setTab('all')}
          style={[styles.subTab, tab === 'all' && styles.subTabActive]}
        >
          <Text style={[styles.subTabText, tab === 'all' && styles.subTabTextActive]}>
            {t('stock.allTab', { count: products.length })}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setTab('low')}
          style={[styles.subTab, tab === 'low' && styles.subTabActive]}
        >
          <Text style={[styles.subTabText, tab === 'low' && styles.subTabTextActive]}>
            {t('stock.lowTab', { count: lowAndEmptyList.length })}
          </Text>
          {lowAndEmptyList.length > 0 && (
            <View
              style={[
                styles.alertDot,
                insights.outOfStock.length > 0 ? styles.dotDanger : styles.dotWarn,
              ]}
            />
          )}
        </Pressable>

        <Pressable
          onPress={() => setTab('insights')}
          style={[styles.subTab, tab === 'insights' && styles.subTabActive]}
        >
          <Text style={[styles.subTabText, tab === 'insights' && styles.subTabTextActive]}>
            {t('stock.fastSlowTab')}
          </Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        {tab === 'all' && (
          <>
            <TextInput
              placeholder={t('stock.searchPlaceholder')}
              placeholderTextColor="#78756E"
              value={search}
              onChangeText={setSearch}
              style={styles.searchInput}
            />

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.catRow}
            >
              <Pressable
                onPress={() => setSelectedCategory('ALL')}
                style={[styles.catChip, selectedCategory === 'ALL' && styles.catChipActive]}
              >
                <Text
                  style={[
                    styles.catChipText,
                    selectedCategory === 'ALL' && styles.catChipTextActive,
                  ]}
                >
                  {t('stock.allCategories')}
                </Text>
              </Pressable>
              {allCategories.map((cat) => {
                const active = selectedCategory === cat
                return (
                  <Pressable
                    key={cat}
                    onPress={() => setSelectedCategory(cat)}
                    style={[styles.catChip, active && styles.catChipActive]}
                  >
                    <Text style={[styles.catChipText, active && styles.catChipTextActive]}>
                      {displayCategory(cat)}
                    </Text>
                  </Pressable>
                )
              })}
            </ScrollView>

            {loading ? (
              <View style={{ padding: 28, alignItems: 'center', justifyContent: 'center' }}>
                <ActivityIndicator size="small" color="#4A5A8A" />
              </View>
            ) : filteredProducts.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>{t('stock.noProducts')}</Text>
                <Text style={styles.emptyDesc}>{t('stock.emptyAll')}</Text>
                <Pressable onPress={openAddModal} style={styles.addBtn}>
                  <Text style={styles.addBtnText}>{t('stock.addItem')}</Text>
                </Pressable>
              </View>
            ) : (
              filteredProducts.map((p) => {
                const cat = inferProductCategory(p.name, p.sku, categoryMap, p.id)
                const statusTone =
                  p.stockQty <= 0 ? 'empty' : p.isLowStock ? 'low' : 'good'
                return (
                  <View key={p.id} style={styles.card}>
                    <View style={styles.cardTop}>
                      <View style={styles.cardLeft}>
                        <Text style={styles.itemName}>{displayProduct(p.name)}</Text>
                        <View style={styles.metaRow}>
                          <View style={styles.catBadge}>
                            <Text style={styles.catBadgeText}>{displayCategory(cat)}</Text>
                          </View>
                          <Text style={styles.priceText}>
                            {formatINR(p.price)} / {displayUnit(p.unit)}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.cardRight}>
                        <Text style={styles.stockBig}>
                          {p.stockQty} {displayUnit(p.unit)}
                        </Text>
                        <Text style={styles.usedText}>
                          {t('stock.usedTodayLabel', { qty: p.todayUsed })}
                        </Text>
                        <View
                          style={[
                            styles.statusBadge,
                            statusTone === 'empty'
                              ? styles.badgeEmpty
                              : statusTone === 'low'
                                ? styles.badgeLow
                                : styles.badgeGood,
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusText,
                              statusTone === 'empty'
                                ? styles.textEmpty
                                : statusTone === 'low'
                                  ? styles.textLow
                                  : styles.textGood,
                            ]}
                          >
                            {statusTone === 'empty'
                              ? t('stock.empty')
                              : statusTone === 'low'
                                ? t('stock.low')
                                : t('stock.good')}
                          </Text>
                        </View>
                      </View>
                    </View>

                    <View style={styles.actionRow}>
                      <Pressable
                        disabled={p.stockQty <= 0}
                        onPress={() =>
                          void adjustStock(p.id, -1, 'Counter adjust').catch(() => undefined)
                        }
                        style={[styles.qtyBtn, p.stockQty <= 0 && styles.qtyBtnDisabled]}
                      >
                        <Text style={styles.qtyBtnText}>-1</Text>
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          void adjustStock(p.id, 1, 'Counter adjust').catch(() => undefined)
                        }
                        style={styles.qtyBtn}
                      >
                        <Text style={styles.qtyBtnText}>+1</Text>
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          void adjustStock(p.id, 10, 'Quick restock').catch(() => undefined)
                        }
                        style={styles.restockBtn}
                      >
                        <Text style={styles.restockBtnText}>{t('stock.restockPlus10')}</Text>
                      </Pressable>
                      <Pressable onPress={() => openEditModal(p)} style={styles.editIconBtn}>
                        <Ionicons name="create-outline" size={18} color="#141413" />
                      </Pressable>
                    </View>
                  </View>
                )
              })
            )}
          </>
        )}

        {tab === 'low' && (
          <>
            {lowAndEmptyList.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="checkmark-circle" size={36} color="#15803D" />
                <Text style={styles.emptyTitle}>{t('stock.stockedUpTitle')}</Text>
                <Text style={styles.emptyDesc}>{t('stock.stockedUpDesc')}</Text>
              </View>
            ) : (
              <>
                <Pressable onPress={openShareOrderSheet} style={styles.shareBtn}>
                  <Ionicons name="share-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.shareBtnText}>{t('stock.shareOrder')}</Text>
                </Pressable>

                {lowAndEmptyList.map((p) => {
                  const isEmpty = p.stockQty <= 0
                  return (
                    <View key={p.id} style={styles.card}>
                      <View style={styles.cardTop}>
                        <View style={styles.cardLeft}>
                          <Text style={styles.itemName}>{displayProduct(p.name)}</Text>
                          <Text style={styles.priceText}>
                            {t('stock.alertAt', { qty: p.lowStockThreshold })} · {formatINR(p.price)}/
                            {displayUnit(p.unit)}
                          </Text>
                        </View>
                        <View style={styles.cardRight}>
                          <Text
                            style={[
                              styles.stockBig,
                              isEmpty ? styles.textEmpty : styles.textLow,
                            ]}
                          >
                            {p.stockQty} {displayUnit(p.unit)}
                          </Text>
                          <View
                            style={[
                              styles.statusBadge,
                              isEmpty ? styles.badgeEmpty : styles.badgeLow,
                            ]}
                          >
                            <Text
                              style={[
                                styles.statusText,
                                isEmpty ? styles.textEmpty : styles.textLow,
                              ]}
                            >
                              {isEmpty ? t('stock.empty') : t('stock.low')}
                            </Text>
                          </View>
                        </View>
                      </View>

                      <View style={styles.actionRow}>
                        <Pressable
                          disabled={p.stockQty <= 0}
                          onPress={() =>
                            void adjustStock(p.id, -1, 'Counter adjust').catch(() => undefined)
                          }
                          style={[styles.qtyBtn, p.stockQty <= 0 && styles.qtyBtnDisabled]}
                        >
                          <Text style={styles.qtyBtnText}>-1</Text>
                        </Pressable>
                        <Pressable
                          onPress={() =>
                            void adjustStock(p.id, 1, 'Counter adjust').catch(() => undefined)
                          }
                          style={styles.qtyBtn}
                        >
                          <Text style={styles.qtyBtnText}>+1</Text>
                        </Pressable>
                        <Pressable
                          onPress={() =>
                            void adjustStock(p.id, 10, 'Restock').catch(() => undefined)
                          }
                          style={styles.restockPrimaryBtn}
                        >
                          <Text style={styles.restockPrimaryText}>{t('stock.restockPlus10')}</Text>
                        </Pressable>
                      </View>
                    </View>
                  )
                })}
              </>
            )}
          </>
        )}

        {tab === 'insights' && (
          <>
            <Text style={styles.sectionHeader}>{t('stock.highestSelling')}</Text>
            {insights.highestSelling.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyDesc}>{t('customerDetail.noTx')}</Text>
              </View>
            ) : (
              insights.highestSelling.map((item, idx) => (
                <View key={item.product.id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <View style={styles.rankBadge}>
                      <Text style={styles.rankText}>#{idx + 1}</Text>
                    </View>
                    <View style={styles.cardLeft}>
                      <Text style={styles.itemName}>{displayProduct(item.product.name)}</Text>
                      <Text style={styles.priceText}>
                        {t('stock.left', {
                          qty: item.product.stockQty,
                          unit: displayUnit(item.product.unit),
                        })}
                      </Text>
                    </View>
                    <View style={styles.cardRight}>
                      <Text style={styles.soldBig}>
                        {t('stock.soldCount', { qty: item.unitsSold })}
                      </Text>
                      <Text style={styles.usedText}>
                        {t('stock.salesValue', { amount: formatINR(item.revenue) })}
                      </Text>
                    </View>
                  </View>
                </View>
              ))
            )}

            <Text style={[styles.sectionHeader, { marginTop: 8 }]}>{t('stock.lowestDead')}</Text>
            {insights.lowestAndDeadStock.map((item) => {
              const isDead = item.unitsSold === 0
              return (
                <View key={item.product.id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <View style={styles.cardLeft}>
                      <Text style={styles.itemName}>{displayProduct(item.product.name)}</Text>
                      <Text style={styles.priceText}>
                        {t('stock.tiedUp', { amount: formatINR(item.stockValue) })} ·{' '}
                        {item.product.stockQty} {displayUnit(item.product.unit)}
                      </Text>
                    </View>
                    <View style={styles.cardRight}>
                      <View
                        style={[
                          styles.statusBadge,
                          isDead ? styles.badgeEmpty : styles.badgeLow,
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusText,
                            isDead ? styles.textEmpty : styles.textLow,
                          ]}
                        >
                          {isDead ? t('stock.deadStock') : t('stock.slowMoving')}
                        </Text>
                      </View>
                      <Text style={styles.usedText}>
                        {t('stock.soldCount', { qty: item.unitsSold })}
                      </Text>
                    </View>
                  </View>
                </View>
              )
            })}
          </>
        )}
      </ScrollView>

      <Sheet
        visible={modalOpen}
        title={editingProduct ? t('stock.editItem') : t('stock.addProduct')}
        onClose={() => setModalOpen(false)}
      >
        <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{t('stock.itemName')}</Text>
            <TextInput
              placeholder="e.g. Sona Masoori Rice"
              placeholderTextColor="#78756E"
              value={name}
              onChangeText={setName}
              style={styles.input}
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{t('stock.category')}</Text>
            <View style={styles.chipWrap}>
              {CATEGORY_PRESETS.map((preset) => {
                const active = category === preset
                return (
                  <Pressable
                    key={preset}
                    onPress={() => setCategory(preset)}
                    style={[styles.presetChip, active && styles.presetChipActive]}
                  >
                    <Text style={[styles.presetChipText, active && styles.presetChipTextActive]}>
                      {displayCategory(preset)}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{t('stock.price')}</Text>
            <TextInput
              placeholder="65"
              placeholderTextColor="#78756E"
              keyboardType="numeric"
              value={price}
              onChangeText={setPrice}
              style={styles.input}
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{t('stock.currentStock')}</Text>
            <TextInput
              placeholder="20"
              placeholderTextColor="#78756E"
              keyboardType="numeric"
              value={stockQty}
              onChangeText={setStockQty}
              style={styles.input}
            />
            <View style={styles.chipWrap}>
              {STOCK_QUICK_CHIPS.map((amt) => (
                <Pressable
                  key={amt}
                  onPress={() => setStockQty(String((Number(stockQty) || 0) + amt))}
                  style={styles.presetChip}
                >
                  <Text style={styles.presetChipText}>+{amt}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{t('stock.unit')}</Text>
            <View style={styles.chipWrap}>
              {UNIT_CHIPS.map((u) => {
                const active = unit === u
                return (
                  <Pressable
                    key={u}
                    onPress={() => setUnit(u)}
                    style={[styles.presetChip, active && styles.presetChipActive]}
                  >
                    <Text style={[styles.presetChipText, active && styles.presetChipTextActive]}>
                      {displayUnit(u)}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{t('stock.alertThreshold')}</Text>
            <View style={styles.chipWrap}>
              {THRESHOLD_CHIPS.map((th) => {
                const active = threshold === String(th)
                return (
                  <Pressable
                    key={th}
                    onPress={() => setThreshold(String(th))}
                    style={[styles.presetChip, active && styles.presetChipActive]}
                  >
                    <Text style={[styles.presetChipText, active && styles.presetChipTextActive]}>
                      {th}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
            <TextInput
              placeholder="5"
              placeholderTextColor="#78756E"
              keyboardType="numeric"
              value={threshold}
              onChangeText={setThreshold}
              style={styles.input}
            />
          </View>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <Pressable onPress={() => void handleSaveItem()} style={styles.saveBtn}>
            <Text style={styles.saveBtnText}>{t('stock.saveProduct')}</Text>
          </Pressable>
        </ScrollView>
      </Sheet>

      <Sheet
        visible={orderSheetOpen}
        title={t('stock.shareOrder')}
        onClose={() => setOrderSheetOpen(false)}
      >
        <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
          {orderItems.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyDesc}>{t('stock.noProducts')}</Text>
            </View>
          ) : (
            orderItems.map((item) => (
              <View key={item.id} style={styles.orderRow}>
                <View style={styles.cardLeft}>
                  <Text style={styles.itemName}>{displayProduct(item.name)}</Text>
                  <Text style={styles.priceText}>{displayUnit(item.unit)}</Text>
                </View>
                <View style={styles.orderControls}>
                  <Pressable
                    onPress={() =>
                      setOrderItems((prev) =>
                        prev.map((x) =>
                          x.id === item.id ? { ...x, qty: Math.max(1, x.qty - 1) } : x,
                        ),
                      )
                    }
                    style={styles.orderStepBtn}
                  >
                    <Text style={styles.qtyBtnText}>-</Text>
                  </Pressable>
                  <TextInput
                    keyboardType="numeric"
                    value={String(item.qty)}
                    onChangeText={(val) => {
                      const n = Math.max(1, Number(val.replace(/\D/g, '')) || 1)
                      setOrderItems((prev) =>
                        prev.map((x) => (x.id === item.id ? { ...x, qty: n } : x)),
                      )
                    }}
                    style={styles.orderQtyInput}
                  />
                  <Pressable
                    onPress={() =>
                      setOrderItems((prev) =>
                        prev.map((x) => (x.id === item.id ? { ...x, qty: x.qty + 1 } : x)),
                      )
                    }
                    style={styles.orderStepBtn}
                  >
                    <Text style={styles.qtyBtnText}>+</Text>
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      setOrderItems((prev) => prev.filter((x) => x.id !== item.id))
                    }
                    style={styles.orderRemoveBtn}
                  >
                    <Ionicons name="trash-outline" size={16} color="#B91C1C" />
                  </Pressable>
                </View>
              </View>
            ))
          )}

          <Pressable
            onPress={() => setOrderPickerOpen((prev) => !prev)}
            style={styles.addMoreBtn}
          >
            <Ionicons name={orderPickerOpen ? 'chevron-up' : 'add'} size={16} color="#4A5A8A" />
            <Text style={styles.addMoreText}>
              {orderPickerOpen ? t('reminder.close') : t('home.addItem')}
            </Text>
          </Pressable>

          {orderPickerOpen && (
            <View style={styles.pickerBox}>
              <TextInput
                placeholder={t('stock.searchPlaceholder')}
                placeholderTextColor="#78756E"
                value={orderPickerSearch}
                onChangeText={setOrderPickerSearch}
                style={styles.input}
              />
              {products
                .filter((p) => {
                  if (orderItems.some((item) => item.id === p.id)) return false
                  const q = orderPickerSearch.trim().toLowerCase()
                  if (!q) return true
                  return (
                    p.name.toLowerCase().includes(q) ||
                    localizeProductNameKn(p.name).toLowerCase().includes(q) ||
                    localizeProductName(p.name, 'hi').toLowerCase().includes(q)
                  )
                })
                .slice(0, 8)
                .map((p) => (
                  <Pressable
                    key={p.id}
                    onPress={() =>
                      setOrderItems((prev) => [
                        ...prev,
                        { id: p.id, name: p.name, unit: p.unit, qty: 10 },
                      ])
                    }
                    style={styles.pickerItemRow}
                  >
                    <Text style={styles.itemName}>{displayProduct(p.name)}</Text>
                    <Text style={styles.addMoreText}>+ {displayUnit(p.unit)}</Text>
                  </Pressable>
                ))}
            </View>
          )}

          {orderItems.length > 0 && (
            <View style={styles.orderActions}>
              <Pressable
                onPress={() => void handleSendOrder('whatsapp')}
                style={styles.saveBtn}
              >
                <Text style={styles.saveBtnText}>{t('reminder.sendWhatsApp')}</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleSendOrder('sms')}
                style={styles.smsOrderBtn}
              >
                <Text style={styles.smsOrderText}>{t('reminder.sendSms')}</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
      </Sheet>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F7' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#DEDEE3',
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerTitle: { fontSize: 22, fontWeight: '800', color: '#141413' },
  countBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#F5F5F7',
    borderWidth: 1,
    borderColor: '#DEDEE3',
  },
  countBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#141413',
    fontVariant: ['tabular-nums'],
  },
  addBtn: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: '#4A5A8A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  addBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  subTabsRow: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#DEDEE3',
  },
  subTab: {
    flex: 1,
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#F5F5F7',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 6,
  },
  subTabActive: { backgroundColor: '#4A5A8A', borderColor: '#4A5A8A' },
  subTabText: { fontSize: 12, fontWeight: '700', color: '#141413', textAlign: 'center' },
  subTabTextActive: { color: '#FFFFFF' },
  alertDot: { width: 7, height: 7, borderRadius: 4 },
  dotDanger: { backgroundColor: '#B91C1C' },
  dotWarn: { backgroundColor: '#B45309' },
  body: { padding: 14, gap: 12, paddingBottom: 32 },
  searchInput: {
    minHeight: 44,
    paddingHorizontal: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 8,
    fontSize: 14,
    color: '#141413',
  },
  catRow: { gap: 8, paddingVertical: 2 },
  catChip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
  },
  catChipActive: { backgroundColor: '#4A5A8A', borderColor: '#4A5A8A' },
  catChipText: { fontSize: 12, fontWeight: '600', color: '#141413' },
  catChipTextActive: { color: '#FFFFFF' },
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 8,
    padding: 14,
    gap: 12,
  },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  cardLeft: { flex: 1, gap: 5 },
  itemName: { fontSize: 15, fontWeight: '700', color: '#141413' },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  catBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: '#F5F5F7',
    borderWidth: 1,
    borderColor: '#DEDEE3',
  },
  catBadgeText: { fontSize: 11, fontWeight: '600', color: '#57544E' },
  priceText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#57544E',
    fontVariant: ['tabular-nums'],
  },
  cardRight: { alignItems: 'flex-end', gap: 3 },
  stockBig: {
    fontSize: 18,
    fontWeight: '800',
    color: '#141413',
    fontVariant: ['tabular-nums'],
  },
  soldBig: {
    fontSize: 15,
    fontWeight: '800',
    color: '#15803D',
    fontVariant: ['tabular-nums'],
  },
  usedText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#6E6B64',
    fontVariant: ['tabular-nums'],
  },
  statusBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 4, borderWidth: 1 },
  badgeGood: { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
  badgeLow: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  badgeEmpty: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  statusText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  textGood: { color: '#15803D' },
  textLow: { color: '#B45309' },
  textEmpty: { color: '#B91C1C' },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  qtyBtn: {
    minWidth: 50,
    minHeight: 42,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#F5F5F7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  qtyBtnDisabled: { opacity: 0.4 },
  qtyBtnText: { fontSize: 15, fontWeight: '800', color: '#141413', fontVariant: ['tabular-nums'] },
  restockBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#4A5A8A',
    backgroundColor: '#ECEEF5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  restockBtnText: { fontSize: 13, fontWeight: '700', color: '#4A5A8A' },
  restockPrimaryBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 6,
    backgroundColor: '#4A5A8A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  restockPrimaryText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  editIconBtn: {
    width: 42,
    minHeight: 42,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  shareBtn: {
    minHeight: 44,
    borderRadius: 8,
    backgroundColor: '#141413',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  shareBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  emptyCard: {
    padding: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 8,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#141413' },
  emptyDesc: { fontSize: 13, color: '#6E6B64', textAlign: 'center' },
  sectionHeader: { fontSize: 13, fontWeight: '800', color: '#141413', letterSpacing: 0.4 },
  rankBadge: {
    width: 30,
    height: 30,
    borderRadius: 6,
    backgroundColor: '#141413',
    justifyContent: 'center',
    alignItems: 'center',
  },
  rankText: { fontSize: 12, fontWeight: '800', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  sheetBody: { padding: 16, gap: 16, paddingBottom: 40 },
  fieldGroup: { gap: 6 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: '#4A4843' },
  input: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    fontSize: 14,
    color: '#141413',
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  presetChip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
  },
  presetChipActive: { backgroundColor: '#4A5A8A', borderColor: '#4A5A8A' },
  presetChipText: { fontSize: 12, fontWeight: '600', color: '#141413' },
  presetChipTextActive: { color: '#FFFFFF' },
  errorText: { fontSize: 13, fontWeight: '600', color: '#B91C1C' },
  saveBtn: {
    minHeight: 48,
    borderRadius: 8,
    backgroundColor: '#4A5A8A',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 6,
  },
  saveBtnText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  orderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 8,
  },
  orderControls: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  orderStepBtn: {
    width: 36,
    height: 36,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#F5F5F7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  orderQtyInput: {
    width: 48,
    height: 36,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '700',
    color: '#141413',
    fontVariant: ['tabular-nums'],
  },
  orderRemoveBtn: {
    width: 36,
    height: 36,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  orderActions: { gap: 10, marginTop: 6 },
  smsOrderBtn: {
    minHeight: 46,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#4A5A8A',
    backgroundColor: '#ECEEF5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  smsOrderText: { fontSize: 14, fontWeight: '700', color: '#4A5A8A' },
  addMoreBtn: {
    minHeight: 42,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#4A5A8A',
    backgroundColor: '#ECEEF5',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addMoreText: { fontSize: 13, fontWeight: '700', color: '#4A5A8A' },
  pickerBox: {
    padding: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 8,
    gap: 8,
  },
  pickerItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderColor: '#F5F5F7',
  },
})
