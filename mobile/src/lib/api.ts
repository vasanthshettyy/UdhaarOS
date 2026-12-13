import * as Network from 'expo-network'
import { getAppMeta } from '../db/sqlite'
import { getAuthToken } from './authStore'
import type {
  ResolveConflictRequest,
  ResolveConflictResponse,
  SimulateConflictRequest,
  SimulateConflictResponse,
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
} from '../types/contract'

export const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://192.168.137.1:5000/api'

export class OfflineError extends Error {
  constructor(message = 'Device is offline') {
    super(message)
    this.name = 'OfflineError'
  }
}

export class ApiError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

export interface AuthResponse {
  token: string
  merchant: {
    id: string
    shopName: string
    email: string
    upiId: string
  }
}

interface ApiErrorBody {
  error?: string
  code?: string
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const netState = await Network.getNetworkStateAsync()
  if (netState.isConnected === false) {
    throw new OfflineError('Device is offline')
  }

  const simOffline = await getAppMeta<boolean>('simulateOffline')
  if (simOffline === true) {
    throw new OfflineError('Device is offline')
  }

  const token = getAuthToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  })

  const data = (await response.json().catch(() => ({}))) as T & ApiErrorBody
  if (!response.ok) {
    throw new ApiError(
      response.status,
      data.code || 'INTERNAL_ERROR',
      data.error || 'Request failed.',
    )
  }
  return data
}

export function loginMerchant(payload: { email: string; password: string }): Promise<AuthResponse> {
  return apiRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function registerMerchant(payload: {
  shopName: string
  email: string
  upiId: string
  password: string
}): Promise<AuthResponse> {
  return apiRequest('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function syncPush(payload: SyncPushRequest): Promise<SyncPushResponse> {
  return apiRequest('/sync/push', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function syncPull(since?: string): Promise<SyncPullResponse> {
  const query = since ? `?since=${encodeURIComponent(since)}` : ''
  return apiRequest(`/sync/pull${query}`)
}

export function resolveConflictApi(
  payload: ResolveConflictRequest,
): Promise<ResolveConflictResponse> {
  return apiRequest('/sync/resolve', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function simulateConflict(
  payload: SimulateConflictRequest,
): Promise<SimulateConflictResponse> {
  return apiRequest('/sync/simulate-conflict', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function createRazorpayPaymentLink(payload: {
  customerId: string
  customerName: string
  customerPhone: string
  amount: number
  note?: string
}): Promise<{ shortUrl: string; linkId: string }> {
  return apiRequest('/payments/razorpay-link', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function checkRazorpayLinkStatus(
  linkId: string,
): Promise<{ paid: boolean; status: string; amount?: number }> {
  return apiRequest(`/payments/razorpay-status/${encodeURIComponent(linkId)}`)
}
