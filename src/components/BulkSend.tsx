import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { List, Loader2, Send } from 'lucide-react'
import { NICHES, NICHE_LABEL, outreachApi } from '../api/outreach'
import { errMsg } from '../api/errors'
import { Card, Modal } from './ui/primitives'
import { useToast } from './ui/Toast'

const GROUPS = [
  { key: 'founders', label: 'Founders / CEO' },
  { key: 'partnerships', label: 'Partnerships' },
  { key: 'marketing', label: 'Marketing' },
  { key: 'general', label: 'General (info@, hello@, team)' },
]

/** Bulk send: pick which kinds of contacts to email. Only contacts never emailed before are included. */
export function BulkSend() {
  const qc = useQueryClient()
  const toast = useToast()
  const [groups, setGroups] = useState<string[]>(['founders'])
  const [niche, setNiche] = useState('')
  const [running, setRunning] = useState(false)
  const [done, setDone] = useState(0)
  const [listOpen, setListOpen] = useState(false)
  const preview = useQuery({ queryKey: ['bulk-preview', groups, niche], queryFn: () => outreachApi.sendBulk(groups, niche, true), enabled: groups.length > 0 })
  const toggle = (k: string) => setGroups((g) => (g.includes(k) ? g.filter((x) => x !== k) : [...g, k]))
  const contacts = preview.data?.contacts ?? []
  const matched = preview.data?.matched ?? 0
  const capacity = preview.data?.capacity ?? 0
  const willSend = Math.min(matched, capacity)

  const run = useMutation({
    mutationFn: async () => {
      setRunning(true); setDone(0)
      let sent = 0, failed = 0, reason: string | undefined, errors: string[] = []
      // one chunk (up to 25) per request until nothing is left or the daily limit is reached
      for (let i = 0; i < 40; i++) {
        const r = await outreachApi.sendBulk(groups, niche, false)
        sent += r.sent ?? 0; failed += r.failed ?? 0; setDone(sent)
        if (r.errors?.length) errors = r.errors
        if (r.reason) reason = r.reason
        if (!r.sent || r.matched <= 0 || r.capacity <= 0) { if (r.capacity <= 0 && r.matched > 0) reason = reason ?? 'Daily sending limit reached. The rest will wait until tomorrow.'; break }
      }
      return { sent, failed, reason, errors }
    },
    onSuccess: (r) => {
      setRunning(false)
      toast.success(`Sent ${r.sent} email${r.sent === 1 ? '' : 's'}`)
      if (r.failed) toast.error(`${r.failed} not sent`, r.errors.join('\n'))
      if (r.reason) toast.info(r.reason)
      qc.invalidateQueries()
    },
    onError: (e) => { setRunning(false); toast.error(errMsg(e)) },
  })
  const go = () => {
    if (window.confirm(`Send the first email to ${willSend} contact${willSend === 1 ? '' : 's'} now? This cannot be undone.`)) run.mutate()
  }

  return (
    <Card className="p-4 mb-4">
      <div className="text-[13px] font-medium mb-2">Bulk send <span className="text-ink-soft font-normal">(first email only, to contacts we have not emailed yet)</span></div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-3">
        {GROUPS.map((g) => (
          <label key={g.key} className="flex items-center gap-1.5 text-[13px]"><input type="checkbox" className="h-3.5 w-3.5 accent-[#7c3aed]" checked={groups.includes(g.key)} onChange={() => toggle(g.key)} /> {g.label}</label>
        ))}
        <select className="input h-9 w-36" value={niche} onChange={(e) => setNiche(e.target.value)} aria-label="Niche"><option value="">All niches</option>{NICHES.map((n) => <option key={n} value={n}>{NICHE_LABEL[n]}</option>)}</select>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-[12.5px] text-ink-soft">
        <button className="btn-primary h-9" disabled={running || !groups.length || willSend <= 0} onClick={go}>
          {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {running ? `Sending… ${done}` : `Send to ${willSend}`}
        </button>
        <button
          type="button"
          className="btn-ghost h-9 border border-line"
          disabled={preview.isLoading || !groups.length || matched <= 0}
          onClick={() => setListOpen(true)}
        >
          <List className="h-4 w-4" /> View list ({matched})
        </button>
        <span>{preview.isLoading ? 'Counting…' : `${matched} matching contacts · ${capacity} sends left today`}{matched > capacity ? ` · only ${capacity} will go out, the rest stay for tomorrow` : ''}{capacity <= 0 ? ' · daily limit reached, nothing will be sent' : ''}</span>
      </div>

      <Modal open={listOpen} onClose={() => setListOpen(false)} title={`Bulk email recipients (${contacts.length})`} width="max-w-2xl">
        <p className="text-[12.5px] text-ink-soft mb-3">
          {willSend > 0
            ? `Showing ${contacts.length} matching contact${contacts.length === 1 ? '' : 's'}. The first ${willSend} will be emailed now.`
            : `Showing ${contacts.length} matching contact${contacts.length === 1 ? '' : 's'} (daily limit reached).`}
        </p>
        <div className="max-h-[55vh] overflow-y-auto border border-line rounded-xl divide-y divide-line">
          {contacts.map((c, idx) => (
            <div key={c.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12.5px]">
              <div className="min-w-0">
                <div className="font-medium text-ink truncate">
                  {c.email}
                  {c.name ? <span className="text-ink-soft font-normal"> · {c.name}</span> : null}
                </div>
                <div className="text-[11.5px] text-ink-soft truncate">
                  {c.brandName} · {c.role}{c.niche ? ` · ${NICHE_LABEL[c.niche as keyof typeof NICHE_LABEL] ?? c.niche}` : ''}
                </div>
              </div>
              <span className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium ${idx < willSend ? 'bg-brand-tint text-brand' : 'bg-zinc-100 text-ink-soft'}`}>
                {idx < willSend ? 'Today' : 'Tomorrow'}
              </span>
            </div>
          ))}
        </div>
      </Modal>
    </Card>
  )
}
