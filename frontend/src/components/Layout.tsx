import { Menu, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAppStatus, type ConnectionState } from '../context/AppStatus'
import { LogoMark } from './Brand'
import { Disclaimer } from './Disclaimer'
import { cx } from '../lib/cx'
import { NAV_ITEMS, pageTitle } from '../lib/navigation'

function Logo() {
  return (
    <div className="flex items-center gap-3">
      <LogoMark className="size-9 shrink-0" />
      <div className="leading-tight">
        <p className="text-[15px] font-semibold tracking-[-0.01em] text-navy-950">Hearing Assistant</p>
        <p className="text-xs text-navy-500">Hearing analytics, explained</p>
      </div>
    </div>
  )
}

const STATUS_STYLES: Record<ConnectionState, { label: string; dot: string; text: string }> = {
  checking: { label: 'Checking API…', dot: 'bg-navy-400', text: 'text-navy-600' },
  connected: { label: 'API connected', dot: 'bg-teal', text: 'text-teal-ink' },
  degraded: { label: 'API degraded', dot: 'bg-amber-500', text: 'text-amber-800' },
  offline: { label: 'API offline', dot: 'bg-red-500', text: 'text-red-700' },
}

export function ConnectionStatus({ compact = false }: { compact?: boolean }) {
  const { connection, health } = useAppStatus()
  const style = STATUS_STYLES[connection]
  const tooltip = connection === 'degraded' && health ? health.problems.join('\n') : undefined
  return (
    <span
      role="status"
      title={tooltip}
      className={cx(
        'inline-flex items-center gap-2 text-xs font-medium',
        compact ? 'rounded-full border border-line bg-white px-2.5 py-1' : '',
        style.text,
      )}
    >
      <span className="relative flex size-2" aria-hidden>
        {connection === 'connected' && (
          <span className="absolute inline-flex size-full rounded-full bg-teal opacity-40 motion-safe:animate-ping [animation-duration:2.5s]" />
        )}
        <span className={cx('relative inline-flex size-2 rounded-full', style.dot)} />
      </span>
      {style.label}
    </span>
  )
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Main" className="flex h-full flex-col">
      <div className="px-5 pt-6 pb-7">
        <Logo />
      </div>
      <ul className="flex-1 space-y-0.5 overflow-y-auto px-3">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={to === '/'}
              onClick={onNavigate}
              className={({ isActive }) =>
                cx(
                  'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive ? 'bg-brand text-white shadow-sm' : 'text-navy-700 hover:bg-canvas hover:text-navy-950',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={cx('size-[18px]', isActive ? 'text-teal' : 'text-navy-500 group-hover:text-navy-700')}
                    aria-hidden
                  />
                  {label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="m-3 space-y-2.5 rounded-lg border border-line bg-canvas/70 p-3.5">
        <p className="inline-flex items-center rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-navy-600 uppercase ring-1 ring-line ring-inset">
          Educational prototype
        </p>
        <ConnectionStatus />
        <p className="text-xs leading-relaxed text-navy-500">Not for diagnosis, screening or hearing-aid fitting.</p>
      </div>
    </nav>
  )
}

export function Layout() {
  const { pathname } = useLocation()
  const { metadata } = useAppStatus()
  const [menuOpen, setMenuOpen] = useState(false)
  const title = pageTitle(pathname)

  useEffect(() => {
    document.title = `${title} · Hearing Assistant`
  }, [title])

  // Start each page at the top (query-string changes, e.g. ?row=, keep the scroll position).
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  // Mobile drawer behaves as a modal dialog: focus moves in, Tab stays inside, Escape closes it,
  // and focus returns to the menu button afterwards.
  const drawerRef = useRef<HTMLDivElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!menuOpen) return
    const drawer = drawerRef.current
    const focusable = () => (drawer ? [...drawer.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')] : [])
    focusable()[0]?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false)
        return
      }
      if (e.key !== 'Tab') return
      const items = focusable()
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    const trigger = menuButtonRef.current
    return () => {
      window.removeEventListener('keydown', onKey)
      trigger?.focus()
    }
  }, [menuOpen])

  return (
    <div className="min-h-full lg:pl-[250px]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-[250px] border-r border-line bg-white lg:block">
        <Sidebar />
      </aside>

      {/* Mobile drawer */}
      {menuOpen && (
        <div
          ref={drawerRef}
          className="fixed inset-0 z-40 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
        >
          {/* Backdrop: pointer convenience only; keyboard users have Escape and the close button. */}
          <div aria-hidden className="absolute inset-0 bg-navy-950/30" onClick={() => setMenuOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[280px] max-w-[85vw] bg-white shadow-raised">
            <button
              aria-label="Close menu"
              onClick={() => setMenuOpen(false)}
              className="absolute top-6 right-3 rounded-md p-2 text-navy-600 hover:bg-canvas"
            >
              <X className="size-5" />
            </button>
            <Sidebar onNavigate={() => setMenuOpen(false)} />
          </aside>
        </div>
      )}

      <header className="sticky top-0 z-30 border-b border-line bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1280px] items-center gap-3 px-4 sm:px-6 lg:px-10">
          <button
            ref={menuButtonRef}
            aria-label="Open menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
            className="-ml-1.5 rounded-md p-2 text-navy-700 hover:bg-canvas lg:hidden"
          >
            <Menu className="size-5" />
          </button>
          <LogoMark className="size-7 lg:hidden" />
          <p className="min-w-0 flex-1 truncate text-sm text-navy-500">
            <span className="hidden sm:inline">Hearing Assistant</span>
            <span className="mx-2 hidden text-navy-400 sm:inline" aria-hidden>
              /
            </span>
            <span className="font-semibold text-navy-950">{title}</span>
          </p>
          <ConnectionStatus compact />
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-[1280px] px-4 py-6 focus:outline-none sm:px-6 lg:px-10 lg:py-9"
      >
        <div className="mb-7">
          <Disclaimer rmse={metadata?.primary_performance.RMSE_mean} />
        </div>
        <Outlet />
      </main>
    </div>
  )
}
