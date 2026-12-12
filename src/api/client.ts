import { ApiError } from './errors'

export const API_BASE = (import.meta.env.VITE_API_BASE || '/api/kyc-admin').replace(/\/$/, '')
export const USE_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true'

export { ApiError }

// Lazily loaded so mock data never ships in the main chunk.
async function mockHandle<T>(method: string, path: string, body?: unknown): Promise<T> {
  const m = await import('./mock')
  return m.mockHandle<T>(method, path, body)
}

type Opts = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown
  /** set false for auth endpoints so a 401 doesn't trigger refresh */
  retryOnAuth?: boolean
  signal?: AbortSignal
}

let onAuthLost: () => void = () => {}
export function setAuthLostHandler(fn: () => void) { onAuthLost = fn }

let refreshing: Promise<boolean> | null = null
function refreshOnce(): Promise<boolean> {
  if (!refreshing) {
    refreshing = rawFetch('/auth/refresh', { method: 'POST' })
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => { setTimeout(() => { refreshing = null }, 0) })
  }
  return refreshing
}

function rawFetch(path: string, opts: { method?: string; body?: BodyInit; json?: boolean; signal?: AbortSignal } = {}) {
  const headers: Record<string, string> = { 'X-KYC-Portal': '1', Accept: 'application/json' }
  if (opts.json) headers['Content-Type'] = 'application/json'
  return fetch(API_BASE + path, {
    method: opts.method || 'GET',
    credentials: 'include',
    headers,
    body: opts.body,
    signal: opts.signal,
    cache: 'no-store',
  })
}

/** Some servers/proxies send `error` as an object ({ code, message }) — always end up with text. */
function errorText(raw: unknown): string | undefined {
  if (!raw) return undefined
  if (typeof raw === 'string') return raw
  if (typeof raw === 'object') {
    const o = raw as { message?: unknown; code?: unknown }
    if (typeof o.message === 'string' && o.message) return o.message
    if (typeof o.code === 'string' && o.code) return o.code
  }
  return undefined
}

async function toError(res: Response): Promise<ApiError> {
  let msg = `Request failed (${res.status})`
  let code: string | undefined
  let retry: number | undefined
  try {
    const data = (await res.json()) as { error?: unknown; message?: unknown; code?: string; retryAfterSeconds?: number }
    const text = errorText(data?.error) || errorText(data?.message)
    if (text) msg = text
    code = typeof data?.code === 'string' ? data.code : (data?.error as { code?: string } | undefined)?.code
    retry = data?.retryAfterSeconds
  } catch { /* non-JSON */ }
  if (retry === undefined) {
    const h = res.headers.get('Retry-After')
    if (h && !Number.isNaN(Number(h))) retry = Number(h)
  }
  return new ApiError(res.status, msg, code, retry)
}

/** Core request with one-shot refresh+retry on 401. */
async function send(path: string, init: { method?: string; body?: BodyInit; json?: boolean; signal?: AbortSignal }, retryOnAuth: boolean): Promise<Response> {
  let res: Response
  try {
    res = await rawFetch(path, init)
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new ApiError(0, 'Network error — is the backend reachable?')
  }
  if (res.status === 401 && retryOnAuth) {
    const ok = await refreshOnce()
    if (ok) {
      res = await rawFetch(path, init)
      if (res.status !== 401) return res
    }
    onAuthLost()
  }
  return res
}

export async function api<T>(path: string, opts: Opts = {}): Promise<T> {
  const method = opts.method || 'GET'
  const retryOnAuth = opts.retryOnAuth !== false
  if (USE_MOCKS) return mockHandle<T>(method, path, opts.body)
  const res = await send(path, {
    method,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    json: opts.body !== undefined,
    signal: opts.signal,
  }, retryOnAuth)
  if (!res.ok) throw await toError(res)
  if (res.status === 204) return undefined as T
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

/** Multipart upload with progress (XHR, since fetch has no upload progress). */
export function uploadForm<T>(path: string, form: FormData, onProgress?: (pct: number) => void): Promise<T> {
  if (USE_MOCKS) {
    return new Promise((resolve, reject) => {
      let p = 0
      const t = setInterval(() => {
        p = Math.min(100, p + 20); onProgress?.(p)
        if (p >= 100) { clearInterval(t); mockHandle<T>('POST', path, form).then(resolve, reject) }
      }, 150)
    })
  }
  const attempt = () => new Promise<{ status: number; body: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', API_BASE + path)
    xhr.withCredentials = true
    xhr.setRequestHeader('X-KYC-Portal', '1')
    xhr.setRequestHeader('Accept', 'application/json')
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100)) }
    xhr.onload = () => resolve({ status: xhr.status, body: xhr.responseText })
    xhr.onerror = () => reject(new ApiError(0, 'Network error during upload'))
    xhr.send(form)
  })
  return (async () => {
    let r = await attempt()
    if (r.status === 401) {
      if (await refreshOnce()) r = await attempt()
      if (r.status === 401) { onAuthLost(); throw new ApiError(401, 'Session expired') }
    }
    let data: unknown
    try { data = r.body ? JSON.parse(r.body) : undefined } catch { data = undefined }
    if (r.status < 200 || r.status >= 300) {
      const d = data as { error?: unknown; code?: string } | undefined
      throw new ApiError(r.status, errorText(d?.error) || `Upload failed (${r.status})`, d?.code)
    }
    return data as T
  })()
}

/** Download a file (CSV) via fetch → blob → object URL, keeping cookies + CSRF header. */
export async function downloadFile(path: string, fallbackName: string): Promise<string> {
  let blob: Blob
  let name = fallbackName
  if (USE_MOCKS) {
    const csv = await mockHandle<string>('GET', path)
    blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  } else {
    const res = await send(path, { method: 'GET' }, true)
    if (!res.ok) throw await toError(res)
    const cd = res.headers.get('Content-Disposition') || ''
    const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd)
    if (m) name = decodeURIComponent(m[1]).replace(/[\\/]/g, '_')
    blob = await res.blob()
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
  return name
}

export function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '' || v === false) continue
    sp.set(k, String(v))
  }
  const s = sp.toString()
  return s ? `?${s}` : ''
}
