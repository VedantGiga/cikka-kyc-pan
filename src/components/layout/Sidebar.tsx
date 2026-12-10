import { useState } from 'react'
import { NavLink, useLocation, useSearchParams } from 'react-router-dom'
import { ChevronDown, LogOut, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Logo } from './Logo'
import { NAV } from './nav'
import { useAuth, ROLE_LABEL } from '../../auth/AuthContext'
import { cn } from '../../lib/cn'
import { statsApi } from '../../api/endpoints'

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { user, can, logout } = useAuth()
  const loc = useLocation()
  const [sp] = useSearchParams()
  const [open, setOpen] = useState<Record<string, boolean>>({ '/batches': true })
  const { data: stats } = useQuery({ queryKey: ['stats', 30], queryFn: () => statsApi.get(30), staleTime: 60_000 })
  const badge: Record<string, number | undefined> = { '/action-required': stats?.totals.actionRequired, '/submissions': stats?.totals.pendingReview }

  const initials = (user?.name || '?').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()
  return (
    <aside className={cn('h-screen sticky top-0 shrink-0 flex flex-col bg-app border-r border-line/70 transition-[width] duration-200', collapsed ? 'w-[72px]' : 'w-[248px]')}>
      <div className={cn('flex items-center h-16 px-4', collapsed ? 'justify-center' : 'justify-between')}>
        <Logo compact={collapsed} />
        {!collapsed && <button onClick={onToggle} className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-white" aria-label="Collapse sidebar"><PanelLeftClose className="h-4 w-4" /></button>}
      </div>
      {collapsed && <button onClick={onToggle} className="mx-auto mb-2 p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-white" aria-label="Expand sidebar"><PanelLeftOpen className="h-4 w-4" /></button>}
      <nav className="flex-1 overflow-y-auto px-3 py-1 space-y-0.5" aria-label="Main">
        {NAV.filter((n) => !n.min || can(n.min)).map((n) => {
          const active = n.to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(n.to)
          const Icon = n.icon
          const b = badge[n.to]
          return (
            <div key={n.to}>
              <div className="flex items-center">
                <NavLink to={n.to} title={collapsed ? n.label : undefined}
                  className={cn('flex-1 flex items-center gap-2.5 h-9 rounded-[10px] text-[13px] transition-all duration-150',
                    collapsed ? 'justify-center px-0' : 'px-3',
                    active ? 'bg-white text-ink font-medium shadow-card border border-line' : 'text-ink-soft hover:text-ink hover:bg-white/70 border border-transparent')}>
                  <Icon className={cn('h-[17px] w-[17px] shrink-0', active && 'text-brand')} />
                  {!collapsed && <span className="flex-1 truncate">{n.label}</span>}
                  {!collapsed && !!b && n.to === '/action-required' && <span className="chip bg-red-500 text-white !px-1.5 tabular-nums">{b > 99 ? '99+' : b}</span>}
                </NavLink>
                {!collapsed && n.children && (
                  <button onClick={() => setOpen((o) => ({ ...o, [n.to]: !o[n.to] }))} className="ml-1 p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-white" aria-expanded={!!open[n.to]} aria-label={`Toggle ${n.label}`}>
                    <ChevronDown className={cn('h-3.5 w-3.5 transition-transform duration-200', !open[n.to] && '-rotate-90')} />
                  </button>
                )}
              </div>
              {!collapsed && n.children && open[n.to] && (
                <div className="ml-[22px] pl-3 border-l border-line my-1 space-y-0.5 animate-fade-in">
                  {n.children.map((c) => {
                    const slot = new URLSearchParams(c.to.split('?')[1]).get('slot')
                    const act = loc.pathname === '/batches' && sp.get('slot') === slot
                    return (
                      <NavLink key={c.to} to={c.to} className={cn('flex items-center justify-between h-8 px-2.5 rounded-lg text-[12.5px] transition-colors', act ? 'text-ink font-medium bg-white' : 'text-ink-soft hover:text-ink hover:bg-white/70')}>
                        <span>{c.label}</span><span className="text-[10.5px] text-ink-muted tabular-nums">{c.hint}</span>
                      </NavLink>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </nav>
      <div className="p-3">
        <div className={cn('card flex items-center gap-2.5 p-2.5', collapsed && 'justify-center')}>
          <div className="h-8 w-8 rounded-full bg-brand-tint text-brand-700 grid place-items-center text-[12px] font-semibold shrink-0" title={user?.email}>{initials}</div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium truncate">{user?.name}</div>
              <div className="text-[11px] text-ink-soft">{user ? ROLE_LABEL[user.role] : ''}</div>
            </div>
          )}
          {!collapsed && <button onClick={() => logout()} className="p-1.5 rounded-lg text-ink-muted hover:text-red-600 hover:bg-red-50" aria-label="Log out" title="Log out"><LogOut className="h-4 w-4" /></button>}
        </div>
      </div>
    </aside>
  )
}
