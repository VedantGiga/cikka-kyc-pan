import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Radar, Send, Sparkles } from 'lucide-react'
import { NICHES, NICHE_LABEL, outreachApi } from '../api/outreach'
import { errMsg } from '../api/errors'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, EmptyState, ErrorState } from '../components/ui/primitives'
import { useToast } from '../components/ui/Toast'
import { relTime } from '../lib/time'

const STAGES = ['NEW', 'ENRICHED', 'APPROVED', 'EMAILED', 'REPLIED', 'ONBOARDED'] as const

function Toggle({ title, desc, on, busy, onChange }: { title: string; desc: string; on: boolean; busy: boolean; onChange: (v: boolean) => void }) {
  return (
    <Card className="p-4 flex items-center gap-4">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 text-[14px] font-semibold">{title}<span className={`chip ${on ? 'bg-emerald-50 text-emerald-700' : 'bg-zinc-100 text-ink-soft'}`}>{on ? 'Running' : 'Off'}</span></div>
        <p className="text-[12.5px] text-ink-soft mt-0.5">{desc}</p>
      </div>
      <button role="switch" aria-checked={on} aria-label={title} disabled={busy} onClick={() => onChange(!on)}
        className={`relative h-6 w-11 rounded-full transition-colors shrink-0 ${on ? 'bg-brand' : 'bg-zinc-300'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    </Card>
  )
}

export function DashboardPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const ov = useQuery({ queryKey: ['overview'], queryFn: outreachApi.overview })
  const brands = useQuery({ queryKey: ['brands', ''], queryFn: () => outreachApi.brands() })
  const logs = useQuery({ queryKey: ['scrape-logs'], queryFn: outreachApi.scrapeLogs })
  const refresh = () => qc.invalidateQueries()
  const count = (s: string) => ov.data?.brands.find((b) => b.status === s)?._count ?? 0
  const byNiche = (n: string) => (brands.data?.items ?? []).filter((b) => b.niche === n).length

  // One request per niche (each call has a serverless time limit), run one after another.
  const scrape = useMutation({
    mutationFn: async (niche?: string) => {
      const list = niche ? [niche] : [...NICHES]
      const results = []
      for (const n of list) results.push(...(await outreachApi.scrape(n)).results)
      return { results }
    },
    onSuccess: (r) => { toast.success(`Found ${r.results.reduce((a, x) => a + x.newBrands, 0)} new brands`); refresh() },
    onError: (e) => toast.error(errMsg(e)),
  })
  const enrich = useMutation({ mutationFn: outreachApi.enrich, onSuccess: () => { toast.success('Contact search finished'); refresh() }, onError: (e) => toast.error(errMsg(e)) })
  const flag = useMutation({
    mutationFn: (b: { scraperEnabled?: boolean; senderEnabled?: boolean }) => outreachApi.setFlags(b),
    onSuccess: (f, b) => { toast.success(b.scraperEnabled !== undefined ? `Auto-scraping ${f.scraperEnabled ? 'ON' : 'OFF'}` : `Auto-sending ${f.senderEnabled ? 'ON' : 'OFF'}`); refresh() },
    onError: (e) => toast.error(errMsg(e)),
  })
  const send = useMutation({ mutationFn: outreachApi.sendBatch, onSuccess: (r) => { r.reason ? toast.info(r.reason) : toast.success(`Sent ${r.sent} email(s)`); refresh() }, onError: (e) => toast.error(errMsg(e)) })

  return (
    <>
      <PageHeader title="Seller Outreach" subtitle="Find D2C brands in cosmetics, fashion, shoes, bags and perfume, reach their founders, and track replies."
        right={<>
          <button className="btn-ghost" onClick={() => enrich.mutate()} disabled={enrich.isPending}>{enrich.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Find contacts</button>
          <button className="btn-primary" onClick={() => send.mutate()} disabled={send.isPending}>{send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send next batch</button>
        </>} />

      {ov.isError ? <ErrorState error={ov.error} onRetry={() => ov.refetch()} /> : (
        <div className="grid grid-cols-3 md:grid-cols-6 gap-3 mb-5">
          {STAGES.map((s) => <Card key={s} className="p-3"><div className="text-[12px] text-ink-soft capitalize">{s.toLowerCase()}</div><div className="text-[22px] font-semibold tabular-nums">{count(s)}</div></Card>)}
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-3 mb-5">
        <Toggle title="Auto-scraper" desc="Finds new brands and their contacts every 30 minutes, one niche at a time." on={!!ov.data?.flags.scraperEnabled} busy={flag.isPending} onChange={(v) => flag.mutate({ scraperEnabled: v })} />
        <Toggle title="Auto-sender" desc="Sends small batches on weekdays 10:00-18:00 IST, only to contacts you approved." on={!!ov.data?.flags.senderEnabled} busy={flag.isPending} onChange={(v) => flag.mutate({ senderEnabled: v })} />
      </div>

      <Card className="mb-5">
        <CardHeader title="Discover new brands" subtitle="Each run reads fresh listing pages, so it keeps finding brands you don't have yet." icon={Radar}
          right={<button className="btn-primary" onClick={() => scrape.mutate(undefined)} disabled={scrape.isPending}>{scrape.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radar className="h-4 w-4" />} Scrape all niches</button>} />
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 px-5 pb-5">
          {NICHES.map((n) => (
            <div key={n} className="rounded-xl border border-line p-3">
              <div className="text-[13px] font-medium">{NICHE_LABEL[n]}</div>
              <div className="text-[12px] text-ink-soft mb-2">{byNiche(n)} brands</div>
              <button className="btn-ghost h-8 text-[12px] w-full justify-center" onClick={() => scrape.mutate(n)} disabled={scrape.isPending}>Scrape {NICHE_LABEL[n]}</button>
            </div>
          ))}
        </div>
        {scrape.isPending && <p className="px-5 pb-4 text-[12.5px] text-ink-soft">Scraping runs one niche at a time and can take a minute or two. Please keep this page open.</p>}
        {scrape.data && (
          <div className="px-5 pb-5 space-y-1 text-[12.5px]">
            {scrape.data.results.map((r) => <div key={r.niche}><b>{NICHE_LABEL[r.niche]}</b>: {r.newBrands} new{r.names.length ? ` (${r.names.join(', ')})` : ''}</div>)}
          </div>
        )}
      </Card>

      <div className="grid md:grid-cols-2 gap-5">
        <Card>
          <CardHeader title="Resend accounts" subtitle="Daily sending capacity, rotated across accounts" />
          <div className="px-5 pb-5 space-y-2">
            {ov.data?.senders.length ? ov.data.senders.map((s) => (
              <div key={s.index} className="rounded-lg border border-line p-2.5 text-[12.5px]">
                <div className="flex justify-between"><span className="truncate">{s.from}</span><span className="tabular-nums text-ink-soft">{s.sentToday}/{s.dailyCap}</span></div>
                <div className="h-1.5 rounded-full bg-zinc-100 mt-1.5"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, (s.sentToday / s.dailyCap) * 100)}%` }} /></div>
              </div>
            )) : <p className="text-[12.5px] text-ink-soft">No senders configured. Set OUTREACH_SENDERS on the backend.</p>}
          </div>
        </Card>
        <Card>
          <CardHeader title="Recent scrape runs" />
          <div className="px-5 pb-5">
            {!logs.data?.items.length ? <EmptyState title="No runs yet" body="Run a scrape to see activity here." /> : (
              <table className="w-full text-[12.5px]"><tbody>{logs.data.items.map((l) => (
                <tr key={l.id} className="border-t border-line first:border-0"><td className="py-1.5">{NICHE_LABEL[l.niche]}</td><td className="text-ink-soft truncate max-w-[200px]">{l.query.replace('seed:', '')}</td><td className="text-right tabular-nums">+{l.newBrands}</td><td className="text-right text-ink-soft pl-3">{relTime(l.createdAt)}</td></tr>
              ))}</tbody></table>
            )}
          </div>
        </Card>
      </div>
    </>
  )
}
