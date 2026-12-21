import { useState, type ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2, Send } from 'lucide-react'
import { outreachApi } from '../api/outreach'
import { errMsg } from '../api/errors'
import { useToast } from '../components/ui/Toast'

/** Contact selection + the floating "Send now" bar, shared by the Brands and Founders pages. */
export function useSendNow(): { sel: Set<string>; toggle: (id: string) => void; bar: ReactNode } {
  const qc = useQueryClient()
  const toast = useToast()
  const [sel, setSel] = useState<Set<string>>(new Set())
  const toggle = (id: string) => setSel((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n })

  const m = useMutation({
    mutationFn: (ids: string[]) => outreachApi.sendNow(ids),
    onSuccess: (r) => {
      if (r.reason) { toast.error(r.reason); return }
      const ok = r.results.filter((x) => x.ok).length
      const bad = r.results.filter((x) => !x.ok)
      if (ok) toast.success(`Sent ${ok} email${ok === 1 ? '' : 's'}`)
      if (bad.length) toast.error(`${bad.length} not sent`, bad.slice(0, 3).map((b) => `${b.email}: ${b.error}`).join('\n'))
      setSel(new Set()); qc.invalidateQueries()
    },
    onError: (e) => toast.error(errMsg(e)),
  })

  const send = () => {
    if (!sel.size) return
    if (window.confirm(`Send an email right now to ${sel.size} contact${sel.size === 1 ? '' : 's'}? This cannot be undone.`)) m.mutate([...sel])
  }

  const bar = sel.size > 0 ? (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 card shadow-pop flex items-center gap-3 px-4 py-2.5">
      <span className="text-[13px]">{sel.size} selected</span>
      <button className="btn-ghost h-8" onClick={() => setSel(new Set())}>Clear</button>
      <button className="btn-primary h-8" onClick={send} disabled={m.isPending}>{m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send now</button>
    </div>
  ) : null
  return { sel, toggle, bar }
}
