/* Mock backend for VITE_USE_MOCKS=true. In-memory, resets on reload. Never used in production builds unless explicitly enabled. */
import type {
  AuditItem, Batch, BatchStatus, ExportItem, PortalUser, Role, Stats, Submission, SubmissionStatus,
  TimelineEvent, TracesResult, UploadSummary,
} from './types'
import { ApiError } from './errors'
import { SLOTS, addDays, istToIso, istToday, currentSlot } from '../lib/time'

let seed = 42
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }
const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)]
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1))
const uid = (p: string) => `${p}_${Math.floor(rnd() * 1e12).toString(36)}`
const delay = (ms = int(180, 520)) => new Promise((r) => setTimeout(r, ms))

const FIRST = ['Aarav', 'Vivaan', 'Aditya', 'Ishaan', 'Arjun', 'Rohan', 'Kabir', 'Ananya', 'Diya', 'Saanvi', 'Priya', 'Meera', 'Kavya', 'Riya', 'Neha', 'Vedant', 'Siddharth', 'Rahul', 'Pooja', 'Sneha', 'Harsh', 'Nikhil', 'Tanvi', 'Ishita', 'Manish', 'Lakshmi', 'Suresh', 'Farhan', 'Zoya', 'Gurpreet']
const LAST = ['Sharma', 'Verma', 'Iyer', 'Nair', 'Reddy', 'Patel', 'Shah', 'Gupta', 'Mehta', 'Joshi', 'Kulkarni', 'Banerjee', 'Chatterjee', 'Singh', 'Khan', 'Das', 'Menon', 'Rao', 'Pillai', 'Agarwal']
const RISK = ['Name differs from bank account', 'Multiple attempts in 24h', 'Device shared with 3+ accounts', 'DOB implies age < 18', 'PAN previously linked to another user', 'VPN / data-centre IP']
const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const maskPan = () => `${pick([...L])}${pick([...L])}${pick([...L])}XX${int(10, 99)}XX${pick([...L])}`
const maskPhone = () => `+91 ${int(6, 9)}XXXXX${int(1000, 9999)}`.replace(/(\d{4})$/, (m) => 'X' + m.slice(1))

const ME: PortalUser = { id: 'u_admin', email: 'ops.admin@cikka.in', name: 'Vedant Kulkarni', role: 'KYC_ADMIN', isActive: true, lastLoginAt: new Date().toISOString(), totpEnabled: true }
const team: PortalUser[] = [
  ME,
  { id: 'u_rev1', email: 'priya.nair@cikka.in', name: 'Priya Nair', role: 'KYC_REVIEWER', isActive: true, lastLoginAt: new Date(Date.now() - 3600e3).toISOString(), totpEnabled: true },
  { id: 'u_rev2', email: 'rohan.mehta@cikka.in', name: 'Rohan Mehta', role: 'KYC_REVIEWER', isActive: true, lastLoginAt: new Date(Date.now() - 86400e3 * 2).toISOString(), totpEnabled: true },
  { id: 'u_view', email: 'audit@cikka.in', name: 'Compliance Viewer', role: 'KYC_VIEWER', isActive: true, lastLoginAt: null, totpEnabled: false },
  { id: 'u_old', email: 'former.ops@cikka.in', name: 'Former Ops', role: 'KYC_REVIEWER', isActive: false, lastLoginAt: new Date(Date.now() - 86400e3 * 40).toISOString(), totpEnabled: true },
]

const submissions: Submission[] = []
const timelines = new Map<string, TimelineEvent[]>()
const batchMeta = new Map<string, { exportedAt: string | null; exportedBy: string | null; lastResultAt: string | null }>()
const exportsList: ExportItem[] = []
const uploads: UploadSummary[] = []
const audit: AuditItem[] = []

const today = istToday()
const nowSlot = currentSlot()
const slotOrder = [4, 1, 2, 3] // chronological within a day

function batchId(date: string, slot: number) { return `${date}-B${slot}` }
function slotWindow(date: string, slot: number) {
  const s = SLOTS.find((x) => x.slot === slot)!
  return { start: istToIso(date, s.startHour), end: istToIso(date, s.startHour + 5, 59, 59) }
}
function isPastOrCurrent(date: string, slot: number) {
  if (date < today) return true
  if (date > today) return false
  return slotOrder.indexOf(slot) <= slotOrder.indexOf(nowSlot)
}

function logAudit(action: string, targetType: string | null, targetId: string | null, detail: string | null, at = new Date().toISOString(), actor: string | null = ME.email) {
  audit.unshift({ id: uid('aud'), at, actorEmail: actor, action, targetType, targetId, ip: actor ? `10.0.${int(0, 9)}.${int(2, 250)}` : null, detail })
}

// ---- seed 30 days ----
for (let d = 29; d >= 0; d--) {
  const date = addDays(today, -d)
  for (const slot of slotOrder) {
    if (!isPastOrCurrent(date, slot)) continue
    const id = batchId(date, slot)
    const isCurrent = date === today && slot === nowSlot
    const n = slot === 4 ? int(1, 6) : int(6, 22)
    const w = slotWindow(date, slot)
    const exported = !isCurrent && (d > 1 || (d === 1 && rnd() > 0.5))
    const reconciled = exported && d > 1
    const exportedAt = exported ? new Date(new Date(w.end).getTime() + 3600e3).toISOString() : null
    batchMeta.set(id, { exportedAt, exportedBy: exported ? pick(team.slice(0, 3)).email : null, lastResultAt: reconciled ? new Date(new Date(w.end).getTime() + 86400e3 / 2).toISOString() : null })
    if (exported) exportsList.unshift({ id: uid('exp'), batchId: id, scope: 'pending', rowCount: n, createdAt: exportedAt!, createdBy: batchMeta.get(id)!.exportedBy! })
    for (let i = 0; i < n; i++) {
      const fn = pick(FIRST), ln = pick(LAST)
      const t0 = new Date(w.start).getTime() + rnd() * (Math.min(Date.now(), new Date(w.end).getTime()) - new Date(w.start).getTime())
      const submittedAt = new Date(t0).toISOString()
      const risk = rnd() < 0.14
      let status: SubmissionStatus = 'PENDING_REVIEW'
      let tr: TracesResult = null
      let reason: string | null = null
      if (reconciled) {
        const r = rnd()
        if (r < 0.8) { status = 'VERIFIED'; tr = 'VALID' }
        else if (r < 0.9) { status = 'ACTION_REQUIRED'; tr = pick(['NAME_MISMATCH', 'DOB_MISMATCH'] as TracesResult[]); reason = tr === 'NAME_MISMATCH' ? 'Name on PAN does not match submitted name' : 'Date of birth does not match ITD records' }
        else if (r < 0.95) { status = 'REJECTED'; tr = pick(['INVALID', 'INOPERATIVE'] as TracesResult[]); reason = tr === 'INVALID' ? 'PAN does not exist' : 'PAN inoperative — not linked with Aadhaar' }
        else { status = 'EXPORTED' }
      } else if (exported) status = 'EXPORTED'
      else status = rnd() < 0.3 ? 'REVIEWED' : 'PENDING_REVIEW'
      const reviewedAt = status !== 'PENDING_REVIEW' ? new Date(t0 + 1800e3).toISOString() : null
      const verifiedAt = status === 'VERIFIED' ? new Date(t0 + 86400e3).toISOString() : null
      const sid = `sub_${date.replace(/-/g, '')}${slot}${String(i).padStart(3, '0')}`
      const s: Submission = {
        id: sid, userId: uid('usr'), batchId: id, attempt: rnd() < 0.1 ? 2 : 1,
        firstName: fn, lastName: ln, fullName: `${fn} ${ln}`,
        dob: `${String(int(1, 28)).padStart(2, '0')}/${String(int(1, 12)).padStart(2, '0')}/${int(1965, 2005)}`,
        panMasked: maskPan(), phoneMasked: rnd() < 0.95 ? maskPhone() : null,
        riskFlag: risk, riskReasons: risk ? [pick(RISK), ...(rnd() < 0.3 ? [pick(RISK)] : [])].filter((v, k, a) => a.indexOf(v) === k) : [],
        status, tracesResult: tr, tracesReason: reason, submittedAt,
        reviewedAt, reviewedBy: reviewedAt ? pick(team.slice(0, 3)).email : null,
        exportedAt: ['EXPORTED', 'VERIFIED', 'ACTION_REQUIRED', 'REJECTED'].includes(status) ? exportedAt : null,
        verifiedAt, bonusCreditedAt: verifiedAt ? new Date(new Date(verifiedAt).getTime() + 60e3).toISOString() : null, notes: null,
      }
      submissions.push(s)
      const tl: TimelineEvent[] = [{ at: submittedAt, action: 'SUBMITTED', actor: null, detail: `Submitted from Cikka app (attempt ${s.attempt})` }]
      if (risk) tl.push({ at: submittedAt, action: 'RISK_FLAGGED', actor: 'system', detail: s.riskReasons.join('; ') })
      if (reviewedAt) tl.push({ at: reviewedAt, action: 'REVIEWED', actor: s.reviewedBy, detail: null })
      if (s.exportedAt) tl.push({ at: s.exportedAt, action: 'EXPORTED', actor: batchMeta.get(id)!.exportedBy, detail: `Included in ${id} export` })
      if (tr) tl.push({ at: batchMeta.get(id)!.lastResultAt!, action: 'TRACES_RESULT', actor: 'system', detail: `${tr}${reason ? ' — ' + reason : ''}` })
      if (s.bonusCreditedAt) tl.push({ at: s.bonusCreditedAt, action: 'BONUS_CREDITED', actor: 'system', detail: '₹50 + 300 CI Points credited' })
      timelines.set(sid, tl)
    }
    if (reconciled) {
      const inB = submissions.filter((s) => s.batchId === id)
      uploads.unshift({ id: uid('upl'), fileName: `TRACES_RESULT_${id}.csv`, batchId: id, uploadedAt: batchMeta.get(id)!.lastResultAt!, uploadedBy: pick(team.slice(0, 3)).email, rows: inB.length, verified: inB.filter((s) => s.status === 'VERIFIED').length, failed: inB.filter((s) => ['ACTION_REQUIRED', 'REJECTED'].includes(s.status)).length, unmatched: 0, alreadyProcessed: 0, errors: [] })
    }
  }
}
submissions.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
for (let i = 0; i < 60; i++) {
  const s = pick(submissions)
  logAudit(pick(['SUBMISSION_VIEWED', 'PAN_REVEALED', 'SUBMISSION_REVIEWED', 'BATCH_EXPORTED', 'TRACES_UPLOADED', 'LOGIN_SUCCESS']), 'submission', s.id, null, new Date(Date.now() - rnd() * 86400e3 * 14).toISOString(), pick(team.slice(0, 4)).email)
}
audit.sort((a, b) => b.at.localeCompare(a.at))

function buildBatch(date: string, slot: 1 | 2 | 3 | 4): Batch {
  const id = batchId(date, slot)
  const s = SLOTS.find((x) => x.slot === slot)!
  const inB = submissions.filter((x) => x.batchId === id)
  const c = (st: SubmissionStatus) => inB.filter((x) => x.status === st).length
  const meta = batchMeta.get(id) || { exportedAt: null, exportedBy: null, lastResultAt: null }
  const w = slotWindow(date, slot)
  const open = date === today && slot === nowSlot
  let status: BatchStatus = open ? 'OPEN' : 'CLOSED'
  if (!isPastOrCurrent(date, slot)) status = 'OPEN'
  if (meta.exportedAt) status = 'EXPORTED'
  if (meta.lastResultAt) status = 'RECONCILED'
  return {
    id, date, slot, label: s.label, windowStart: w.start, windowEnd: w.end, status,
    counts: { total: inB.length, pendingReview: c('PENDING_REVIEW'), reviewed: c('REVIEWED'), exported: c('EXPORTED'), verified: c('VERIFIED'), actionRequired: c('ACTION_REQUIRED'), rejected: c('REJECTED'), flagged: inB.filter((x) => x.riskFlag).length },
    ...meta,
  }
}
const batchesFor = (date: string) => ([1, 2, 3, 4] as const).map((s) => buildBatch(date, s))

function parseBatchId(id: string): { date: string; slot: 1 | 2 | 3 | 4 } | null {
  const m = /^(\d{4}-\d{2}-\d{2})-B([1-4])$/.exec(id)
  return m ? { date: m[1], slot: Number(m[2]) as 1 | 2 | 3 | 4 } : null
}

// Demo convenience: open any page with ?mockAutoLogin to skip the login flow (mock mode only).
let session: PortalUser | null = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('mockAutoLogin') ? ME : null
let pendingSetup = true

function stats(days: number): Stats {
  const cnt = (st: SubmissionStatus) => submissions.filter((s) => s.status === st).length
  const series = Array.from({ length: days }, (_, i) => {
    const date = addDays(today, -(days - 1 - i))
    const inD = submissions.filter((s) => s.batchId.startsWith(date))
    return { date, submissions: inD.length, verified: inD.filter((s) => s.status === 'VERIFIED').length }
  })
  return {
    totals: { pendingReview: cnt('PENDING_REVIEW'), exported: cnt('EXPORTED'), verified: cnt('VERIFIED'), actionRequired: cnt('ACTION_REQUIRED'), rejected: cnt('REJECTED'), bonusCredited: submissions.filter((s) => s.bonusCreditedAt).length, flagged: submissions.filter((s) => s.riskFlag).length },
    deltas: { pendingReview: 12.5, exported: 8.2, verified: 4.1, actionRequired: -6.3 },
    series,
    statusSplit: (['PENDING_REVIEW', 'REVIEWED', 'EXPORTED', 'VERIFIED', 'ACTION_REQUIRED', 'REJECTED'] as SubmissionStatus[]).map((status) => ({ status, count: cnt(status) })),
    todayBatches: batchesFor(today),
  }
}

function findSub(id: string) {
  const s = submissions.find((x) => x.id === id)
  if (!s) throw new ApiError(404, 'Submission not found')
  return s
}
function pushTl(id: string, action: string, detail: string | null) {
  const t = timelines.get(id) || []
  t.push({ at: new Date().toISOString(), action, actor: ME.email, detail })
  timelines.set(id, t)
}

export async function mockHandle<T>(method: string, fullPath: string, body?: unknown): Promise<T> {
  await delay()
  const [path, query = ''] = fullPath.split('?')
  const q = new URLSearchParams(query)
  const b = (body ?? {}) as Record<string, unknown>
  const r = (v: unknown) => v as T
  let m: RegExpExecArray | null

  // auth
  if (path === '/auth/login' && method === 'POST') {
    if (!b.email || !b.password) throw new ApiError(400, 'Email and password are required')
    if (String(b.password).length < 4) throw new ApiError(401, 'Invalid email or password')
    return pendingSetup
      ? r({ step: 'totp_setup', challengeToken: 'mock-challenge', otpauthUrl: 'otpauth://totp/Cikka%20KYC:' + encodeURIComponent(String(b.email)) + '?secret=JBSWY3DPEHPK3PXP&issuer=Cikka%20KYC', secret: 'JBSWY3DPEHPK3PXP' })
      : r({ step: 'totp', challengeToken: 'mock-challenge' })
  }
  if (path === '/auth/totp' && method === 'POST') {
    if (!/^\d{6}$/.test(String(b.code)) || b.code === '000000') throw new ApiError(401, 'Invalid or expired code')
    pendingSetup = false
    session = ME
    logAudit('LOGIN_SUCCESS', 'portal_user', ME.id, null)
    return r({ user: ME })
  }
  if (path === '/auth/me' || path === '/auth/refresh') {
    if (!session) throw new ApiError(401, 'Not authenticated')
    return r({ user: session })
  }
  if (path === '/auth/logout') { session = null; return r(undefined) }
  if (!session) throw new ApiError(401, 'Not authenticated')

  if (path === '/stats') return r(stats(Number(q.get('days') || 30)))

  if (path === '/batches') return r({ items: batchesFor(q.get('date') || today) })
  if ((m = /^\/batches\/([^/]+)\/export\.csv$/.exec(path))) {
    const id = decodeURIComponent(m[1])
    const scope = q.get('scope') === 'all' ? 'all' : 'pending'
    const rows = submissions.filter((s) => s.batchId === id && (scope === 'all' || ['PENDING_REVIEW', 'REVIEWED'].includes(s.status)))
    const now = new Date().toISOString()
    rows.forEach((s) => { if (['PENDING_REVIEW', 'REVIEWED'].includes(s.status)) { s.status = 'EXPORTED'; s.exportedAt = now; pushTl(s.id, 'EXPORTED', `Included in ${id} export`) } })
    batchMeta.set(id, { ...(batchMeta.get(id) || { lastResultAt: null }), exportedAt: now, exportedBy: ME.email })
    exportsList.unshift({ id: uid('exp'), batchId: id, scope, rowCount: rows.length, createdAt: now, createdBy: ME.email })
    logAudit('BATCH_EXPORTED', 'batch', id, `${rows.length} rows (${scope})`)
    return r('PAN,NAME,DOB,REF\n' + rows.map((s) => `${s.panMasked},"${s.fullName}",${s.dob},${s.id}`).join('\n') + '\n')
  }
  if ((m = /^\/batches\/([^/]+)$/.exec(path))) {
    const p = parseBatchId(decodeURIComponent(m[1]))
    if (!p) throw new ApiError(404, 'Batch not found')
    return r({ batch: buildBatch(p.date, p.slot) })
  }

  if (path === '/submissions' && method === 'GET') {
    let items = submissions.slice()
    const bid = q.get('batchId'), st = q.get('status'), qq = (q.get('q') || '').toLowerCase().trim(), from = q.get('from'), to = q.get('to')
    if (bid) items = items.filter((s) => s.batchId === bid)
    if (st) { const set = st.split(','); items = items.filter((s) => set.includes(s.status)) }
    if (q.get('flagged') === 'true') items = items.filter((s) => s.riskFlag)
    if (qq) items = items.filter((s) => [s.fullName, s.phoneMasked || '', s.panMasked, s.id].some((v) => v.toLowerCase().includes(qq)))
    if (from) items = items.filter((s) => s.batchId.slice(0, 10) >= from)
    if (to) items = items.filter((s) => s.batchId.slice(0, 10) <= to)
    const [key, dir] = (q.get('sort') || 'submittedAt:desc').split(':') as [keyof Submission, string]
    items.sort((a, b) => String(a[key] ?? '').localeCompare(String(b[key] ?? '')) * (dir === 'asc' ? 1 : -1))
    const page = Number(q.get('page') || 1), pageSize = Number(q.get('pageSize') || 25)
    return r({ items: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, page, pageSize })
  }
  if (path === '/submissions/bulk-review' && method === 'POST') {
    const ids = (b.ids as string[]) || []
    let n = 0
    for (const id of ids) { const s = submissions.find((x) => x.id === id); if (s && s.status === 'PENDING_REVIEW') { s.status = 'REVIEWED'; s.reviewedAt = new Date().toISOString(); s.reviewedBy = ME.email; pushTl(id, 'REVIEWED', 'Bulk review'); n++ } }
    logAudit('SUBMISSIONS_BULK_REVIEWED', 'submission', null, `${n} submissions`)
    return r({ updated: n })
  }
  if ((m = /^\/submissions\/([^/]+)\/reveal$/.exec(path))) {
    const s = findSub(m[1])
    logAudit('PAN_REVEALED', 'submission', s.id, null)
    pushTl(s.id, 'PAN_REVEALED', null)
    return r({ pan: s.panMasked.replace(/X/g, () => pick([...L, ...'0123456789'])) })
  }
  if ((m = /^\/submissions\/([^/]+)\/override$/.exec(path))) {
    const s = findSub(m[1])
    s.tracesResult = b.result as TracesResult
    s.tracesReason = `Manual override: ${String(b.reason)}`
    s.status = b.result === 'VALID' ? 'VERIFIED' : 'REJECTED'
    if (s.status === 'VERIFIED') { s.verifiedAt = new Date().toISOString(); s.bonusCreditedAt = s.bonusCreditedAt || s.verifiedAt }
    pushTl(s.id, 'MANUAL_OVERRIDE', `${String(b.result)} — ${String(b.reason)}`)
    logAudit('SUBMISSION_OVERRIDDEN', 'submission', s.id, String(b.result))
    return r({ submission: { ...s } })
  }
  if ((m = /^\/submissions\/([^/]+)$/.exec(path))) {
    const s = findSub(m[1])
    if (method === 'PATCH') {
      if (b.action === 'review') { s.status = 'REVIEWED'; s.reviewedAt = new Date().toISOString(); s.reviewedBy = ME.email; pushTl(s.id, 'REVIEWED', null) }
      else if (b.action === 'reject') { if (!b.reason) throw new ApiError(400, 'Reason is required'); s.status = 'REJECTED'; s.tracesReason = String(b.reason); pushTl(s.id, 'REJECTED', String(b.reason)) }
      else if (b.action === 'note') { s.notes = [s.notes, String(b.note)].filter(Boolean).join('\n'); pushTl(s.id, 'NOTE_ADDED', String(b.note)) }
      logAudit(`SUBMISSION_${String(b.action).toUpperCase()}`, 'submission', s.id, null)
      return r({ submission: { ...s } })
    }
    return r({ submission: { ...s }, timeline: (timelines.get(s.id) || []).slice().sort((a, b2) => a.at.localeCompare(b2.at)) })
  }

  if (path === '/traces/upload') {
    const fd = body as FormData
    const file = fd.get('file') as File
    const text = await file.text()
    const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(1)
    const errors: { row: number; message: string }[] = []
    let verified = 0, failed = 0, unmatched = 0
    lines.forEach((l, i) => {
      const v = int(0, 19)
      if (v < 13) verified++
      else if (v < 16) failed++
      else if (v < 18) { unmatched++; errors.push({ row: i + 2, message: 'No matching submission for PAN/reference' }) }
      else errors.push({ row: i + 2, message: `Unrecognised status value "${l.split(',')[2] ?? ''}"`.slice(0, 120) })
    })
    const up: UploadSummary = { id: uid('upl'), fileName: file.name, batchId: (fd.get('batchId') as string) || null, uploadedAt: new Date().toISOString(), uploadedBy: ME.email, rows: lines.length, verified, failed, unmatched, alreadyProcessed: Math.max(0, lines.length - verified - failed - unmatched - errors.length + unmatched), errors }
    up.alreadyProcessed = Math.max(0, lines.length - verified - failed - errors.length)
    uploads.unshift(up)
    logAudit('TRACES_UPLOADED', 'upload', up.id, file.name)
    return r({ upload: up })
  }
  if (path === '/traces/uploads') return r({ items: uploads })
  if (path === '/exports') return r({ items: exportsList })
  if (path === '/audit') {
    const qq = (q.get('q') || '').toLowerCase(), act = q.get('action')
    let items = audit.filter((a) => (!act || a.action === act) && (!qq || [a.actorEmail, a.action, a.targetId, a.detail, a.ip].some((v) => (v || '').toLowerCase().includes(qq))))
    const page = Number(q.get('page') || 1), pageSize = Number(q.get('pageSize') || 25)
    const total = items.length
    items = items.slice((page - 1) * pageSize, page * pageSize)
    return r({ items, total })
  }
  if (path === '/team' && method === 'GET') return r({ items: team })
  if (path === '/team' && method === 'POST') {
    if (team.some((u) => u.email === b.email)) throw new ApiError(409, 'A user with this email already exists')
    const u: PortalUser = { id: uid('u'), email: String(b.email), name: String(b.name), role: b.role as Role, isActive: true, lastLoginAt: null, totpEnabled: false }
    team.push(u)
    logAudit('TEAM_USER_CREATED', 'portal_user', u.id, u.email)
    return r({ emailSent: true, user: u, tempPassword: `Ck-${Math.random().toString(36).slice(2, 8)}-${Math.random().toString(36).slice(2, 8).toUpperCase()}!` })
  }
  if ((m = /^\/team\/([^/]+)\/reset$/.exec(path))) {
    const u = team.find((x) => x.id === m![1])
    if (!u) throw new ApiError(404, 'User not found')
    if (b.resetAuthenticator !== false) u.totpEnabled = false
    logAudit('TEAM_USER_RESET', 'portal_user', u.id, u.email)
    return r({ user: { ...u }, tempPassword: `Ck-${Math.random().toString(36).slice(2, 8)}-${Math.random().toString(36).slice(2, 8).toUpperCase()}!`, emailSent: true })
  }
  if ((m = /^\/team\/([^/]+)$/.exec(path))) {
    const u = team.find((x) => x.id === m![1])
    if (!u) throw new ApiError(404, 'User not found')
    if (u.id === ME.id) throw new ApiError(400, 'You cannot modify your own account')
    if (b.role) u.role = b.role as Role
    if (typeof b.isActive === 'boolean') u.isActive = b.isActive
    logAudit('TEAM_USER_UPDATED', 'portal_user', u.id, JSON.stringify(b))
    return r({ user: { ...u } })
  }
  throw new ApiError(404, `Mock: no handler for ${method} ${path}`)
}
