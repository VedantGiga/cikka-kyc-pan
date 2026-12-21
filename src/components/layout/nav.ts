import { LayoutDashboard, Mail, Store, type LucideIcon } from 'lucide-react'

export type NavItem = { to: string; label: string; icon: LucideIcon }
export const NAV: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/brands', label: 'Brands & Contacts', icon: Store },
  { to: '/templates', label: 'Email Templates', icon: Mail },
]
