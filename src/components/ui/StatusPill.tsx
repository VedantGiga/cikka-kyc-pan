import type { BatchStatus, SubmissionStatus, TracesResult } from '../../api/types'
import { cn } from '../../lib/cn'

const SUB: Record<SubmissionStatus, [string, string]> = {
  NAME_PENDING: ['Waiting for name', 'bg-zinc-100 text-zinc-600 ring-zinc-200'],
  PENDING_REVIEW: ['Pending review', 'bg-amber-50 text-amber-700 ring-amber-200/70'],
  REVIEWED: ['Reviewed', 'bg-sky-50 text-sky-700 ring-sky-200/70'],
  EXPORTED: ['Exported', 'bg-brand-tint text-brand-700 ring-brand-200'],
  VERIFIED: ['Verified', 'bg-emerald-50 text-emerald-700 ring-emerald-200/70'],
  ACTION_REQUIRED: ['Action required', 'bg-orange-50 text-orange-700 ring-orange-200/70'],
  REJECTED: ['Rejected', 'bg-red-50 text-red-700 ring-red-200/70'],
}
const BATCH: Record<BatchStatus, [string, string]> = {
  OPEN: ['Open', 'bg-sky-50 text-sky-700 ring-sky-200/70'],
  CLOSED: ['Closed', 'bg-amber-50 text-amber-700 ring-amber-200/70'],
  EXPORTED: ['Exported', 'bg-brand-tint text-brand-700 ring-brand-200'],
  RECONCILED: ['Reconciled', 'bg-emerald-50 text-emerald-700 ring-emerald-200/70'],
}
export const STATUS_LABEL = Object.fromEntries(Object.entries(SUB).map(([k, v]) => [k, v[0]])) as Record<SubmissionStatus, string>
export const STATUS_COLOR: Record<SubmissionStatus, string> = {
  NAME_PENDING: '#A1A1AA', PENDING_REVIEW: '#F59E0B', REVIEWED: '#0EA5E9', EXPORTED: '#7C3AED', VERIFIED: '#10B981', ACTION_REQUIRED: '#F97316', REJECTED: '#EF4444',
}

export function StatusPill({ status }: { status: SubmissionStatus }) {
  const [l, c] = SUB[status] ?? [status, 'bg-zinc-100 text-zinc-700 ring-zinc-200']
  return <span className={cn('chip ring-1 ring-inset', c)}>{l}</span>
}
export function BatchPill({ status }: { status: BatchStatus }) {
  const [l, c] = BATCH[status] ?? [status, 'bg-zinc-100 text-zinc-700 ring-zinc-200']
  return <span className={cn('chip ring-1 ring-inset', c)}>{l}</span>
}
export function TracesPill({ result }: { result: TracesResult }) {
  if (!result) return <span className="text-ink-muted">—</span>
  const ok = result === 'VALID'
  return <span className={cn('chip ring-1 ring-inset', ok ? 'bg-emerald-50 text-emerald-700 ring-emerald-200/70' : result === 'UNKNOWN' ? 'bg-zinc-100 text-zinc-700 ring-zinc-200' : 'bg-red-50 text-red-700 ring-red-200/70')}>{result.replace('_', ' ')}</span>
}
