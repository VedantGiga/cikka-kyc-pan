import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Download, Upload } from 'lucide-react'
import { batchesApi } from '../api/endpoints'
import { Card, ErrorState, Modal, Skeleton, Stat } from '../components/ui/primitives'
import { BatchPill } from '../components/ui/StatusPill'
import { SubmissionsTable } from '../components/SubmissionsTable'
import { fmtDate, fmtDateTime, fmtTime } from '../lib/time'
import { useExportBatch } from '../hooks/useExport'
import { useAuth } from '../auth/AuthContext'
import { cn } from '../lib/cn'

export function BatchDetailPage() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const { can } = useAuth()
  const q = useQuery({ queryKey: ['batch', id], queryFn: () => batchesApi.get(id) })
  const exp = useExportBatch()
  const [open, setOpen] = useState(false)
  const [scope, setScope] = useState<'pending' | 'all'>('pending')
  const b = q.data?.batch

  return (
    <>
      <Link to={b ? `/batches?date=${b.date}` : '/batches'} className="inline-flex items-center gap-1 text-[12.5px] text-ink-soft hover:text-ink mt-2"><ArrowLeft className="h-3.5 w-3.5" />Batches</Link>
      {q.isError ? <Card className="mt-4"><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card> : (
        <>
          <div className="flex items-end justify-between mt-2 mb-5">
            <div>
              {b ? <h1 className="text-[22px] font-semibold tracking-[-0.02em] flex items-center gap-3">{b.label} batch <BatchPill status={b.status} /></h1> : <Skeleton className="h-7 w-56" />}
              {b ? <p className="text-ink-soft mt-0.5"><span className="font-mono">{b.id}</span> · {fmtDate(b.date)} · {fmtTime(b.windowStart)}–{fmtTime(b.windowEnd)} IST</p> : <Skeleton className="h-4 w-72 mt-2" />}
            </div>
            {b && can('KYC_REVIEWER') && (
              <div className="flex gap-2">
                <button className="btn-ghost" onClick={() => nav(`/traces?batchId=${encodeURIComponent(b.id)}`)}><Upload className="h-4 w-4" />Upload TRACES result</button>
                <button className="btn-primary" disabled={b.counts.total === 0} onClick={() => setOpen(true)}><Download className="h-4 w-4" />Export CSV</button>
              </div>
            )}
          </div>
          <div className="grid grid-cols-4 xl:grid-cols-8 gap-3 mb-5">
            {b ? <>
              <Stat label="Total" value={b.counts.total} /><Stat label="Pending" value={b.counts.pendingReview} /><Stat label="Reviewed" value={b.counts.reviewed} /><Stat label="Exported" value={b.counts.exported} />
              <Stat label="Verified" value={b.counts.verified} /><Stat label="Action req." value={b.counts.actionRequired} /><Stat label="Rejected" value={b.counts.rejected} /><Stat label="Flagged" value={b.counts.flagged} />
            </> : Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-[66px] rounded-xl" />)}
          </div>
          {b?.exportedAt && <p className="text-[12.5px] text-ink-soft mb-3">Last exported {fmtDateTime(b.exportedAt)}{b.exportedBy ? ` by ${b.exportedBy}` : ''}{b.lastResultAt ? ` · TRACES result received ${fmtDateTime(b.lastResultAt)}` : ''}</p>}
          <Card><SubmissionsTable fixed={{ batchId: id }} /></Card>
        </>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Export batch for TRACES">
        <p className="text-[12.5px] text-ink-soft mb-4">Downloads a CSV in TRACES bulk PAN-verification format. Exported rows move to <b>Exported</b>. This action is logged.</p>
        <div className="space-y-2" role="radiogroup">
          {([['pending', 'Pending only', 'Rows not yet exported (recommended)'], ['all', 'All rows', 'Every submission in this batch, including previously exported']] as const).map(([k, l, d]) => (
            <label key={k} className={cn('flex gap-3 items-start p-3 rounded-xl border cursor-pointer transition-colors', scope === k ? 'border-brand bg-brand-50' : 'border-line hover:bg-zinc-50')}>
              <input type="radio" name="scope" className="accent-brand mt-0.5" checked={scope === k} onChange={() => setScope(k)} />
              <div><div className="font-medium text-[13px]">{l}</div><div className="text-[12px] text-ink-soft">{d}</div></div>
            </label>
          ))}
        </div>
        <div className="flex justify-end gap-2 mt-5">
          <button className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
          <button className="btn-primary" disabled={exp.isPending} onClick={() => exp.mutate({ id, scope }, { onSuccess: () => setOpen(false) })}><Download className="h-4 w-4" />{exp.isPending ? 'Exporting…' : 'Download CSV'}</button>
        </div>
      </Modal>
    </>
  )
}
