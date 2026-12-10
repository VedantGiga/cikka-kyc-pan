import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PageHeader } from '../components/layout/PageHeader'
import { Card } from '../components/ui/primitives'
import { SubmissionsTable } from '../components/SubmissionsTable'
import { statsApi } from '../api/endpoints'
import { cn } from '../lib/cn'

export function ActionRequiredPage() {
  const [tab, setTab] = useState<'ACTION_REQUIRED' | 'REJECTED'>('ACTION_REQUIRED')
  const { data } = useQuery({ queryKey: ['stats', 30], queryFn: () => statsApi.get(30) })
  const tabs = [
    { k: 'ACTION_REQUIRED' as const, label: 'Action required', n: data?.totals.actionRequired },
    { k: 'REJECTED' as const, label: 'Rejected', n: data?.totals.rejected },
  ]
  return (
    <>
      <PageHeader title="Action Required" subtitle="Submissions that failed TRACES checks or were rejected — users must correct and resubmit." />
      <div className="inline-flex p-1 rounded-xl bg-zinc-100 mb-4" role="tablist">
        {tabs.map((t) => (
          <button key={t.k} role="tab" aria-selected={tab === t.k} onClick={() => setTab(t.k)}
            className={cn('h-8 px-3.5 rounded-lg text-[13px] transition-all duration-150 flex items-center gap-2', tab === t.k ? 'bg-white shadow-card font-medium' : 'text-ink-soft hover:text-ink')}>
            {t.label}{t.n !== undefined && <span className="chip bg-zinc-200/70 text-ink-soft tabular-nums">{t.n}</span>}
          </button>
        ))}
      </div>
      <Card><SubmissionsTable key={tab} fixed={{ status: tab }} showReason emptyText="Nothing needs attention right now. Nice." /></Card>
    </>
  )
}
