import {
  AudioLines,
  BookOpen,
  BrainCircuit,
  Database,
  Ear,
  LayoutDashboard,
  Volume2,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/audiogram', label: 'Audiogram', icon: AudioLines },
  { to: '/speech-discrimination', label: 'Speech Analysis', icon: Ear },
  { to: '/dataset', label: 'Dataset Explorer', icon: Database },
  { to: '/model', label: 'Model Insights', icon: BrainCircuit },
  { to: '/hearing-aids', label: 'Hearing Aids', icon: Volume2 },
  { to: '/about', label: 'About', icon: BookOpen },
]

/** Label of the nav item that matches a pathname (used for the header and document title). */
export function pageTitle(pathname: string): string {
  const match = NAV_ITEMS.find((item) => (item.to === '/' ? pathname === '/' : pathname.startsWith(item.to)))
  return match?.label ?? 'Not found'
}
