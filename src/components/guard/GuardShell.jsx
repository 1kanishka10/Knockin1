import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLanguage } from '../../context/languageHelpers.js'
import {
  ClipboardIcon,
  ClockIcon,
  MicNavIcon,
  RefreshIcon,
  SwapIcon,
  UsersIcon,
} from '../AppIcons.jsx'
import AppShell from '../AppShell.jsx'
import { formatShiftSummary } from './guardHelpers.js'

/**
 * Guard shell built on the unified AppShell so Secretary, Guard, and Resident
 * share the exact same calm top bar, side navigation panel, and language toggle.
 */
export default function GuardShell({
  user,
  shifts = [],
  onRefreshShift,
  activeNav = 'home',
  onSelectNav,
  children,
}) {
  const navigate = useNavigate()
  const { t } = useLanguage()
  const [infoOpen, setInfoOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [justRefreshed, setJustRefreshed] = useState(false)

  const isOnShift = Boolean(user?.isOnShift)
  const shiftSummary = formatShiftSummary(shifts, t)
  const activeGate = shifts.find((s) => s.isActive)?.gateName || shifts[0]?.gateName || ''

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setInfoOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  async function handleRefreshClick() {
    if (!onRefreshShift || refreshing) return
    setRefreshing(true)
    setJustRefreshed(false)
    try {
      await onRefreshShift()
      setJustRefreshed(true)
      setTimeout(() => setJustRefreshed(false), 1500)
    } finally {
      setRefreshing(false)
    }
  }

  function handleNav(target) {
    setInfoOpen(false)
    if (typeof onSelectNav === 'function') {
      onSelectNav(target)
      return
    }
    if (target === 'saved') {
      navigate('/guard/visitor')
    } else if (target === 'live') {
      navigate('/guard', { state: { view: 'live' } })
    } else if (target === 'swap') {
      navigate('/guard', { state: { view: 'swap' } })
    } else {
      navigate('/guard', { state: { view: 'home' } })
    }
  }

  const navItems = [
    { id: 'home', label: t('nav.guard.home'), icon: MicNavIcon },
    { id: 'saved', label: t('nav.guard.saved'), icon: UsersIcon },
    { id: 'live', label: t('nav.guard.live'), icon: ClipboardIcon },
    { id: 'swap', label: t('nav.guard.swap'), icon: SwapIcon },
  ]

  const headerRight = (
    <button
      type="button"
      onClick={() => setInfoOpen((prev) => !prev)}
      aria-label={t('nav.shiftDetails')}
      aria-expanded={infoOpen}
      className="shrink-0 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/18 active:scale-95 transition focus-ring"
    >
      <ClockIcon className="w-4 h-4" />
    </button>
  )

  const drawerOverlay = infoOpen ? (
    <>
      <button
        type="button"
        aria-label={t('nav.closeShiftDetails')}
        onClick={() => setInfoOpen(false)}
        className="absolute inset-0 z-20 bg-[#0B1F3A]/20 cursor-default"
      />
      <div
        role="dialog"
        aria-label={t('nav.shiftDetails')}
        className="absolute top-[62px] left-3.5 right-3.5 z-30 rounded-2xl border border-[#CFE0F0] bg-white p-4 shadow-lg text-[#0B1F3A] flex flex-col gap-2"
      >
        <div className="flex items-center justify-between gap-2">
          <strong className="text-sm font-bold truncate">{shiftSummary}</strong>
          <button
            type="button"
            onClick={handleRefreshClick}
            disabled={refreshing}
            aria-label={t('nav.refreshShiftStatus')}
            title={t('nav.refreshShiftStatus')}
            className="shrink-0 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#EBF3FA] border border-[#CFE0F0] text-[#0B1F3A] hover:bg-[#DCEBFA] active:scale-95 transition focus-ring disabled:opacity-60"
          >
            {justRefreshed ? (
              <span className="text-xs font-bold text-[#065F46]">✓</span>
            ) : (
              <RefreshIcon className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            )}
          </button>
        </div>

        {(user?.societyName || activeGate) && (
          <p className="text-xs font-medium text-[#475E7B] truncate">
            {user?.societyName}
            {user?.societyName && activeGate ? ' · ' : ''}
            {activeGate}
          </p>
        )}

        <p className="flex items-center gap-2 text-xs font-semibold">
          <span
            aria-hidden="true"
            className={`inline-block h-2 w-2 rounded-full shrink-0 ${
              isOnShift ? 'bg-[#10B981]' : 'bg-[#D97706]'
            }`}
          />
          <span className={isOnShift ? 'text-[#065F46]' : 'text-[#92400E]'}>
            {isOnShift ? t('gh.onShift') : t('gh.offShift')}
          </span>
        </p>
      </div>
    </>
  ) : null

  return (
    <AppShell
      user={user}
      subtitle={isOnShift ? t('gh.onShift') : t('gh.offShift')}
      subtitleDot={isOnShift ? 'green' : 'amber'}
      navItems={navItems}
      activeNav={activeNav}
      onSelectNav={handleNav}
      headerRight={headerRight}
      drawerOverlay={drawerOverlay}
      scrollable={false}
    >
      {children}
    </AppShell>
  )
}
