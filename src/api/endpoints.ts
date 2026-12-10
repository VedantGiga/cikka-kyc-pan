import { api, downloadFile, qs, uploadForm } from './client'
import type {
  AuditItem, Batch, ExportItem, LoginResponse, Paged, PortalUser, Role, Stats, Submission,
  SubmissionAction, SubmissionQuery, TimelineEvent, UploadSummary,
} from './types'

export const authApi = {
  login: (email: string, password: string) =>
    api<LoginResponse>('/auth/login', { method: 'POST', body: { email, password }, retryOnAuth: false }),
  totp: (challengeToken: string, code: string) =>
    api<{ user: PortalUser }>('/auth/totp', { method: 'POST', body: { challengeToken, code }, retryOnAuth: false }),
  me: () => api<{ user: PortalUser }>('/auth/me'),
  refresh: () => api<{ user: PortalUser }>('/auth/refresh', { method: 'POST', retryOnAuth: false }),
  logout: () => api<void>('/auth/logout', { method: 'POST', retryOnAuth: false }),
}

export const statsApi = { get: (days: number) => api<Stats>(`/stats${qs({ days })}`) }

export const batchesApi = {
  byDate: (date: string) => api<{ items: Batch[] }>(`/batches${qs({ date })}`),
  get: (id: string) => api<{ batch: Batch }>(`/batches/${encodeURIComponent(id)}`),
  exportCsv: (id: string, scope: 'pending' | 'all') =>
    downloadFile(`/batches/${encodeURIComponent(id)}/export.csv${qs({ scope })}`, `${id}-${scope}.csv`),
}

export const submissionsApi = {
  list: (q: SubmissionQuery) => api<Paged<Submission>>(`/submissions${qs({ ...q, flagged: q.flagged ? 'true' : undefined })}`),
  get: (id: string) => api<{ submission: Submission; timeline: TimelineEvent[] }>(`/submissions/${encodeURIComponent(id)}`),
  reveal: (id: string) => api<{ pan: string }>(`/submissions/${encodeURIComponent(id)}/reveal`, { method: 'POST' }),
  bulkReview: (ids: string[]) => api<{ updated: number }>('/submissions/bulk-review', { method: 'POST', body: { ids } }),
  act: (id: string, body: SubmissionAction) => api<{ submission: Submission }>(`/submissions/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  override: (id: string, result: 'VALID' | 'INVALID', reason: string) =>
    api<{ submission: Submission }>(`/submissions/${encodeURIComponent(id)}/override`, { method: 'POST', body: { result, reason } }),
}

export const tracesApi = {
  upload: (file: File, batchId: string | undefined, onProgress?: (p: number) => void) => {
    const fd = new FormData()
    fd.append('file', file)
    if (batchId) fd.append('batchId', batchId)
    return uploadForm<{ upload: UploadSummary }>('/traces/upload', fd, onProgress)
  },
  uploads: () => api<{ items: UploadSummary[] }>('/traces/uploads'),
}

export const exportsApi = { list: () => api<{ items: ExportItem[] }>('/exports') }

export const auditApi = {
  list: (p: { page: number; pageSize: number; q?: string; action?: string }) =>
    api<{ items: AuditItem[]; total: number }>(`/audit${qs(p)}`),
}

export type InviteResult = { user: PortalUser; tempPassword: string; emailSent?: boolean; emailError?: string }

export const teamApi = {
  list: () => api<{ items: PortalUser[] }>('/team'),
  create: (b: { email: string; name: string; role: Role }) => api<InviteResult>('/team', { method: 'POST', body: b }),
  resendInvite: (id: string, b: { resetAuthenticator: boolean }) => api<InviteResult>(`/team/${encodeURIComponent(id)}/reset`, { method: 'POST', body: b }),
  update: (id: string, b: { role?: Role; isActive?: boolean }) => api<{ user: PortalUser }>(`/team/${encodeURIComponent(id)}`, { method: 'PATCH', body: b }),
}
