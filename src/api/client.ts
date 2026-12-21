import { ApiError } from './errors'

export const API_BASE = (import.meta.env.VITE_API_BASE || '/api/outreach-admin').replace(/\/$/, '')
const TOKEN_KEY = 'outreach_token'

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

let onAuthLost: () => void = () => {}
export function setAuthLostHandler(fn: () => void) { onAuthLost = fn }

export async function api<T>(path: string, opts: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown } = {}): Promise<T> {
  const token = tokenStore.get()
  let res: Response
  try {
    res = await fetch(API_BASE + path, {
      method: opts.method || 'GET',
      headers: { Accept: 'application/json', ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store',
    })
  } catch {
    throw new ApiError(0, 'Network error — is the backend reachable?')
  }
  if (!res.ok) {
    let msg = `Request failed (${res.status})`
    try { const d = await res.json(); if (typeof d?.error === 'string') msg = d.error } catch { /* non-JSON */ }
    if (res.status === 401 && !path.startsWith('/auth/login')) onAuthLost()
    throw new ApiError(res.status, msg)
  }
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}
