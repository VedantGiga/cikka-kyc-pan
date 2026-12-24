import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PauseCircle, Search } from 'lucide-react'
import { outreachApi } from '../api/outreach'
import { errMsg } from '../api/errors'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, EmptyState, ErrorState, Pagination, TableSkeleton } from '../components/ui/primitives'
import { useToast } from '../components/ui/Toast'
import { relTime } from '../lib/time'
import { cn } from '../lib/cn'

export function RepliesPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [state, setState] = useState('')
  const [target, setTarget] = useState('')
  const [note, setNote] = useState('')

  const list = useQuery({ queryKey: ['sequences', page, q, state], queryFn: () => outreachApi.sequences({ page, q: q || undefined, state: state || undefined }) })
  const sup = useQuery({ queryKey: ['suppressions'], queryFn: outreachApi.suppressions })
  const refresh = () => { qc.invalidateQueries({ queryKey: ['sequences'] }); qc.invalidateQueries({ queryKey: ['suppressions'] }) }

  const pauseM = useMutation({
    mutationFn: (v: { target: string; note?: string }) => outreachApi.pause(v.target, v.note),
    onSuccess: (r) => { toast.success(`Paused ${r.value} (${r.contactsPaused} contact${r.contactsPaused === 1 ? '' : 's'} stopped)`); setTarget(''); setNote(''); refresh() },
    onError: (e) => toast.error(errMsg(e)),
  })
  const resumeM = useMutation({
    mutationFn: (id: string) => outreachApi.resume(id),
    onSuccess: (r) => { toast.success(`Resumed ${r.resumed} contact${r.resumed === 1 ? '' : 's'}`); refresh() },
    onError: (e) => toast.error(errMsg(e)),
  })

  const checkM = useMutation({
    mutationFn: outreachApi.checkReplies,
    onSuccess: (r) => { toast.success(r.skipped ? r.skipped : `Scanned ${r.scanned ?? 0} new mail(s), paused ${r.paused?.length ?? 0}`); refresh() },
    onError: (e) => toast.error(errMsg(e)),
  })

  const items = list.data?.items ?? []
  const total = list.data?.total ?? 0

  return (
    <>
      <PageHeader title="Replies & Follow-ups" subtitle="When a brand replies to business@cikka.club, pause it here so step 2 / step 3 follow-ups stop." />

      <Card className="p-4 mb-4">
        <div className="flex items-center justify-between mb-2">
          <div className="text-[13px] font-medium text-ink">Pause follow-ups</div>
          <button className="btn h-8 text-[12px]" disabled={checkM.isPending} onClick={() => checkM.mutate()}>{checkM.isPending ? 'Checking…' : 'Check mailbox now'}</button>
        </div>
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (target.trim()) pauseM.mutate({ target, note: note || undefined }) }}>
          <input className="input h-9 w-[280px]" placeholder="email (vishesh@thestruttstore.com) or domain" value={target} onChange={(e) => setTarget(e.target.value)} />
          <input className="input h-9 w-[240px]" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn btn-primary h-9" disabled={pauseM.isPending || !target.trim()}>Pause</button>
        </form>
        <p className="text-[11.5px] text-ink-soft mt-2">An email pauses that person; a domain pauses everyone at that company (all contacts of the brand too). They stay blocked even from manual sends until resumed.</p>
        {(sup.data?.items.length ?? 0) > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {sup.data!.items.map((s) => (
              <span key={s.id} className="chip bg-emerald-100 text-emerald-800 gap-1.5" title={s.note ?? undefined}>
                {s.value} <span className="opacity-60">({s.kind.toLowerCase()})</span>
                <button className="underline" onClick={() => resumeM.mutate(s.id)}>resume</button>
              </span>
            ))}
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="px-4 pt-4 pb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-[260px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" />
              <input className="input h-9 pl-9" placeholder="Brand, domain, or email…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} />
            </div>
            <select className="input h-9 w-44" value={state} onChange={(e) => { setState(e.target.value); setPage(1) }} aria-label="Filter">
              <option value="">All sequences</option>
              <option value="active">Active (follow-ups pending)</option>
              <option value="paused">Paused / replied</option>
            </select>
          </div>
          <div className="text-[12.5px] text-ink-soft tabular-nums">{total.toLocaleString('en-IN')} contact{total === 1 ? '' : 's'}</div>
        </div>

        {list.isLoading ? <TableSkeleton rows={8} cols={6} />
          : list.isError ? <ErrorState error={list.error} onRetry={() => list.refetch()} />
          : items.length === 0 ? <EmptyState icon={PauseCircle} title="Nothing here" body="Contacts appear once the first email has been sent." />
          : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-t border-b border-line text-[11.5px] font-medium text-ink-soft bg-zinc-50/60">
                    <th className="py-2.5 px-4">Brand</th><th className="py-2.5 px-4">Contact</th><th className="py-2.5 px-4">Step</th>
                    <th className="py-2.5 px-4">Next follow-up</th><th className="py-2.5 px-4">State</th><th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-[13px]">
                  {items.map((r) => (
                    <tr key={r.id} className="hover:bg-zinc-50/50">
                      <td className="py-3 px-4"><div className="font-medium text-ink">{r.brandName}</div><div className="text-[11.5px] text-ink-soft">{r.domain}</div></td>
                      <td className="py-3 px-4"><div>{r.email}</div>{r.name && <div className="text-[11.5px] text-ink-soft">{r.name}</div>}</td>
                      <td className="py-3 px-4 text-[12px] tabular-nums">{r.step}/3 · {relTime(r.lastSentAt)}</td>
                      <td className="py-3 px-4 text-[12px] text-ink-soft">{r.paused ? '—' : r.nextFollowUpAt ? new Date(r.nextFollowUpAt).toLocaleDateString() : r.step >= 3 ? 'Sequence done' : '—'}</td>
                      <td className="py-3 px-4"><span className={cn('chip', r.paused ? 'bg-emerald-100 text-emerald-800' : 'bg-brand-tint text-brand')}>{r.paused ? 'paused' : r.contactStatus.toLowerCase()}</span></td>
                      <td className="py-3 px-4 text-right">
                        {r.paused
                          ? (() => { const s = sup.data?.items.find((x) => x.value === r.email.toLowerCase() || x.value === r.domain || x.value === r.email.split('@')[1]?.toLowerCase()); return s ? <button className="text-[12px] text-brand underline" onClick={() => resumeM.mutate(s.id)}>Resume</button> : <span className="text-[11.5px] text-ink-soft">via brand status</span> })()
                          : <button className="text-[12px] text-brand underline" disabled={pauseM.isPending} onClick={() => pauseM.mutate({ target: r.email, note: 'Replied' })}>Mark replied</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        {total > 0 && <Pagination page={page} pageSize={25} total={total} onPage={setPage} />}
      </Card>
    </>
  )
}
