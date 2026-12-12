import { db } from '../../db/dexie'
import { getLocalSession } from '../../lib/localSession'

export interface MerchantProfile {
  id: string
  shopName: string
  email: string
  upiId: string
}

const TOKEN_STORAGE_KEY = 'udhaar_auth_token'

export function getAuthToken(): string | null {
  if (typeof localStorage === 'undefined') return null
  return localStorage.getItem(TOKEN_STORAGE_KEY) || getLocalSession()?.token || null
}

export async function getMerchantProfile(): Promise<MerchantProfile | null> {
  const entry = await db.appMeta.get('merchantProfile')
  if (!entry || typeof entry.value !== 'object' || entry.value === null) {
    return null
  }
  const value = entry.value as Record<string, unknown>
  if (
    typeof value.id === 'string' &&
    typeof value.shopName === 'string' &&
    typeof value.email === 'string' &&
    typeof value.upiId === 'string'
  ) {
    return {
      id: value.id,
      shopName: value.shopName,
      email: value.email,
      upiId: value.upiId,
    }
  }
  return null
}

export async function saveAuthSession(token: string, merchant: MerchantProfile): Promise<void> {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(TOKEN_STORAGE_KEY, token)
  }
  await db.transaction('rw', db.appMeta, async () => {
    await db.appMeta.put({ key: 'authToken', value: token })
    await db.appMeta.put({ key: 'merchantProfile', value: merchant })
  })
}

export async function clearAuthSession(): Promise<void> {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(TOKEN_STORAGE_KEY)
  }
  await db.transaction('rw', db.appMeta, async () => {
    await db.appMeta.delete('authToken')
    await db.appMeta.delete('merchantProfile')
  })
}
