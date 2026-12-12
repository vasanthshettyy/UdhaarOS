import { getAppMeta, newId, setAppMeta } from '../../db/sqlite'
import { getMerchantProfile } from '../../lib/authStore'

export interface MerchantUpiProfile {
  id: string
  label: string
  upiId: string
  qrImageUri?: string
  isDefault: boolean
  createdAt: string
}

const UPI_PROFILES_KEY = 'merchant_upi_profiles'

export async function getUpiProfiles(): Promise<MerchantUpiProfile[]> {
  const saved = await getAppMeta<MerchantUpiProfile[]>(UPI_PROFILES_KEY)
  if (saved && saved.length > 0) return saved
  const profile = getMerchantProfile()
  const fallbackUpi = (await getAppMeta<string>('merchant_upi_override')) || profile?.upiId || 'ganeshkirana@upi'
  const initial: MerchantUpiProfile = {
    id: 'default-upi',
    label: 'Primary Counter',
    upiId: fallbackUpi,
    isDefault: true,
    createdAt: new Date().toISOString(),
  }
  await setAppMeta(UPI_PROFILES_KEY, [initial])
  return [initial]
}

export async function getDefaultUpiProfile(): Promise<MerchantUpiProfile> {
  const list = await getUpiProfiles()
  return list.find((p) => p.isDefault) ?? list[0]
}

export async function saveUpiProfile(input: {
  id?: string
  label: string
  upiId: string
  qrImageUri?: string
  setAsDefault?: boolean
}): Promise<MerchantUpiProfile[]> {
  const list = await getUpiProfiles()
  const cleanedUpi = input.upiId.trim()
  const cleanedLabel = input.label.trim() || 'Shop UPI'
  const makeDefault = input.setAsDefault === true || list.length === 0

  let next: MerchantUpiProfile[]
  if (input.id) {
    next = list.map((item) =>
      item.id === input.id
        ? {
            ...item,
            label: cleanedLabel,
            upiId: cleanedUpi,
            qrImageUri: input.qrImageUri !== undefined ? input.qrImageUri : item.qrImageUri,
            isDefault: makeDefault || item.isDefault,
          }
        : makeDefault
          ? { ...item, isDefault: false }
          : item,
    )
  } else {
    const created: MerchantUpiProfile = {
      id: newId(),
      label: cleanedLabel,
      upiId: cleanedUpi,
      qrImageUri: input.qrImageUri,
      isDefault: makeDefault,
      createdAt: new Date().toISOString(),
    }
    next = makeDefault
      ? [...list.map((item) => ({ ...item, isDefault: false })), created]
      : [...list, created]
  }

  await setAppMeta(UPI_PROFILES_KEY, next)
  return next
}

export async function setDefaultUpiProfile(id: string): Promise<MerchantUpiProfile[]> {
  const list = await getUpiProfiles()
  const next = list.map((item) => ({ ...item, isDefault: item.id === id }))
  await setAppMeta(UPI_PROFILES_KEY, next)
  return next
}

export async function deleteUpiProfile(id: string): Promise<MerchantUpiProfile[]> {
  const list = await getUpiProfiles()
  if (list.length <= 1) return list
  const filtered = list.filter((item) => item.id !== id)
  if (!filtered.some((item) => item.isDefault) && filtered.length > 0) {
    filtered[0] = { ...filtered[0], isDefault: true }
  }
  await setAppMeta(UPI_PROFILES_KEY, filtered)
  return filtered
}

