import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Loader2, Mail, Search, Send, Upload, X } from 'lucide-react'
import { NICHES, NICHE_LABEL, outreachApi } from '../api/outreach'
import { errMsg } from '../api/errors'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, EmptyState, ErrorState, TableSkeleton } from '../components/ui/primitives'
import { useToast } from '../components/ui/Toast'

export function BrandsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [niche, setNiche] = useState('')
  const [q, setQ] = useState('')
  const [paste, setPaste] = useState('')
  const [pasteNiche, setPasteNiche] = useState('COSMETICS')
  const brands = useQuery({ queryKey: ['brands', niche], queryFn: () => outreachApi.brands(niche || undefined), refetchInterval: (q) => (q.state.data?.items.some((b) => b.status === 'NEW') ? 8000 : false) })
  const refresh = () => qc.invalidateQueries()
  const [sel, setSel] = useState<Set<string>>(new Set())
  const toggle = (id: string) => setSel((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n })
  const blocked = (st: string) => ['BOUNCED', 'COMPLAINED', 'UNSUBSCRIBED'].includes(st)
  const sendM = useMutation({
    mutationFn: (ids: string[]) => outreachApi.sendNow(ids),
    onSuccess: (r) => {
      if (r.reason) { toast.error(r.reason); return }
      const ok = r.results.filter((x) => x.ok).length
      const bad = r.results.filter((x) => !x.ok)
      if (ok) toast.success(`Sent ${ok} email${ok === 1 ? '' : 's'}`)
      if (bad.length) toast.error(`${bad.length} not sent`, bad.slice(0, 3).map((b) => `${b.email}: ${b.error}`).join('\n'))
      setSel(new Set()); refresh()
    },
    onError: (e) => toast.error(errMsg(e)),
  })
  const doSend = () => {
    if (!sel.size) return
    if (window.confirm(`Send an email right now to ${sel.size} contact${sel.size === 1 ? '' : 's'}? This cannot be undone.`)) sendM.mutate([...sel])
  }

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

  const items = (brands.data?.items ?? []).filter((b) => !q || (b.name + b.domain).toLowerCase().includes(q.toLowerCase()))
  return (
    <>
      <PageHeader title="Brands & Contacts" subtitle="Approve the founder / partnership emails you want us to contact." />
      <Card className="p-4 mb-5">
        <div className="text-[13px] font-medium mb-2">Add brands manually <span className="text-ink-soft font-normal">(one per line: “Brand name, website” or just the website)</span></div>
        <div className="flex gap-2 mb-2">
          <select className="input h-9 w-40" value={pasteNiche} onChange={(e) => setPasteNiche(e.target.value)}>{NICHES.map((n) => <option key={n} value={n}>{NICHE_LABEL[n]}</option>)}</select>
          <button className="btn-ghost" onClick={() => importM.mutate()} disabled={!paste.trim() || importM.isPending}><Upload className="h-4 w-4" /> Import</button>
        </div>
        <textarea className="input min-h-[70px]" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Mamaearth, mamaearth.in\nsugarcosmetics.com'} />
      </Card>

      <Card className="overflow-hidden">
        <div className="px-4 pt-4 pb-3 flex gap-2">
          <div className="relative w-[260px]"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" /><input className="input h-9 pl-9" placeholder="Search brand…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select className="input h-9 w-40" value={niche} onChange={(e) => setNiche(e.target.value)}><option value="">All niches</option>{NICHES.map((n) => <option key={n} value={n}>{NICHE_LABEL[n]}</option>)}</select>
        </div>
        <div className="mx-4 mb-4 rounded-xl border border-line overflow-hidden">
          {brands.isLoading ? <TableSkeleton rows={6} cols={5} /> : brands.isError ? <ErrorState error={brands.error} onRetry={() => brands.refetch()} /> : !items.length ? (
            <EmptyState icon={Mail} title="No brands yet" body="Run a scrape from the Dashboard or add brands above." />
          ) : (
            <table className="w-full">
              <thead><tr><th className="th">Brand</th><th className="th">Niche</th><th className="th">Contacts</th><th className="th">Status</th><th className="th">Mark</th></tr></thead>
              <tbody>{items.map((b) => (
                <tr key={b.id} className="border-t border-line align-top">
                  <td className="td"><div className="font-medium">{b.name}</div><div className="text-[12px] text-ink-soft">{b.domain}{b.phone ? ` · ${b.phone}` : ''}{b.instagram ? ` · @${b.instagram}` : ''}</div></td>
                  <td className="td">{NICHE_LABEL[b.niche]}</td>
                  <td className="td space-y-1">{b.contacts.length ? b.contacts.map((c) => (
                    <div key={c.id} className="flex items-center gap-2 text-[12px]">
                      <input type="checkbox" className="h-3.5 w-3.5 accent-[#7c3aed]" disabled={blocked(c.status)} checked={sel.has(c.id)} onChange={() => toggle(c.id)} aria-label={`Select ${c.email}`} />
                      <span className="truncate max-w-[220px]">{c.email}</span><span className="text-ink-soft">{c.name ? `${c.name} · ` : ''}{c.role.toLowerCase()}</span>
                      {c.status === 'NEW' || c.status === 'REJECTED' ? (<>
                        <button title="Approve" onClick={() => contactM.mutate({ id: c.id, status: 'APPROVED' })}><Check className="h-4 w-4 text-emerald-600" /></button>
                        <button title="Reject" onClick={() => contactM.mutate({ id: c.id, status: 'REJECTED' })}><X className="h-4 w-4 text-red-500" /></button></>) : <span className="text-ink-soft">{c.status.toLowerCase()}</span>}
                    </div>)) : <span className="text-[12px] text-ink-soft">{b.status === 'NEW' ? 'not searched yet' : 'none found'}</span>}</td>
                  <td className="td">{b.status.toLowerCase().replace('_', ' ')}</td>
                  <td className="td"><select className="input h-8 text-[12px]" value="" onChange={(e) => e.target.value && brandM.mutate({ id: b.id, status: e.target.value })}><option value="">—</option><option>REPLIED</option><option>ONBOARDED</option><option>REJECTED</option></select></td>
                </tr>))}</tbody>
            </table>
          )}
        </div>
      </Card>
      {sel.size > 0 && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 card shadow-pop flex items-center gap-3 px-4 py-2.5">
          <span className="text-[13px]">{sel.size} selected</span>
          <button className="btn-ghost h-8" onClick={() => setSel(new Set())}>Clear</button>
          <button className="btn-primary h-8" onClick={doSend} disabled={sendM.isPending}>{sendM.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send now</button>
        </div>
      )}
    </>
  )
}
