import { useEffect, useState } from 'react'
import { Outlet, useNavigate } from 'react-router-dom'
import { AlertTriangle, Bell, Search } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Sidebar } from './Sidebar'
import { CommandPalette } from './CommandPalette'
import { statsApi } from '../../api/endpoints'
import { USE_MOCKS } from '../../api/client'

export function AppLayout() {
  const [collapsed, setCollapsed] = useState(() => window.innerWidth < 1180)
  const [palette, setPalette] = useState(false)
  const nav = useNavigate()
  const { data: stats } = useQuery({ queryKey: ['stats', 30], queryFn: () => statsApi.get(30), staleTime: 60_000 })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const isMac = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform)
  const ar = stats?.totals.actionRequired ?? 0

  return (
    <div className="flex min-h-screen min-w-[1024px]">
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
      <div className="flex-1 min-w-0 p-3 pl-0">
        <div className="bg-white/60 min-h-[calc(100vh-24px)] rounded-[20px] border border-line/70">
          <header className="flex items-center justify-end gap-2 px-7 pt-5">
            {USE_MOCKS && <span className="chip bg-amber-50 text-amber-700 ring-1 ring-amber-200 mr-auto">Mock data mode</span>}
            <button onClick={() => nav('/action-required')} className="relative h-9 w-9 grid place-items-center rounded-[10px] border border-line bg-white text-ink-soft hover:text-ink transition-colors" aria-label={`Action required: ${ar}`} title="Action required">
              <AlertTriangle className="h-4 w-4" />
              {ar > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-semibold grid place-items-center">{ar > 99 ? '99+' : ar}</span>}
            </button>
            <button onClick={() => nav('/audit')} className="h-9 w-9 grid place-items-center rounded-[10px] border border-line bg-white text-ink-soft hover:text-ink transition-colors" aria-label="Activity" title="Recent activity"><Bell className="h-4 w-4" /></button>
            <button onClick={() => setPalette(true)} className="h-9 w-[300px] flex items-center gap-2 px-3 rounded-[10px] border border-line bg-white text-ink-muted text-[13px] hover:border-zinc-300 transition-colors">
              <Search className="h-4 w-4" /><span className="flex-1 text-left">Search submissions, pages…</span>
              <kbd className="text-[10.5px] font-sans border border-line rounded px-1.5 py-0.5">{isMac ? '⌘' : 'Ctrl'} K</kbd>
            </button>
          </header>
          <main className="px-7 pb-8"><Outlet /></main>
        </div>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
    </div>
  )
}
