import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Search, Send } from 'lucide-react'
import { NICHES, NICHE_LABEL, outreachApi } from '../api/outreach'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, EmptyState, ErrorState, Pagination, TableSkeleton } from '../components/ui/primitives'
import { relTime } from '../lib/time'
import { cn } from '../lib/cn'

const STATUS_STYLE: Record<string, string> = {
  SENT: 'bg-brand-tint text-brand',
  DELIVERED: 'bg-emerald-50 text-emerald-700',
  OPENED: 'bg-sky-50 text-sky-700',
  CLICKED: 'bg-indigo-50 text-indigo-700',
  REPLIED: 'bg-emerald-100 text-emerald-800',
  BOUNCED: 'bg-amber-50 text-amber-700',
  FAILED: 'bg-red-50 text-red-700',
}

const STATUSES = ['SENT', 'DELIVERED', 'OPENED', 'CLICKED', 'REPLIED', 'BOUNCED', 'FAILED']

export function SentEmailsPage() {
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [niche, setNiche] = useState('')
  const [status, setStatus] = useState('')

  const list = useQuery({
    queryKey: ['sent-emails', page, q, niche, status],
    queryFn: () => outreachApi.sentEmails({ page, pageSize: 25, q: q || undefined, niche: niche || undefined, status: status || undefined }),
  })

  const items = list.data?.items ?? []
  const total = list.data?.total ?? 0

  return (
    <>
      <PageHeader
        title="Sent Emails"
        subtitle="Complete log of all outreach emails sent to brands and contacts."
      />

      <Card className="overflow-hidden">
        <div className="px-4 pt-4 pb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-[260px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" />
              <input
                className="input h-9 pl-9"
                placeholder="Brand, domain, or email…"
                value={q}
                onChange={(e) => { setQ(e.target.value); setPage(1) }}
              />
            </div>
            <select
              className="input h-9 w-40"
              value={niche}
              onChange={(e) => { setNiche(e.target.value); setPage(1) }}
              aria-label="Filter by niche"
            >
              <option value="">All niches</option>
              {NICHES.map((n) => <option key={n} value={n}>{NICHE_LABEL[n]}</option>)}
            </select>
            <select
              className="input h-9 w-40"
              value={status}
              onChange={(e) => { setStatus(e.target.value); setPage(1) }}
              aria-label="Filter by status"
            >
              <option value="">All statuses</option>
              {STATUSES.map((s) => <option key={s} value={s}>{s.toLowerCase()}</option>)}
            </select>
          </div>
          <div className="text-[12.5px] text-ink-soft tabular-nums">
            {total.toLocaleString('en-IN')} email{total === 1 ? '' : 's'}
          </div>
        </div>

        {list.isLoading ? (
          <TableSkeleton rows={8} cols={6} />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => list.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Send}
            title="No sent emails yet"
            body={q || niche || status ? 'Try clearing your search or filters.' : 'Emails sent via bulk send or auto-send will appear here.'}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-t border-b border-line text-[11.5px] font-medium text-ink-soft bg-zinc-50/60">
                  <th className="py-2.5 px-4">Brand</th>
                  <th className="py-2.5 px-4">Recipient</th>
                  <th className="py-2.5 px-4">Role</th>
                  <th className="py-2.5 px-4">Step</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Sent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-[13px]">
                {items.map((e) => (
                  <tr key={e.id} className="hover:bg-zinc-50/50 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-medium text-ink">{e.brandName}</div>
                      <div className="text-[11.5px] text-ink-soft">
                        {e.domain} · {NICHE_LABEL[e.niche] ?? e.niche}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-ink">{e.email}</div>
                      {e.contactName && <div className="text-[11.5px] text-ink-soft">{e.contactName}</div>}
                    </td>
                    <td className="py-3 px-4 text-[12px] text-ink-soft">{e.role}</td>
                    <td className="py-3 px-4 text-[12px] tabular-nums">Step {e.step}</td>
                    <td className="py-3 px-4">
                      <span
                        title={e.error ?? undefined}
                        className={cn('chip', STATUS_STYLE[e.status] ?? 'bg-zinc-100 text-ink-soft')}
                      >
                        {e.status.toLowerCase()}
                      </span>
                      {e.error && (
                        <div className="text-[11px] text-red-600 mt-0.5 max-w-[200px] truncate" title={e.error}>
                          {e.error}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right text-[12px] text-ink-soft whitespace-nowrap" title={new Date(e.sentAt).toLocaleString()}>
                      {relTime(e.sentAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {total > 0 && (
          <Pagination page={page} pageSize={25} total={total} onPage={setPage} />
        )}
      </Card>
    </>
  )
}
