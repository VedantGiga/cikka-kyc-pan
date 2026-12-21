import { LayoutDashboard, Mail, Store, UserSearch, type LucideIcon } from 'lucide-react'

export type NavItem = { to: string; label: string; icon: LucideIcon }
export const NAV: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/brands', label: 'Brands & Contacts', icon: Store },
  { to: '/founders', label: 'Founders', icon: UserSearch },
  { to: '/templates', label: 'Email Templates', icon: Mail },
]
