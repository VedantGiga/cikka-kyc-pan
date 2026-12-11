import { useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, ArrowUpDown, CheckCheck, FilterX, Search, ShieldAlert, SearchX } from 'lucide-react'
import { submissionsApi } from '../api/endpoints'
import { SUBMISSION_STATUSES, type Paged, type Submission, type SubmissionQuery, type SubmissionStatus } from '../api/types'
import { errMsg } from '../api/errors'
import { useAuth } from '../auth/AuthContext'
import { fmtDateTime } from '../lib/time'
import { cn } from '../lib/cn'
import { EmptyState, ErrorState, Pagination, TableSkeleton } from './ui/primitives'
import { STATUS_LABEL, StatusPill, TracesPill } from './ui/StatusPill'
import { SubmissionDetail } from './SubmissionDetail'
import { useToast } from './ui/Toast'

export type Fixed = { batchId?: string; status?: SubmissionStatus }

function useDebounced<T>(v: T, ms = 300): T {
  const [d, setD] = useState(v)
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t) }, [v, ms])
  return d
}

const COLS: { key: string; label: string; sortable?: boolean; className?: string }[] = [
  { key: 'fullName', label: 'Name', sortable: true },
  { key: 'panMasked', label: 'PAN' },
  { key: 'phoneMasked', label: 'Phone' },
  { key: 'batchId', label: 'Batch', sortable: true },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'tracesResult', label: 'TRACES' },
  { key: 'submittedAt', label: 'Submitted', sortable: true },
]

export function SubmissionsTable({ fixed = {}, showFilters = true, initialQ = '', initialFlagged = false, showReason = false, emptyText }: {
  fixed?: Fixed; showFilters?: boolean; initialQ?: string; initialFlagged?: boolean; showReason?: boolean; emptyText?: string
}) {
  const { can } = useAuth()
  const qc = useQueryClient()
  const toast = useToast()
  const [q, setQ] = useState(initialQ)
  const [status, setStatus] = useState<SubmissionStatus | ''>('')
  const [flagged, setFlagged] = useState(initialFlagged)
  const [batchId, setBatchId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [sort, setSort] = useState('submittedAt:desc')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [openId, setOpenId] = useState<string | null>(null)
  const dq = useDebounced(q)
  const dBatch = useDebounced(batchId)

  useEffect(() => { setQ(initialQ) }, [initialQ])
  useEffect(() => { setFlagged(initialFlagged) }, [initialFlagged])

  const query: SubmissionQuery = useMemo(() => ({
    batchId: fixed.batchId || dBatch.trim() || undefined,
    status: fixed.status || status || undefined,
    flagged: flagged || undefined,
    q: dq.trim() || undefined,
    from: from || undefined, to: to || undefined,
    page, pageSize, sort,
  }), [fixed.batchId, fixed.status, dBatch, status, flagged, dq, from, to, page, pageSize, sort])

  useEffect(() => { setPage(1) }, [dq, status, flagged, dBatch, from, to, pageSize, sort, fixed.batchId, fixed.status])
  useEffect(() => { setSel(new Set()) }, [query])

  const key = ['submissions', query] as const
  const r = useQuery({ queryKey: key, queryFn: () => submissionsApi.list(query), placeholderData: keepPreviousData })

  const bulk = useMutation({
    mutationFn: (ids: string[]) => submissionsApi.bulkReview(ids),
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: key })
      const prev = qc.getQueryData<Paged<Submission>>(key)
      if (prev) qc.setQueryData<Paged<Submission>>(key, { ...prev, items: prev.items.map((s) => ids.includes(s.id) && s.status === 'PENDING_REVIEW' ? { ...s, status: 'REVIEWED' } : s) })
      return { prev }
    },
    onError: (e, _ids, ctx) => { if (ctx?.prev) qc.setQueryData(key, ctx.prev); toast.error('Bulk review failed', errMsg(e)) },
    onSuccess: ({ updated }) => { toast.success(`${updated} submission${updated === 1 ? '' : 's'} marked reviewed`); setSel(new Set()) },
    onSettled: () => { qc.invalidateQueries({ queryKey: ['submissions'] }); qc.invalidateQueries({ queryKey: ['stats'] }); qc.invalidateQueries({ queryKey: ['batches'] }) },
  })

  const items = r.data?.items ?? []
  const selectable = items.filter((s) => s.status === 'PENDING_REVIEW')
  const allSel = selectable.length > 0 && selectable.every((s) => sel.has(s.id))
  const toggleAll = () => setSel(allSel ? new Set() : new Set(selectable.map((s) => s.id)))
  const toggle = (id: string) => setSel((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const [sk, sd] = sort.split(':')
  const setSortCol = (k: string) => setSort(sk === k ? `${k}:${sd === 'asc' ? 'desc' : 'asc'}` : `${k}:desc`)
  const canBulk = can('KYC_REVIEWER')
  const filtersActive = !!(q || status || flagged || batchId || from || to)

  return (
    <>
      {showFilters && (
        <div className="flex flex-wrap items-center gap-2 px-4 pt-4 pb-3">
          <div className="relative w-[280px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" />
            <input className="input h-9 pl-9" placeholder="Name, phone, masked PAN, ID…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search submissions" />
          </div>
          {!fixed.status && (
            <select className="input h-9 w-auto" value={status} onChange={(e) => setStatus(e.target.value as SubmissionStatus | '')} aria-label="Status filter">
              <option value="">All statuses</option>
              {SUBMISSION_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          )}
          {!fixed.batchId && <input className="input h-9 w-[170px] font-mono text-[12.5px]" placeholder="Batch e.g. 2026-12-11-B1" value={batchId} onChange={(e) => setBatchId(e.target.value)} aria-label="Batch filter" />}
          <div className="flex items-center gap-1">
            <input type="date" className="input h-9 w-[140px]" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
            <span className="text-ink-muted">–</span>
            <input type="date" className="input h-9 w-[140px]" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
          </div>
          <button className={cn('btn btn-sm h-9 border', flagged ? 'bg-orange-50 border-orange-200 text-orange-700' : 'bg-white border-line text-ink-soft hover:text-ink')} onClick={() => setFlagged((f) => !f)} aria-pressed={flagged}>
            <ShieldAlert className="h-3.5 w-3.5" />Risk flagged
          </button>
          {filtersActive && <button className="btn btn-sm h-9 text-ink-soft hover:text-ink" onClick={() => { setQ(''); setStatus(''); setFlagged(false); setBatchId(''); setFrom(''); setTo('') }}><FilterX className="h-3.5 w-3.5" />Clear</button>}
          <div className="ml-auto flex items-center gap-2">
            {canBulk && sel.size > 0 && (
              <button className="btn-primary btn-sm h-9 animate-pop-in" disabled={bulk.isPending} onClick={() => bulk.mutate([...sel])}>
                <CheckCheck className="h-3.5 w-3.5" />Mark {sel.size} reviewed
              </button>
            )}
          </div>
        </div>
      )}
      {!showFilters && canBulk && sel.size > 0 && (
        <div className="px-4 pb-3 flex justify-end"><button className="btn-primary btn-sm animate-pop-in" disabled={bulk.isPending} onClick={() => bulk.mutate([...sel])}><CheckCheck className="h-3.5 w-3.5" />Mark {sel.size} reviewed</button></div>
      )}

      <div className="mx-4 mb-4 rounded-xl border border-line overflow-hidden">
        {r.isLoading ? <TableSkeleton rows={8} cols={6} /> : r.isError ? <ErrorState error={r.error} onRetry={() => r.refetch()} /> : items.length === 0 ? (
          <EmptyState icon={SearchX} title="No submissions found" body={emptyText ?? (filtersActive ? 'Try widening your filters or clearing the search.' : 'New PAN submissions from the Cikka app will appear here.')} />
        ) : (
          <div className={cn('overflow-x-auto transition-opacity duration-150', r.isPlaceholderData && 'opacity-60')}>
            <table className="w-full">
              <thead>
                <tr>
                  {canBulk && <th className="th w-10"><input type="checkbox" className="accent-brand h-4 w-4 align-middle" checked={allSel} onChange={toggleAll} disabled={!selectable.length} aria-label="Select all pending on page" /></th>}
                  {COLS.map((c) => (
                    <th key={c.key} className="th" aria-sort={sk === c.key ? (sd === 'asc' ? 'ascending' : 'descending') : undefined}>
                      {c.sortable ? (
                        <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => setSortCol(c.key)}>
                          {c.label}{sk === c.key ? (sd === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : <ArrowUpDown className="h-3 w-3 opacity-40" />}
                        </button>
                      ) : c.label}
                    </th>
                  ))}
                  {showReason && <th className="th">Reason</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((s) => (
                  <tr key={s.id} onClick={() => setOpenId(s.id)} className={cn('cursor-pointer transition-colors hover:bg-brand-50/50', sel.has(s.id) && 'bg-brand-50/70', openId === s.id && 'bg-brand-50')}
                    tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') setOpenId(s.id) }}>
                    {canBulk && (
                      <td className="td" onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" className="accent-brand h-4 w-4 align-middle" checked={sel.has(s.id)} disabled={s.status !== 'PENDING_REVIEW'} onChange={() => toggle(s.id)} aria-label={`Select ${s.fullName}`} />
                      </td>
                    )}
                    <td className="td">
                      <div className="font-medium flex items-center gap-1.5">{s.fullName || <span className="text-ink-muted font-normal">Waiting for name</span>}{s.riskFlag && <ShieldAlert className="h-3.5 w-3.5 text-orange-500" aria-label="Risk flagged" />}{s.attempt > 1 && <span className="chip bg-zinc-100 text-ink-soft !px-1.5">#{s.attempt}</span>}</div>
                      <div className="text-[11px] text-ink-muted font-mono">{s.id}</div>
                    </td>
                    <td className="td font-mono tracking-[0.06em]">{s.panMasked}</td>
                    <td className="td font-mono text-ink-soft">{s.phoneMasked ?? '—'}</td>
                    <td className="td font-mono text-[12px] text-ink-soft">{s.batchId}</td>
                    <td className="td"><StatusPill status={s.status} /></td>
                    <td className="td"><TracesPill result={s.tracesResult} /></td>
                    <td className="td text-ink-soft tabular-nums">{fmtDateTime(s.submittedAt)}</td>
                    {showReason && <td className="td text-ink-soft max-w-[280px] truncate" title={s.tracesReason ?? ''}>{s.tracesReason ?? '—'}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {r.data && r.data.total > 0 && (
          <div className="flex items-center">
            <div className="flex-1"><Pagination page={page} pageSize={pageSize} total={r.data.total} onPage={setPage} /></div>
            <select className="input h-8 w-auto mr-4 text-[12px]" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} aria-label="Rows per page">
              {[25, 50, 100].map((n) => <option key={n} value={n}>{n} / page</option>)}
            </select>
          </div>
        )}
      </div>
      <SubmissionDetail id={openId} onClose={() => setOpenId(null)} />
    </>
  )
}
