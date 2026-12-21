import { useState } from 'react'
import { Outlet } from 'react-router-dom'
import { Sidebar } from './Sidebar'

export function AppLayout() {
  const [collapsed, setCollapsed] = useState(() => window.innerWidth < 1180)
  return (
    <div className="flex min-h-screen min-w-[1024px]">
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
      <div className="flex-1 min-w-0 p-3 pl-0">
        <div className="bg-white/60 min-h-[calc(100vh-24px)] rounded-[20px] border border-line/70">
          <main className="px-7 pt-5 pb-8"><Outlet /></main>
        </div>
      </div>
    </div>
  )
}
