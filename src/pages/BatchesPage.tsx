import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Download, Moon, Sun, Sunrise, Sunset } from 'lucide-react'
import { batchesApi } from '../api/endpoints'
import type { Batch } from '../api/types'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, ErrorState, Skeleton } from '../components/ui/primitives'
import { BatchPill } from '../components/ui/StatusPill'
import { addDays, fmtDate, fmtDateTime, istToday, SLOTS } from '../lib/time'
import { useExportBatch } from '../hooks/useExport'
import { useAuth } from '../auth/AuthContext'
import { cn } from '../lib/cn'

const ICON = { 1: Sunrise, 2: Sun, 3: Sunset, 4: Moon } as const

function Count({ label, v, tone }: { label: string; v: number; tone: string }) {
  return <div className="flex items-center justify-between text-[12.5px]"><span className="flex items-center gap-2 text-ink-soft"><span className={cn('h-1.5 w-1.5 rounded-full', tone)} />{label}</span><span className="tabular-nums font-medium">{v}</span></div>
}

function BatchCard({ b, highlight }: { b: Batch; highlight: boolean }) {
  const Icon = ICON[b.slot]
  const exp = useExportBatch()
  const { can } = useAuth()
  const win = SLOTS.find((s) => s.slot === b.slot)?.window
  const c = b.counts
  return (
    <Card className={cn('p-5 flex flex-col transition-all duration-200 hover:shadow-pop', highlight && 'ring-2 ring-brand/40')}>
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-brand-tint text-brand grid place-items-center"><Icon className="h-5 w-5" /></div>
          <div><div className="font-semibold">{b.label}</div><div className="text-[12px] text-ink-soft tabular-nums">{win} IST</div></div>
        </div>
        <BatchPill status={b.status} />
      </div>
      <div className="mt-4 flex items-baseline gap-2"><span className="text-[30px] font-semibold tabular-nums tracking-[-0.03em]">{c.total}</span><span className="text-ink-soft text-[12.5px]">submissions</span>{c.flagged > 0 && <span className="chip bg-orange-50 text-orange-700 ml-auto">{c.flagged} flagged</span>}</div>
      <div className="mt-3 space-y-1.5">
        <Count label="Pending review" v={c.pendingReview} tone="bg-amber-500" />
        <Count label="Reviewed" v={c.reviewed} tone="bg-sky-500" />
        <Count label="Exported" v={c.exported} tone="bg-brand" />
        <Count label="Verified" v={c.verified} tone="bg-emerald-500" />
        <Count label="Action required" v={c.actionRequired} tone="bg-orange-500" />
        <Count label="Rejected" v={c.rejected} tone="bg-red-500" />
      </div>
      <div className="text-[11.5px] text-ink-muted mt-3 font-mono">{b.id}{b.exportedAt && <span className="font-sans"> · exported {fmtDateTime(b.exportedAt)}</span>}</div>
      <div className="mt-4 pt-4 border-t border-line flex gap-2">
        <Link to={`/batches/${encodeURIComponent(b.id)}`} className="btn-ghost btn-sm flex-1">Open</Link>
        {can('KYC_REVIEWER') && <button className="btn-ghost btn-sm" disabled={c.total === 0 || exp.isPending} onClick={() => exp.mutate({ id: b.id, scope: 'pending' })}><Download className="h-3.5 w-3.5" />Export</button>}
      </div>
    </Card>
  )
}

export function BatchesPage() {
  const [sp, setSp] = useSearchParams()
  const date = sp.get('date') || istToday()
  const slot = Number(sp.get('slot') || 0)
  const set = (d: string) => { const n = new URLSearchParams(sp); n.set('date', d); setSp(n, { replace: true }) }
  const q = useQuery({ queryKey: ['batches', date], queryFn: () => batchesApi.byDate(date) })
  const items = (q.data?.items ?? []).slice().sort((a, b) => a.slot - b.slot)

  return (
    <>
      <PageHeader title="Batches" subtitle={`Four IST collection windows per day · ${fmtDate(date)}`}
        right={
          <div className="flex items-center gap-1.5">
            <button className="btn-ghost btn-sm !px-2" onClick={() => set(addDays(date, -1))} aria-label="Previous day"><ChevronLeft className="h-4 w-4" /></button>
            <input type="date" className="input h-8 w-[150px]" value={date} max={istToday()} onChange={(e) => e.target.value && set(e.target.value)} aria-label="Batch date" />
            <button className="btn-ghost btn-sm !px-2" onClick={() => set(addDays(date, 1))} disabled={date >= istToday()} aria-label="Next day"><ChevronRight className="h-4 w-4" /></button>
            {date !== istToday() && <button className="btn-ghost btn-sm" onClick={() => set(istToday())}>Today</button>}
          </div>
        } />
      {q.isError ? <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card> : (
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
          {q.isLoading ? Array.from({ length: 4 }).map((_, i) => <Card key={i} className="p-5 space-y-3"><Skeleton className="h-10 w-32" /><Skeleton className="h-8 w-16" />{Array.from({ length: 6 }).map((__, j) => <Skeleton key={j} className="h-3.5" />)}</Card>)
            : items.map((b) => <BatchCard key={b.id} b={b} highlight={slot === b.slot} />)}
        </div>
      )}
    </>
  )
}
