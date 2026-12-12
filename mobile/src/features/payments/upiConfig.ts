import { getAppMeta, setAppMeta } from '../../db/sqlite'
import { getMerchantProfile } from '../../lib/authStore'
import { getDefaultUpiProfile, getUpiProfiles, saveUpiProfile } from '../upi/upiProfiles'

const PAYEE_NAME_KEY = 'merchant_payee_name'
const LEGACY_UPI_KEY = 'merchant_upi_override'

export interface MerchantUpiConfig {
  upiId: string
  payeeName: string
  qrImageUri?: string
}

export async function getMerchantUpiConfig(): Promise<MerchantUpiConfig> {
  const [def, savedPayee, legacyUpi] = await Promise.all([
    getDefaultUpiProfile(),
    getAppMeta<string>(PAYEE_NAME_KEY),
    getAppMeta<string>(LEGACY_UPI_KEY),
  ])
  const profile = getMerchantProfile()
  const upiId = def?.upiId?.trim() || legacyUpi?.trim() || profile?.upiId?.trim() || 'ganeshkirana@upi'
  const payeeName = savedPayee?.trim() || profile?.shopName?.trim() || 'Shree Ganesh Kirana'
  return {
    upiId,
    payeeName,
    qrImageUri: def?.qrImageUri,
  }
}

export async function saveMerchantUpiConfig(upiId: string, payeeName?: string): Promise<void> {
  const cleanedUpi = upiId.trim()
  if (!cleanedUpi) return
  await setAppMeta(LEGACY_UPI_KEY, cleanedUpi)
  if (payeeName?.trim()) {
    await setAppMeta(PAYEE_NAME_KEY, payeeName.trim())
  }
  const list = await getUpiProfiles()
  const currentDefault = list.find((p) => p.isDefault) ?? list[0]
  await saveUpiProfile({
    id: currentDefault?.id,
    label: currentDefault?.label || 'Primary Counter',
    upiId: cleanedUpi,
    qrImageUri: currentDefault?.qrImageUri,
    setAsDefault: true,
  })
}

export function buildUpiPaymentUri(params: {
  upiId: string
  payeeName: string
  amount: number
  note?: string
}): string {
  const query = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.payeeName.trim(),
    am: Math.max(0, params.amount).toFixed(2),
    cu: 'INR',
    tn: params.note?.trim() || 'UdhaarOS Payment',
  })
  return `upi://pay?${query.toString()}`
}

