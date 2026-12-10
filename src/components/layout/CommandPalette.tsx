import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CornerDownLeft, Search } from 'lucide-react'
import { Modal } from '../ui/primitives'
import { NAV } from './nav'
import { useAuth } from '../../auth/AuthContext'
import { cn } from '../../lib/cn'

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [idx, setIdx] = useState(0)
  const nav = useNavigate()
  const { can } = useAuth()
  useEffect(() => { if (open) { setQ(''); setIdx(0) } }, [open])

  const items = useMemo(() => {
    const pages = NAV.filter((n) => !n.min || can(n.min)).flatMap((n) => [
      { label: n.label, hint: 'Page', to: n.to },
      ...(n.children || []).map((c) => ({ label: `${n.label} · ${c.label}`, hint: c.hint, to: c.to })),
    ])
    const f = pages.filter((p) => p.label.toLowerCase().includes(q.toLowerCase().trim()))
    const s = q.trim() ? [{ label: `Search submissions for “${q.trim()}”`, hint: 'Name · phone · PAN · ID', to: `/submissions?q=${encodeURIComponent(q.trim())}` }] : []
    return [...s, ...f]
  }, [q, can])

  const go = (to: string) => { onClose(); nav(to) }
  return (
    <Modal open={open} onClose={onClose} title="Quick search" width="max-w-lg">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" />
        <input data-autofocus className="input pl-9" placeholder="Search pages or submissions…" value={q}
          onChange={(e) => { setQ(e.target.value); setIdx(0) }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(items.length - 1, i + 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)) }
            if (e.key === 'Enter' && items[idx]) go(items[idx].to)
          }} />
      </div>
      <ul className="mt-3 max-h-80 overflow-y-auto -mx-1" role="listbox">
        {items.map((it, i) => (
          <li key={it.to + it.label} role="option" aria-selected={i === idx}>
            <button onMouseEnter={() => setIdx(i)} onClick={() => go(it.to)} className={cn('w-full flex items-center justify-between px-3 h-10 rounded-lg text-left text-[13px] transition-colors', i === idx ? 'bg-brand-tint text-brand-700' : 'hover:bg-zinc-50')}>
              <span className="truncate">{it.label}</span>
              <span className="flex items-center gap-2 text-[11px] text-ink-muted">{it.hint}{i === idx && <CornerDownLeft className="h-3.5 w-3.5" />}</span>
            </button>
          </li>
        ))}
        {!items.length && <li className="text-center text-ink-soft py-6 text-[12.5px]">No matches</li>}
      </ul>
    </Modal>
  )
}
