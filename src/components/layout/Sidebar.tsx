import { NavLink, useLocation } from 'react-router-dom'
import { LogOut, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { Logo } from './Logo'
import { NAV } from './nav'
import { useAuth } from '../../auth/AuthContext'
import { cn } from '../../lib/cn'

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { email, logout } = useAuth()
  const loc = useLocation()
  return (
    <aside className={cn('h-screen sticky top-0 shrink-0 flex flex-col bg-app border-r border-line/70 transition-[width] duration-200', collapsed ? 'w-[72px]' : 'w-[248px]')}>
      <div className={cn('flex items-center h-16 px-4', collapsed ? 'justify-center' : 'justify-between')}>
        <Logo compact={collapsed} />
        {!collapsed && <button onClick={onToggle} className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-white" aria-label="Collapse sidebar"><PanelLeftClose className="h-4 w-4" /></button>}
      </div>
      {collapsed && <button onClick={onToggle} className="mx-auto mb-2 p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-white" aria-label="Expand sidebar"><PanelLeftOpen className="h-4 w-4" /></button>}
      <nav className="flex-1 px-3 py-1 space-y-0.5" aria-label="Main">
        {NAV.map((n) => {
          const active = n.to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(n.to)
          const Icon = n.icon
          return (
            <NavLink key={n.to} to={n.to} title={collapsed ? n.label : undefined}
              className={cn('flex items-center gap-2.5 h-9 rounded-[10px] text-[13px] transition-all duration-150', collapsed ? 'justify-center px-0' : 'px-3',
                active ? 'bg-white text-ink font-medium shadow-card border border-line' : 'text-ink-soft hover:text-ink hover:bg-white/70 border border-transparent')}>
              <Icon className={cn('h-[17px] w-[17px] shrink-0', active && 'text-brand')} />
              {!collapsed && <span className="flex-1 truncate">{n.label}</span>}
            </NavLink>
          )
        })}
      </nav>
      <div className="p-3">
        <div className={cn('card flex items-center gap-2.5 p-2.5', collapsed && 'justify-center')}>
          <div className="h-8 w-8 rounded-full bg-brand-tint text-brand-700 grid place-items-center text-[12px] font-semibold shrink-0" title={email ?? ''}>{(email || '?')[0].toUpperCase()}</div>
          {!collapsed && <div className="min-w-0 flex-1 text-[12px] truncate">{email}</div>}
          {!collapsed && <button onClick={logout} className="p-1.5 rounded-lg text-ink-muted hover:text-red-600 hover:bg-red-50" aria-label="Log out" title="Log out"><LogOut className="h-4 w-4" /></button>}
        </div>
      </div>
    </aside>
  )
}
