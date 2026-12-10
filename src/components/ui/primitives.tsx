import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Inbox, X, type LucideIcon } from 'lucide-react'
import { cn } from '../../lib/cn'

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} aria-hidden />
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn('card', className)}>{children}</section>
}

export function CardHeader({ title, subtitle, icon: Icon, right }: { title: ReactNode; subtitle?: ReactNode; icon?: LucideIcon; right?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.01em]">
          {Icon && <Icon className="h-[17px] w-[17px] text-ink-soft" />}{title}
        </h2>
        {subtitle && <p className="text-[12.5px] text-ink-soft mt-0.5">{subtitle}</p>}
      </div>
      {right && <div className="flex items-center gap-2 shrink-0">{right}</div>}
    </div>
  )
}

export function EmptyState({ icon: Icon = Inbox, title, body, action }: { icon?: LucideIcon; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6">
      <div className="h-11 w-11 rounded-2xl bg-brand-tint text-brand grid place-items-center mb-3"><Icon className="h-5 w-5" /></div>
      <div className="font-medium text-[14px]">{title}</div>
      {body && <p className="text-ink-soft text-[12.5px] mt-1 max-w-sm">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center py-12 text-center px-6">
      <div className="font-medium text-[14px]">Couldn’t load this</div>
      <p className="text-ink-soft text-[12.5px] mt-1">{error instanceof Error ? error.message : 'Unknown error'}</p>
      {onRetry && <button className="btn-ghost btn-sm mt-3" onClick={onRetry}>Try again</button>}
    </div>
  )
}

export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="px-4 pb-4">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex gap-4 py-3 border-t border-line first:border-0">
          {Array.from({ length: cols }).map((__, j) => <Skeleton key={j} className={cn('h-4', j === 0 ? 'w-40' : 'flex-1')} />)}
        </div>
      ))}
    </div>
  )
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  return (
    <div className="flex items-center justify-between px-4 py-3 border-t border-line text-[12.5px] text-ink-soft">
      <span>{from}–{Math.min(total, page * pageSize)} of {total.toLocaleString('en-IN')}</span>
      <div className="flex items-center gap-1.5">
        <button className="btn-ghost btn-sm !px-2" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
        <span className="px-2 tabular-nums">Page {page} / {pages}</span>
        <button className="btn-ghost btn-sm !px-2" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
      </div>
    </div>
  )
}

const stack: object[] = []
/** Escape closes only the top-most overlay; traps Tab; restores focus. */
function useOverlay(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    if (!open) return
    const token = {}
    stack.push(token)
    const prev = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== token) return
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current() }
      if (e.key === 'Tab' && ref.current) {
        const f = ref.current.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select,textarea,a[href],[tabindex]:not([tabindex="-1"])')
        if (!f.length) return
        const first = f[0], last = f[f.length - 1]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
    document.addEventListener('keydown', onKey, true)
    setTimeout(() => {
      const el = ref.current?.querySelector<HTMLElement>('[data-autofocus]') || ref.current?.querySelector<HTMLElement>('input,textarea,button')
      el?.focus()
    }, 30)
    return () => { document.removeEventListener('keydown', onKey, true); stack.splice(stack.indexOf(token), 1); prev?.focus?.() }
  }, [open])
  return ref
}

export function Modal({ open, onClose, title, children, width = 'max-w-md' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; width?: string }) {
  const ref = useOverlay(open, onClose)
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center p-4">
      <div className="absolute inset-0 bg-zinc-900/30 backdrop-blur-[2px] animate-fade-in" onClick={onClose} />
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={cn('relative card shadow-pop w-full animate-pop-in', width)}>
        <div className="flex items-center justify-between px-5 pt-4">
          <h3 className="text-[15px] font-semibold">{title}</h3>
          <button className="p-1.5 rounded-lg text-ink-muted hover:bg-zinc-100 hover:text-ink" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <div className="px-5 pb-5 pt-3">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

export function SlideOver({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const ref = useOverlay(open, onClose)
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-[70]">
      <div className="absolute inset-0 bg-zinc-900/20 animate-fade-in" onClick={onClose} />
      <div ref={ref} role="dialog" aria-modal="true" className="absolute right-0 top-0 h-full w-full max-w-[520px] bg-white border-l border-line shadow-pop flex flex-col animate-slide-in">
        <div className="flex items-center justify-between px-6 h-16 border-b border-line shrink-0">
          <div className="font-semibold text-[15px] min-w-0 truncate">{title}</div>
          <button className="p-1.5 rounded-lg text-ink-muted hover:bg-zinc-100 hover:text-ink" onClick={onClose} aria-label="Close panel (Esc)"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex-1 overflow-y-auto">{children}</div>
        {footer && <div className="border-t border-line px-6 py-3.5 bg-zinc-50/60 shrink-0">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-xl border border-line px-3.5 py-3">
      <div className="text-[11.5px] text-ink-soft">{label}</div>
      <div className="text-[20px] font-semibold tabular-nums mt-0.5">{value}</div>
    </div>
  )
}
