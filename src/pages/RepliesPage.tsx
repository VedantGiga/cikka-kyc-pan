import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MailCheck } from 'lucide-react'
import { outreachApi } from '../api/outreach'
import { errMsg } from '../api/errors'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, EmptyState, ErrorState, TableSkeleton } from '../components/ui/primitives'
import { useToast } from '../components/ui/Toast'
import { relTime } from '../lib/time'
import { cn } from '../lib/cn'

export function RepliesPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [target, setTarget] = useState('')

  const list = useQuery({ queryKey: ['replies'], queryFn: outreachApi.replies, refetchInterval: 60_000 })
  const refresh = () => qc.invalidateQueries({ queryKey: ['replies'] })

  const pauseM = useMutation({
    mutationFn: (t: string) => outreachApi.pause(t, 'Marked manually'),
    onSuccess: (r) => { toast.success(`Paused ${r.value} (${r.contactsPaused} contact${r.contactsPaused === 1 ? '' : 's'} stopped)`); setTarget(''); refresh() },
    onError: (e) => toast.error(errMsg(e)),
  })
  const resumeM = useMutation({
    mutationFn: (id: string) => outreachApi.resume(id),
    onSuccess: (r) => { toast.success(`Resumed ${r.resumed} contact${r.resumed === 1 ? '' : 's'}`); refresh() },
    onError: (e) => toast.error(errMsg(e)),
  })
  const checkM = useMutation({
    mutationFn: outreachApi.checkReplies,
    onSuccess: (r) => { toast.success(r.skipped ? r.skipped : `Scanned ${r.scanned ?? 0} new mail(s), ${r.paused?.length ?? 0} new repl${r.paused?.length === 1 ? 'y' : 'ies'}`); refresh() },
    onError: (e) => toast.error(errMsg(e)),
  })

  const items = list.data?.items ?? []

  return (
    <>
      <PageHeader
        title="Replies"
        subtitle="Brands that replied to an outreach mail (step 1, 2 or 3). Their follow-ups are paused automatically."
        right={<button className="btn h-9" disabled={checkM.isPending} onClick={() => checkM.mutate()}>{checkM.isPending ? 'Checking…' : 'Check mailbox now'}</button>}
      />

      <Card className="overflow-hidden">
        <div className="px-4 pt-4 pb-3 flex flex-wrap items-center justify-between gap-2">
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (target.trim()) pauseM.mutate(target) }}>
            <input className="input h-9 w-[300px]" placeholder="Replied outside the mailbox? email or domain" value={target} onChange={(e) => setTarget(e.target.value)} />
            <button className="btn h-9" disabled={pauseM.isPending || !target.trim()}>Mark replied</button>
          </form>
          <div className="text-[12.5px] text-ink-soft tabular-nums">{items.length} repl{items.length === 1 ? 'y' : 'ies'}</div>
        </div>

        {list.isLoading ? <TableSkeleton rows={5} cols={6} />
          : list.isError ? <ErrorState error={list.error} onRetry={() => list.refetch()} />
          : items.length === 0 ? <EmptyState icon={MailCheck} title="No replies yet" body="When a brand replies to business@cikka.club, it shows up here and its follow-ups stop." />
          : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-t border-b border-line text-[11.5px] font-medium text-ink-soft bg-zinc-50/60">
                    <th className="py-2.5 px-4">Brand</th><th className="py-2.5 px-4">Contact</th><th className="py-2.5 px-4">Replied to</th>
                    <th className="py-2.5 px-4">Subject</th><th className="py-2.5 px-4">Replied</th><th className="py-2.5 px-4 text-right">Follow-ups</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-[13px]">
                  {items.map((r) => (
                    <tr key={r.id} className="hover:bg-zinc-50/50">
                      <td className="py-3 px-4"><div className="font-medium text-ink">{r.brandName}</div><div className="text-[11.5px] text-ink-soft">{r.domain}</div></td>
                      <td className="py-3 px-4">
                        <div>{r.email}</div>
                        {r.fromEmail && r.fromEmail !== r.email && <div className="text-[11.5px] text-ink-soft">reply from {r.fromEmail}</div>}
                      </td>
                      <td className="py-3 px-4"><span className="chip bg-brand-tint text-brand">{r.step ? `Step ${r.step}` : 'Manual'}</span></td>
                      <td className="py-3 px-4 text-[12px] text-ink-soft max-w-[260px] truncate" title={r.subject ?? undefined}>{r.subject ?? (r.source === 'manual' ? 'Marked manually' : '—')}</td>
                      <td className="py-3 px-4 text-[12px] text-ink-soft whitespace-nowrap" title={new Date(r.createdAt).toLocaleString()}>{relTime(r.createdAt)}</td>
                      <td className="py-3 px-4 text-right">
                        <span className={cn('chip bg-emerald-100 text-emerald-800')}>paused</span>
                        {r.suppressionId && <button className="ml-2 text-[12px] text-brand underline" disabled={resumeM.isPending} onClick={() => resumeM.mutate(r.suppressionId!)}>Resume</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Card>
    </>
  )
}
