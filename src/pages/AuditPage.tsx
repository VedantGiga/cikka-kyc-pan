import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Activity, Search } from 'lucide-react'
import { auditApi } from '../api/endpoints'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, EmptyState, ErrorState, Pagination, TableSkeleton } from '../components/ui/primitives'
import { fmtDateTime } from '../lib/time'
import { cn } from '../lib/cn'

const ACTIONS = ['', 'LOGIN_SUCCESS', 'LOGIN_FAILED', 'LOGOUT', 'PAN_REVEALED', 'SUBMISSION_VIEWED', 'SUBMISSION_REVIEWED', 'SUBMISSION_REJECT', 'SUBMISSION_NOTE', 'SUBMISSIONS_BULK_REVIEWED', 'SUBMISSION_OVERRIDDEN', 'BATCH_EXPORTED', 'TRACES_UPLOADED', 'TEAM_USER_CREATED', 'TEAM_USER_UPDATED']
const tone = (a: string) => a.includes('REVEAL') || a.includes('OVERRID') ? 'bg-orange-50 text-orange-700' : a.includes('FAIL') || a.includes('REJECT') ? 'bg-red-50 text-red-700' : a.includes('LOGIN') || a.includes('LOGOUT') ? 'bg-sky-50 text-sky-700' : 'bg-brand-tint text-brand-700'

export function AuditPage() {
  const [q, setQ] = useState('')
  const [dq, setDq] = useState('')
  const [action, setAction] = useState('')
  const [page, setPage] = useState(1)
  useEffect(() => { const t = setTimeout(() => { setDq(q); setPage(1) }, 300); return () => clearTimeout(t) }, [q])
  const r = useQuery({ queryKey: ['audit', dq, action, page], queryFn: () => auditApi.list({ page, pageSize: 25, q: dq || undefined, action: action || undefined }), placeholderData: keepPreviousData })
  return (
    <>
      <PageHeader title="Audit Log" subtitle="Immutable record of every sensitive action in this portal." />
      <Card className="overflow-hidden">
        <div className="flex gap-2 px-4 pt-4 pb-3">
          <div className="relative w-[300px]"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" />
            <input className="input h-9 pl-9" placeholder="Actor, target, IP, detail…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search audit log" /></div>
          <select className="input h-9 w-auto" value={action} onChange={(e) => { setAction(e.target.value); setPage(1) }} aria-label="Action filter">
            {ACTIONS.map((a) => <option key={a} value={a}>{a ? a.replace(/_/g, ' ').toLowerCase() : 'All actions'}</option>)}
          </select>
        </div>
        <div className="mx-4 mb-4 rounded-xl border border-line overflow-hidden">
          {r.isLoading ? <TableSkeleton rows={10} cols={6} /> : r.isError ? <ErrorState error={r.error} onRetry={() => r.refetch()} /> : !r.data?.items.length ? (
            <EmptyState icon={Activity} title="No audit events match" body="Try a different search or action filter." />
          ) : (
            <div className={cn('transition-opacity', r.isPlaceholderData && 'opacity-60')}>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead><tr><th className="th">When</th><th className="th">Actor</th><th className="th">Action</th><th className="th">Target</th><th className="th">IP</th><th className="th">Detail</th></tr></thead>
                  <tbody>
                    {r.data.items.map((a) => (
                      <tr key={a.id} className="hover:bg-zinc-50/70">
                        <td className="td text-ink-soft tabular-nums">{fmtDateTime(a.at)}</td>
                        <td className="td">{a.actorEmail ?? <span className="text-ink-muted">system</span>}</td>
                        <td className="td"><span className={cn('chip font-mono !text-[10.5px]', tone(a.action))}>{a.action}</span></td>
                        <td className="td text-ink-soft">{a.targetType ? <>{a.targetType} <span className="font-mono text-[12px]">{a.targetId ?? ''}</span></> : '—'}</td>
                        <td className="td font-mono text-[12px] text-ink-soft">{a.ip ?? '—'}</td>
                        <td className="td text-ink-soft max-w-[320px] truncate" title={a.detail ?? ''}>{a.detail ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={page} pageSize={25} total={r.data.total} onPage={setPage} />
            </div>
          )}
        </div>
      </Card>
    </>
  )
}
