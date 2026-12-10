import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react'
import { cn } from '../../lib/cn'

type Kind = 'success' | 'error' | 'info'
type T = { id: number; kind: Kind; title: string; body?: string }
type Ctx = { push: (kind: Kind, title: string, body?: string) => void }
const ToastCtx = createContext<Ctx>({ push: () => {} })
let n = 0

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<T[]>([])
  const dismiss = useCallback((id: number) => setItems((x) => x.filter((t) => t.id !== id)), [])
  const push = useCallback((kind: Kind, title: string, body?: string) => {
    const id = ++n
    setItems((x) => [...x.slice(-3), { id, kind, title, body }])
    setTimeout(() => dismiss(id), kind === 'error' ? 6000 : 3800)
  }, [dismiss])
  const v = useMemo(() => ({ push }), [push])
  return (
    <ToastCtx.Provider value={v}>
      {children}
      <div className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2 w-[340px]" role="region" aria-live="polite" aria-label="Notifications">
        {items.map((t) => {
          const Icon = t.kind === 'success' ? CheckCircle2 : t.kind === 'error' ? AlertTriangle : Info
          return (
            <div key={t.id} className="card shadow-pop p-3.5 pr-9 flex gap-3 animate-pop-in relative">
              <Icon className={cn('h-[18px] w-[18px] shrink-0 mt-px', t.kind === 'success' && 'text-emerald-600', t.kind === 'error' && 'text-red-600', t.kind === 'info' && 'text-brand')} />
              <div className="min-w-0">
                <div className="font-medium text-[13px]">{t.title}</div>
                {t.body && <div className="text-ink-soft text-[12.5px] mt-0.5 break-words">{t.body}</div>}
              </div>
              <button aria-label="Dismiss" onClick={() => dismiss(t.id)} className="absolute right-2.5 top-2.5 p-1 rounded-md text-ink-muted hover:text-ink hover:bg-zinc-100"><X className="h-3.5 w-3.5" /></button>
            </div>
          )
        })}
      </div>
    </ToastCtx.Provider>
  )
}
export function useToast() {
  const { push } = useContext(ToastCtx)
  return useMemo(() => ({
    success: (t: string, b?: string) => push('success', t, b),
    error: (t: string, b?: string) => push('error', t, b),
    info: (t: string, b?: string) => push('info', t, b),
  }), [push])
}
