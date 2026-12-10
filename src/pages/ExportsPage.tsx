import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { FileDown, Search } from 'lucide-react'
import { exportsApi } from '../api/endpoints'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, EmptyState, ErrorState, Pagination, TableSkeleton } from '../components/ui/primitives'
import { fmtDateTime, relTime } from '../lib/time'

export function ExportsPage() {
  const q = useQuery({ queryKey: ['exports'], queryFn: () => exportsApi.list() })
  const [s, setS] = useState('')
  const [page, setPage] = useState(1)
  const all = (q.data?.items ?? []).filter((e) => !s || [e.batchId, e.createdBy, e.scope].some((v) => v.toLowerCase().includes(s.toLowerCase())))
  const items = all.slice((page - 1) * 25, page * 25)
  return (
    <>
      <PageHeader title="Exports" subtitle="Every CSV generated for TRACES bulk PAN verification." />
      <Card className="overflow-hidden">
        <div className="px-4 pt-4 pb-3">
          <div className="relative w-[280px]"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" />
            <input className="input h-9 pl-9" placeholder="Batch, user, scope…" value={s} onChange={(e) => { setS(e.target.value); setPage(1) }} aria-label="Search exports" /></div>
        </div>
        <div className="mx-4 mb-4 rounded-xl border border-line overflow-hidden">
          {q.isLoading ? <TableSkeleton rows={8} cols={5} /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !items.length ? (
            <EmptyState icon={FileDown} title="No exports yet" body="Export a batch from the Batches page to generate a TRACES CSV." />
          ) : (
            <>
              <table className="w-full">
                <thead><tr><th className="th">Batch</th><th className="th">Scope</th><th className="th text-right">Rows</th><th className="th">Created by</th><th className="th">When</th></tr></thead>
                <tbody>
                  {items.map((e) => (
                    <tr key={e.id} className="hover:bg-zinc-50/70">
                      <td className="td"><Link className="font-mono text-[12.5px] hover:text-brand" to={`/batches/${encodeURIComponent(e.batchId)}`}>{e.batchId}</Link></td>
                      <td className="td"><span className="chip bg-zinc-100 text-ink-soft capitalize">{e.scope}</span></td>
                      <td className="td text-right tabular-nums">{e.rowCount}</td>
                      <td className="td text-ink-soft">{e.createdBy}</td>
                      <td className="td text-ink-soft" title={fmtDateTime(e.createdAt)}>{fmtDateTime(e.createdAt)} <span className="text-ink-muted">· {relTime(e.createdAt)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pagination page={page} pageSize={25} total={all.length} onPage={setPage} />
            </>
          )}
        </div>
      </Card>
    </>
  )
}
