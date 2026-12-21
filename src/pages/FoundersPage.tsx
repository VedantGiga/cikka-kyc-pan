import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ExternalLink, Linkedin, Loader2, Search, UserSearch, X } from 'lucide-react'
import { NICHES, NICHE_LABEL, outreachApi, type Contact, type Founder } from '../api/outreach'
import { errMsg } from '../api/errors'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, EmptyState, ErrorState, TableSkeleton } from '../components/ui/primitives'
import { useToast } from '../components/ui/Toast'
import { useSendNow } from '../hooks/useSendNow'
import { cn } from '../lib/cn'

const TITLE: Record<string, string> = { FOUNDER: 'Founder', COFOUNDER: 'Co-founder', CEO: 'CEO' }
const KIND_STYLE: Record<string, string> = {
  PUBLISHED: 'bg-emerald-50 text-emerald-700',
}
const KIND_HINT: Record<string, string> = {
  PUBLISHED: 'Found on the brand’s own website',
}

export function FoundersPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [niche, setNiche] = useState('')
  const [kind, setKind] = useState('')
  const [q, setQ] = useState('')
  const [withEmail, setWithEmail] = useState(false)
  const key = ['founders', niche, kind, q, withEmail]
  const list = useQuery({ queryKey: key, queryFn: () => outreachApi.founders({ niche: niche || undefined, kind: kind || undefined, q: q || undefined, withEmail }) })
  const ov = useQuery({ queryKey: ['overview'], queryFn: outreachApi.overview })
  const refresh = () => qc.invalidateQueries()

  const { sel, toggle, bar } = useSendNow()

  const researchM = useMutation({
    mutationFn: () => outreachApi.research(12),
    onSuccess: (r) => {
      const f = r.results.reduce((a, x) => a + x.founders.length, 0)
      toast.success(`Researched ${r.results.length} brands, found ${f} founders`)
      refresh()
    },
    onError: (e) => toast.error(errMsg(e)),
  })
  const contactM = useMutation({ mutationFn: (v: { id: string; status: string }) => outreachApi.setContact(v.id, v.status), onSuccess: refresh, onError: (e) => toast.error(errMsg(e)) })

  const items = list.data?.items ?? []
  const pending = ov.data?.founders.pendingResearch ?? 0
  const total = ov.data?.founders.total ?? 0
  const linkedin = (f: Founder) => `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${f.name} ${f.brand.name}`)}`

  const ContactLine = (c: Contact) => (
    <div key={c.id} className="flex items-center gap-2 text-[12px]">
      <input type="checkbox" className="h-3.5 w-3.5 accent-[#7c3aed]" disabled={['BOUNCED', 'COMPLAINED', 'UNSUBSCRIBED'].includes(c.status)} checked={sel.has(c.id)} onChange={() => toggle(c.id)} aria-label={`Select ${c.email}`} />
      <span className="truncate max-w-[230px]">{c.email}</span>
      <span title={KIND_HINT[c.kind]} className={cn('chip', KIND_STYLE[c.kind])}>{c.kind.toLowerCase()}</span>
      {c.status === 'NEW' || c.status === 'REJECTED' ? (<>
        <button title="Approve for auto-send" onClick={() => contactM.mutate({ id: c.id, status: 'APPROVED' })}><Check className="h-4 w-4 text-emerald-600" /></button>
        <button title="Reject" onClick={() => contactM.mutate({ id: c.id, status: 'REJECTED' })}><X className="h-4 w-4 text-red-500" /></button></>) : <span className="text-ink-soft">{c.status.toLowerCase()}</span>}
    </div>
  )

  return (
    <>
      <PageHeader title="Founders" subtitle="Founders and co-founders we found for each brand, with their email addresses and where we found them."
        right={<button className="btn-primary" onClick={() => researchM.mutate()} disabled={researchM.isPending}>
          {researchM.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserSearch className="h-4 w-4" />} Research founders{pending ? ` (${pending} waiting)` : ''}
        </button>} />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
        <Card className="p-3"><div className="text-[12px] text-ink-soft">Founders found</div><div className="text-[22px] font-semibold tabular-nums">{total}</div></Card>
        <Card className="p-3"><div className="text-[12px] text-ink-soft">With an email</div><div className="text-[22px] font-semibold tabular-nums">{ov.data?.founders.withEmail ?? 0}</div></Card>
        <Card className="p-3"><div className="text-[12px] text-ink-soft">Without an email</div><div className="text-[22px] font-semibold tabular-nums">{Math.max(0, total - (ov.data?.founders.withEmail ?? 0))}</div></Card>
        <Card className="p-3"><div className="text-[12px] text-ink-soft">Brands waiting for research</div><div className="text-[22px] font-semibold tabular-nums">{pending}</div></Card>
      </div>

      <Card className="overflow-hidden">
        <div className="px-4 pt-4 pb-3 flex flex-wrap items-center gap-2">
          <div className="relative w-[240px]"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" /><input className="input h-9 pl-9" placeholder="Founder or brand…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select className="input h-9 w-40" value={niche} onChange={(e) => setNiche(e.target.value)}><option value="">All niches</option>{NICHES.map((n) => <option key={n} value={n}>{NICHE_LABEL[n]}</option>)}</select>
          <select className="input h-9 w-48" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">All email types</option><option value="PUBLISHED">Published</option>
          </select>
          <label className="flex items-center gap-2 text-[13px] text-ink-soft"><input type="checkbox" className="accent-[#7c3aed]" checked={withEmail} onChange={(e) => setWithEmail(e.target.checked)} /> Only with a published email</label>
        </div>
        <div className="mx-4 mb-4 rounded-xl border border-line overflow-hidden">
          {list.isLoading ? <TableSkeleton rows={6} cols={5} /> : list.isError ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : !items.length ? (
            <EmptyState icon={UserSearch} title="No founders yet" body={pending ? `Click “Research founders” to look up ${pending} brands.` : 'Run a scrape first, then research founders.'} />
          ) : (
            <table className="w-full">
              <thead><tr><th className="th">Founder</th><th className="th">Brand</th><th className="th">Emails</th><th className="th">Found via</th><th className="th">Confidence</th></tr></thead>
              <tbody>{items.map((f) => (
                <tr key={f.id} className="border-t border-line align-top">
                  <td className="td"><div className="font-medium">{f.name}</div><div className="text-[12px] text-ink-soft">{TITLE[f.title] || f.title}</div>
                    <a className="inline-flex items-center gap-1 text-[12px] text-brand mt-1" href={linkedin(f)} target="_blank" rel="noreferrer"><Linkedin className="h-3 w-3" /> Find on LinkedIn</a></td>
                  <td className="td"><div className="font-medium">{f.brand.name}</div>
                    <a className="inline-flex items-center gap-1 text-[12px] text-ink-soft" href={f.brand.website} target="_blank" rel="noreferrer">{f.brand.domain}<ExternalLink className="h-3 w-3" /></a>
                    <div className="text-[12px] text-ink-soft">{NICHE_LABEL[f.brand.niche]}{f.brand.phone ? ` · ${f.brand.phone}` : ''}{f.brand.instagram ? ` · @${f.brand.instagram}` : ''}</div></td>
                  <td className="td space-y-1">{f.contacts.length ? f.contacts.map(ContactLine) : <span className="text-[12px] text-ink-soft">no email found</span>}</td>
                  <td className="td text-[12px]">{f.sources.split(',').filter(Boolean).join(', ')}{f.sourceUrl && <a className="block text-brand truncate max-w-[160px]" href={f.sourceUrl} target="_blank" rel="noreferrer">source</a>}</td>
                  <td className="td tabular-nums">{f.confidence}%</td>
                </tr>))}</tbody>
            </table>
          )}
        </div>
      </Card>
      {bar}
    </>
  )
}
