import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { NICHE_LABEL, outreachApi } from '../api/outreach'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, ErrorState, Skeleton } from '../components/ui/primitives'
import { cn } from '../lib/cn'

export function TemplatesPage() {
  const q = useQuery({ queryKey: ['templates'], queryFn: outreachApi.templates })
  const [niche, setNiche] = useState('COSMETICS')
  const tpl = q.data?.items.find((t) => t.niche === niche)
  return (
    <>
      <PageHeader title="Email Templates" subtitle="What each category receives. {{brand}} and {{name}} are filled in per contact. A follow-up goes out only if there's no reply." />
      <div className="flex gap-2 mb-4">
        {Object.entries(NICHE_LABEL).map(([k, v]) => (
          <button key={k} onClick={() => setNiche(k)} className={cn('h-9 px-4 rounded-[10px] text-[13px] border transition-colors', niche === k ? 'bg-white border-line shadow-card font-medium text-brand' : 'border-transparent text-ink-soft hover:bg-white/70')}>{v}</button>
        ))}
      </div>
      {q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : q.isLoading ? <Skeleton className="h-64" /> : (
        <div className="grid lg:grid-cols-3 gap-4">
          {tpl?.steps.map((s) => (
            <Card key={s.step} className="p-4">
              <div className="chip bg-brand-tint text-brand-700 mb-2">Step {s.step} · {s.when}</div>
              <div className="text-[13px] font-semibold mb-2">{s.subject}</div>
              <pre className="whitespace-pre-wrap font-sans text-[12.5px] text-ink-soft leading-relaxed">{s.body}</pre>
              <div className="mt-3 pt-3 border-t border-line text-[11px] text-ink-muted">Footer with Cikka's phone number and business contact details is added automatically.</div>
            </Card>
          ))}
        </div>
      )}
    </>
  )
}
