import { db } from '../db/dexie'
import { getLocalSession } from './localSession'
import type {
  ResolveConflictRequest,
  ResolveConflictResponse,
  SimulateConflictRequest,
  SimulateConflictResponse,
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
} from '../types/contract'

export const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'
const TOKEN_STORAGE_KEY = 'udhaar_auth_token'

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
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new OfflineError('Device is offline')
  }

  const simOffline = await db.appMeta.get('simulateOffline')
  if (simOffline?.value === true) {
    throw new OfflineError('Device is offline')
  }

  const token =
    (typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_STORAGE_KEY) : null) ||
    getLocalSession()?.token ||
    null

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

export function getHealth(): Promise<{ ok: boolean; timestamp: string }> {
  return apiRequest('/health')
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

export async function getGoogleAuthStatus(): Promise<{ configured: boolean }> {
  try {
    return await apiRequest('/auth/google/status')
  } catch {
    return { configured: false }
  }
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

export function resolveConflict(payload: ResolveConflictRequest): Promise<ResolveConflictResponse> {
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
