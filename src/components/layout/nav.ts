import { Activity, AlertTriangle, FileDown, FileUp, Layers, LayoutDashboard, ListChecks, Settings, Users, type LucideIcon } from 'lucide-react'
import type { Role } from '../../api/types'
import { SLOTS } from '../../lib/time'

export type NavItem = { to: string; label: string; icon: LucideIcon; min?: Role; children?: { to: string; label: string; hint: string }[] }
export const NAV: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/batches', label: 'Batches', icon: Layers, children: SLOTS.map((s) => ({ to: `/batches?slot=${s.slot}`, label: s.label, hint: s.window })) },
  { to: '/submissions', label: 'Submissions', icon: ListChecks },
  { to: '/action-required', label: 'Action Required', icon: AlertTriangle },
  { to: '/traces', label: 'TRACES Uploads', icon: FileUp },
  { to: '/exports', label: 'Exports', icon: FileDown },
  { to: '/audit', label: 'Audit Log', icon: Activity },
  { to: '/team', label: 'Team', icon: Users, min: 'KYC_ADMIN' },
  { to: '/settings', label: 'Settings', icon: Settings },
]
