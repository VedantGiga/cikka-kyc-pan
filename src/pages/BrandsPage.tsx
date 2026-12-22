import { useEffect, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Loader2, Mail, Radar, Search, Send, Sparkles, Upload, UserSearch, X } from 'lucide-react'
import { NICHES, NICHE_LABEL, outreachApi, type BrandQuery } from '../api/outreach'
import { errMsg } from '../api/errors'
import { useSendNow } from '../hooks/useSendNow'
import { useOutreachActions } from '../hooks/useOutreachActions'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, EmptyState, ErrorState, Pagination, TableSkeleton } from '../components/ui/primitives'
import { BulkSend } from '../components/BulkSend'
import { useToast } from '../components/ui/Toast'

const TABS: { key: string; label: string }[] = [
  { key: '', label: 'All' }, { key: 'NEW', label: 'Not searched yet' }, { key: 'ENRICHED', label: 'Contacts found' },
  { key: 'NO_CONTACT', label: 'No contact found' }, { key: 'APPROVED', label: 'Approved' }, { key: 'EMAILED', label: 'Emailed' },
  { key: 'REPLIED', label: 'Replied' }, { key: 'ONBOARDED', label: 'Onboarded' }, { key: 'REJECTED', label: 'Rejected' },
]
const PAGE_SIZE = 25

export function BrandsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const { scrape, enrich, research, progress } = useOutreachActions()
  const [f, setF] = useState<BrandQuery>({ sort: 'newest' })
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [paste, setPaste] = useState('')
  const [showImport, setShowImport] = useState(false)
  const [pasteNiche, setPasteNiche] = useState('COSMETICS')
  const set = (patch: BrandQuery) => { setF((p) => ({ ...p, ...patch })); setPage(1) }
  useEffect(() => { const t = setTimeout(() => set({ q: search }), 300); return () => clearTimeout(t) }, [search])

  const query = { ...f, page, pageSize: PAGE_SIZE }
  const brands = useQuery({
    queryKey: ['brands', query], queryFn: () => outreachApi.brands(query), placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.items.some((b) => b.status === 'NEW') ? 8000 : false),
  })
  const refresh = () => qc.invalidateQueries()
  const { sel, toggle, bar } = useSendNow()
  const blocked = (st: string) => ['BOUNCED', 'COMPLAINED', 'UNSUBSCRIBED'].includes(st)
  const facets = brands.data?.facets ?? {}
  const allCount = Object.values(facets).reduce((a, b) => a + b, 0)
  const filtered = !!(f.q || f.niche || f.status || f.contact || f.founder || f.quality)
  const clear = () => { setSearch(''); setF({ sort: f.sort }); setPage(1) }
  const rowBusy = (id: string) => (enrich.isPending && enrich.variables === id) || (research.isPending && research.variables === id)

  const importM = useMutation({
    mutationFn: () => outreachApi.import(paste.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const [a, b] = l.split(/[,\t]/).map((x) => x.trim())
      return b ? { name: a, website: b, niche: pasteNiche } : { website: a, niche: pasteNiche }
    })),
    onSuccess: (r) => { toast.success(`Added ${r.added}, skipped ${r.skipped}`); setPaste(''); refresh() },
    onError: (e) => toast.error(errMsg(e)),
  })
  const contactM = useMutation({ mutationFn: (v: { id: string; status: string }) => outreachApi.setContact(v.id, v.status), onSuccess: refresh, onError: (e) => toast.error(errMsg(e)) })
  const brandM = useMutation({ mutationFn: (v: { id: string; status: string }) => outreachApi.setBrand(v.id, v.status), onSuccess: refresh, onError: (e) => toast.error(errMsg(e)) })
  const sendOne = useMutation({
    mutationFn: (id: string) => outreachApi.sendNow([id]),
    onSuccess: (r) => { const x = r.results[0]; if (r.reason) toast.error(r.reason); else if (x?.ok) toast.success(`Sent to ${x.email}`); else toast.error(x?.error ?? 'Not sent'); refresh() },
    onError: (e) => toast.error(errMsg(e)),
  })
  const spin = (on: boolean, Icon: typeof Radar) => (on ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon className="h-4 w-4" />)

  const items = brands.data?.items ?? []
  return (
    <>
      <PageHeader title="Brands & Contacts" subtitle="Find brands, find their contacts, and approve the founder / partnership emails you want us to contact."
        right={<>
          <button className="btn-ghost" onClick={() => setShowImport((v) => !v)}><Upload className="h-4 w-4" /> Add brands</button>
          <button className="btn-ghost" onClick={() => research.mutate(undefined)} disabled={research.isPending}>{spin(research.isPending && !research.variables, UserSearch)} Research founders</button>
          <button className="btn-ghost" onClick={() => enrich.mutate(undefined)} disabled={enrich.isPending}>{spin(enrich.isPending && !enrich.variables, Sparkles)} Find contacts</button>
          <button className="btn-primary" onClick={() => scrape.mutate(f.niche || undefined)} disabled={scrape.isPending}>{spin(scrape.isPending, Radar)} {f.niche ? `Scrape ${NICHE_LABEL[f.niche]}` : 'Scrape new brands'}</button>
        </>} />
      {scrape.isPending && <p className="mb-3 text-[12.5px] text-ink-soft">{progress || 'Scraping…'} This takes a minute or two per niche; keep this page open.</p>}

      <BulkSend />

      {showImport && (
        <Card className="p-4 mb-4">
          <div className="text-[13px] font-medium mb-2">Add brands manually <span className="text-ink-soft font-normal">(one per line: “Brand name, website” or just the website)</span></div>
          <div className="flex gap-2 mb-2">
            <select className="input h-9 w-40" value={pasteNiche} onChange={(e) => setPasteNiche(e.target.value)}>{NICHES.map((n) => <option key={n} value={n}>{NICHE_LABEL[n]}</option>)}</select>
            <button className="btn-ghost" onClick={() => importM.mutate()} disabled={!paste.trim() || importM.isPending}><Upload className="h-4 w-4" /> Import</button>
          </div>
          <textarea className="input min-h-[70px]" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Mamaearth, mamaearth.in\nsugarcosmetics.com'} />
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="px-4 pt-3 flex flex-wrap gap-1.5">
          {TABS.map((t) => {
            const n = t.key ? facets[t.key] ?? 0 : allCount
            const on = (f.status ?? '') === t.key
            return <button key={t.key} onClick={() => set({ status: t.key })} className={`rounded-full px-3 h-8 text-[12.5px] border transition-colors ${on ? 'bg-brand text-white border-brand' : 'border-line text-ink-soft hover:bg-zinc-50'}`}>{t.label} <span className={`tabular-nums ${on ? 'opacity-90' : 'opacity-70'}`}>{n}</span></button>
          })}
        </div>
        <div className="px-4 py-3 flex flex-wrap gap-2 items-center">
          <div className="relative w-[280px]"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" /><input className="input h-9 pl-9" placeholder="Search brand, website, email or founder…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <select className="input h-9 w-36" value={f.niche ?? ''} onChange={(e) => set({ niche: e.target.value })} aria-label="Niche"><option value="">All niches</option>{NICHES.map((n) => <option key={n} value={n}>{NICHE_LABEL[n]}</option>)}</select>
          <select className="input h-9 w-40" value={f.contact ?? ''} onChange={(e) => set({ contact: e.target.value })} aria-label="Contacts"><option value="">Any contacts</option><option value="yes">Has contacts</option><option value="no">No contacts</option></select>
          <select className="input h-9 w-44" value={f.quality ?? ''} onChange={(e) => set({ quality: e.target.value })} aria-label="Email type"><option value="">Any email type</option><option value="founder">Founder / CEO email</option><option value="partnerships">Partnerships email</option><option value="marketing">Marketing email</option><option value="decision">Decision makers (best)</option></select>
          <select className="input h-9 w-40" value={f.founder ?? ''} onChange={(e) => set({ founder: e.target.value })} aria-label="Founder"><option value="">Any founder info</option><option value="yes">Founder found</option><option value="no">No founder yet</option></select>
          <select className="input h-9 w-40" value={f.sort ?? 'newest'} onChange={(e) => set({ sort: e.target.value })} aria-label="Sort"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name A–Z</option><option value="best">Best contact first</option></select>
          {filtered && <button className="btn-ghost h-9 text-[12.5px]" onClick={clear}><X className="h-3.5 w-3.5" /> Clear filters</button>}
        </div>
        <div className="mx-4 mb-4 rounded-xl border border-line overflow-hidden">
          {brands.isLoading ? <TableSkeleton rows={6} cols={5} /> : brands.isError ? <ErrorState error={brands.error} onRetry={() => brands.refetch()} /> : !items.length ? (
            filtered
              ? <EmptyState icon={Search} title="No brands match these filters" body="Try a different search or clear the filters." action={<button className="btn-ghost" onClick={clear}>Clear filters</button>} />
              : <EmptyState icon={Mail} title="No brands yet" body="Click “Scrape new brands” above or add brands manually." />
          ) : (
            <div className={brands.isPlaceholderData ? 'opacity-60 transition-opacity' : ''}>
              <table className="w-full">
                <thead><tr><th className="th">Brand</th><th className="th">Niche</th><th className="th">Contacts</th><th className="th">Status</th><th className="th">Actions</th></tr></thead>
                <tbody>{items.map((b) => (
                  <tr key={b.id} className="border-t border-line align-top">
                    <td className="td"><a className="font-medium hover:underline" href={b.website} target="_blank" rel="noreferrer">{b.name}</a>
                      {b.founders?.length ? <div className="text-[12px] text-brand">{b.founders.slice(0, 2).map((x) => x.name).join(', ')}</div> : null}<div className="text-[12px] text-ink-soft">{b.domain}{b.phone ? ` · ${b.phone}` : ''}{b.instagram ? ` · @${b.instagram}` : ''}</div></td>
                    <td className="td">{NICHE_LABEL[b.niche]}</td>
                    <td className="td space-y-1">{b.contacts.length ? b.contacts.map((c) => (
                      <div key={c.id} className="flex items-center gap-2 text-[12px]">
                        <input type="checkbox" className="h-3.5 w-3.5 accent-[#7c3aed]" disabled={blocked(c.status)} checked={sel.has(c.id)} onChange={() => toggle(c.id)} aria-label={`Select ${c.email}`} />
                        <span className="truncate max-w-[220px]">{c.email}</span><span className="text-ink-soft">{c.name ? `${c.name} · ` : ''}{c.role.toLowerCase()}</span>{c.sourceUrl ? <a href={c.sourceUrl} target="_blank" rel="noreferrer" title={`Found on ${c.sourceUrl}`} className="chip bg-emerald-50 text-emerald-700">source</a> : null}
                        {c.status === 'NEW' || c.status === 'REJECTED' ? (<>
                          <button title="Send email now" disabled={sendOne.isPending} onClick={() => window.confirm(`Send an email to ${c.email} now?`) && sendOne.mutate(c.id)}><Send className="h-3.5 w-3.5 text-brand" /></button>
                          <button title="Approve" onClick={() => contactM.mutate({ id: c.id, status: 'APPROVED' })}><Check className="h-4 w-4 text-emerald-600" /></button>
                          <button title="Reject" onClick={() => contactM.mutate({ id: c.id, status: 'REJECTED' })}><X className="h-4 w-4 text-red-500" /></button></>) : <span className="text-ink-soft">{c.status.toLowerCase()}</span>}
                      </div>)) : <span className="text-[12px] text-ink-soft">{b.status === 'NEW' ? 'not searched yet' : 'none found'}</span>}</td>
                    <td className="td">{b.status.toLowerCase().replace('_', ' ')}</td>
                    <td className="td">
                      <div className="flex flex-col gap-1.5 items-start">
                        <div className="flex gap-1.5">
                          <button className="btn-ghost h-8 text-[12px]" disabled={rowBusy(b.id)} onClick={() => enrich.mutate(b.id)} title="Find emails for this brand">{spin(enrich.isPending && enrich.variables === b.id, Sparkles)} Contacts</button>
                          <button className="btn-ghost h-8 text-[12px]" disabled={rowBusy(b.id)} onClick={() => research.mutate(b.id)} title="Research the founder of this brand">{spin(research.isPending && research.variables === b.id, UserSearch)} Founder</button>
                        </div>
                        <select className="input h-8 text-[12px]" value="" onChange={(e) => e.target.value && brandM.mutate({ id: b.id, status: e.target.value })} aria-label="Mark brand"><option value="">Mark as…</option><option>REPLIED</option><option>ONBOARDED</option><option>REJECTED</option></select>
                      </div>
                    </td>
                  </tr>))}</tbody>
              </table>
              <Pagination page={page} pageSize={PAGE_SIZE} total={brands.data?.total ?? 0} onPage={setPage} />
            </div>
          )}
        </div>
      </Card>
      {bar}
    </>
  )
}
