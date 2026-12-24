import { api } from './client'

export const NICHES = ['COSMETICS', 'FASHION', 'SHOES', 'BAGS', 'PERFUME'] as const
export const NICHE_LABEL: Record<string, string> = { COSMETICS: 'Cosmetics', FASHION: 'Fashion', SHOES: 'Shoes', BAGS: 'Bags', PERFUME: 'Perfume' }

export type Contact = { id: string; email: string; name: string | null; role: string; score: number; status: string; kind: 'PUBLISHED'; sourceUrl: string | null; founderId: string | null }
export type FounderLite = { id: string; name: string; title: string; confidence: number; sources: string }
export type Brand = { id: string; name: string; domain: string; website: string; niche: string; status: string; source: string; phone: string | null; instagram: string | null; createdAt: string; contacts: Contact[]; founders?: FounderLite[] }
export type Overview = {
  brands: { status: string; _count: number }[]
  contacts: { status: string; _count: number }[]
  senders: { index: number; from: string; dailyCap: number; sentToday: number; remaining: number }[]
  flags: { scraperEnabled: boolean; senderEnabled: boolean }
  founders: { total: number; withEmail: number; pendingResearch: number }
  niches: { niche: string; _count: number }[]
}
export type BrandQuery = { page?: number; pageSize?: number; q?: string; niche?: string; status?: string; contact?: string; founder?: string; quality?: string; sort?: string }
export type BrandPage = { items: Brand[]; total: number; page: number; pageSize: number; facets: Record<string, number> }
export type Founder =FounderLite & { sourceUrl: string | null; brand: Brand; contacts: Contact[] }
export type ResearchResult = { brandId: string; brand: string; founders: string[]; emails: number }
export type ScrapeResult = { niche: string; query: string; engine: string; candidates: number; newBrands: number; names: string[] }
export type ScrapeLog = { id: string; niche: string; query: string; engine: string; candidates: number; newBrands: number; createdAt: string }
export type Template = { niche: string; label: string; footerHtml: string; steps: { step: number; when: string; subject: string; body: string }[] }
export type SentEmail = { id: string; step: number; senderIdx: number; status: string; error: string | null; sentAt: string; contactId: string; email: string; contactName: string | null; role: string; brandId: string; brandName: string; domain: string; niche: string }

export const authApi = {
  login: (email: string, password: string) => api<{ token: string; email: string }>('/auth/login', { method: 'POST', body: { email, password } }),
  me: () => api<{ email: string }>('/auth/me'),
}
export type SequenceRow = { id: string; email: string; name: string | null; contactStatus: string; brandId: string; brandName: string; domain: string; brandStatus: string; paused: boolean; step: number; lastSentAt: string; nextFollowUpAt: string | null }
export type ReplyRow = { id: string; email: string; step: number; subject: string | null; fromEmail: string | null; source: 'auto' | 'manual'; createdAt: string; contactName: string | null; brandId: string; brandName: string; domain: string; suppressionId: string | null }
export type Suppression = { id: string; kind: 'EMAIL' | 'DOMAIN'; value: string; reason: string; note: string | null; createdAt: string }

export const outreachApi = {
  sequences: (f: { page?: number; q?: string; state?: string }) => {
    const p = new URLSearchParams()
    Object.entries(f).forEach(([k, v]) => { if (v) p.set(k, String(v)) })
    return api<{ items: SequenceRow[]; total: number; page: number; pageSize: number }>(`/sequences?${p}`)
  },
  checkReplies: () => api<{ scanned?: number; paused?: string[]; skipped?: string }>('/check-replies', { method: 'POST' }),
  replies: () => api<{ items: ReplyRow[] }>('/replies'),
  suppressions: () => api<{ items: Suppression[] }>('/suppressions'),
  pause: (target: string, note?: string) => api<{ kind: string; value: string; contactsPaused: number }>('/pause', { method: 'POST', body: { target, note } }),
  resume: (id: string) => api<{ resumed: number }>(`/resume/${id}`, { method: 'POST' }),
  overview: () => api<Overview>('/overview'),
  brands: (f: BrandQuery) => {
    const p = new URLSearchParams()
    Object.entries(f).forEach(([k, v]) => { if (v) p.set(k, String(v)) })
    return api<BrandPage>(`/brands?${p}`)
  },
  import: (rows: { name?: string; website: string; niche: string }[]) => api<{ added: number; skipped: number }>('/brands/import', { method: 'POST', body: { rows } }),
  scrape: (niche: string) => api<{ results: ScrapeResult[] }>('/scrape', { method: 'POST', body: { niche } }),
  scrapeLogs: () => api<{ items: ScrapeLog[] }>('/scrape-logs'),
  enrich: (brandId?: string) => api('/enrich', { method: 'POST', body: brandId ? { brandId } : { limit: 40 } }),
  sendBatch: () => api<{ sent: number; failed?: number; reason?: string }>('/send-batch', { method: 'POST', body: { limit: 5 } }),
  sendNow: (contactIds: string[]) => api<{ results: { contactId: string; email: string; ok: boolean; step?: number; error?: string }[]; reason?: string }>('/send-now', { method: 'POST', body: { contactIds } }),
  sendBulk: (groups: string[], niche: string, dryRun: boolean) => api<{ matched: number; capacity: number; contacts?: { id: string; email: string; name: string | null; role: string; brandName: string; niche: string }[]; sent?: number; failed?: number; reason?: string; errors?: string[] }>('/send-bulk', { method: 'POST', body: { groups, niche, dryRun } }),
  setContact: (id: string, status: string) => api(`/contacts/${id}`, { method: 'PATCH', body: { status } }),
  setBrand: (id: string, status: string) => api(`/brands/${id}`, { method: 'PATCH', body: { status } }),
  research: (limit = 12, brandId?: string) => api<{ results: ResearchResult[] }>('/research', { method: 'POST', body: brandId ? { brandId } : { limit } }),
  founders: (f: { niche?: string; kind?: string; q?: string; withEmail?: boolean }) => {
    const p = new URLSearchParams()
    if (f.niche) p.set('niche', f.niche)
    if (f.kind) p.set('kind', f.kind)
    if (f.q) p.set('q', f.q)
    if (f.withEmail) p.set('withEmail', '1')
    return api<{ items: Founder[] }>(`/founders${p.toString() ? `?${p}` : ''}`)
  },
  setFlags: (b: { scraperEnabled?: boolean; senderEnabled?: boolean }) => api<Overview['flags']>('/settings', { method: 'PATCH', body: b }),
  templates: () => api<{ items: Template[] }>('/templates'),
  sentEmails: (f: { page?: number; pageSize?: number; q?: string; niche?: string; status?: string }) => {
    const p = new URLSearchParams()
    Object.entries(f).forEach(([k, v]) => { if (v) p.set(k, String(v)) })
    return api<{ items: SentEmail[]; total: number; page: number; pageSize: number }>(`/sent-emails${p.toString() ? `?${p}` : ''}`)
  },
}
