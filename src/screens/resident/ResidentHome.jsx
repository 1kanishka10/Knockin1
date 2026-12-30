import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { BellIcon, ClipboardIcon, PhoneIcon, RefreshIcon } from '../../components/AppIcons.jsx'
import AppShell from '../../components/AppShell.jsx'
import VisitorPhoto from '../../components/VisitorPhoto.jsx'
import { useAuth } from '../../context/authHelpers.js'
import { useLanguage } from '../../context/languageHelpers.js'
import {
  getOnShiftGuards,
  listVisits,
  isIosDevice,
  isStandaloneMode,
  subscribeDeviceToPush,
  subscribeToVisits,
} from '../../services/index.js'
import {
  checkPushState,
  formatHouseStatus,
  formatRelativeTime,
  getGateStatusBadgeClass,
  getHouseStatusBadgeClass,
} from '../../utils/residentFormat.js'

const PAGE_SIZE = 50

export default function ResidentHome() {
  const location = useLocation()
  const { user } = useAuth()
  const { lang, t, trErr } = useLanguage()

  const userSocietyId = user?.societyId || null
  const userHouseId = user?.houseId || null
  const hasAccountContext = Boolean(userSocietyId && userHouseId)

  const [activeNav, setActiveNav] = useState(() => {
    const requested = location.state?.tab
    if (requested === 'guard' || requested === 'alerts' || requested === 'visits') {
      return requested
    }
    return 'visits'
  })

  useEffect(() => {
    const requested = location.state?.tab
    if (requested !== 'guard' && requested !== 'alerts' && requested !== 'visits') {
      return undefined
    }
    const timer = setTimeout(() => setActiveNav(requested), 0)
    return () => clearTimeout(timer)
  }, [location.state])
  const [visits, setVisits] = useState([])
  const [hasMore, setHasMore] = useState(false)
  const [nextOffset, setNextOffset] = useState(0)
  const [loading, setLoading] = useState(hasAccountContext)
  const [refreshing, setRefreshing] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState(null)
  const [filter, setFilter] = useState('all')

  const [guards, setGuards] = useState([])
  const [guardsError, setGuardsError] = useState(false)
  const [guardsLoading, setGuardsLoading] = useState(Boolean(userSocietyId))

  const [pushState, setPushState] = useState({
    supported: true,
    permission: 'default',
    hasSubscription: false,
    checked: false,
  })
  const [pushBusy, setPushBusy] = useState(false)
  const [pushStatus, setPushStatus] = useState(null)
  const [pushError, setPushError] = useState(null)

  const refreshPushState = useCallback(async () => {
    const state = await checkPushState()
    setPushState({ ...state, checked: true })
  }, [])

  useEffect(() => {
    let active = true
    checkPushState().then((state) => {
      if (active) setPushState({ ...state, checked: true })
    })

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        refreshPushState()
      }
    }
    window.addEventListener('focus', onFocusOrVisible)
    document.addEventListener('visibilitychange', onFocusOrVisible)
    return () => {
      active = false
      window.removeEventListener('focus', onFocusOrVisible)
      document.removeEventListener('visibilitychange', onFocusOrVisible)
    }
  }, [refreshPushState])

  const loadVisits = useCallback(
    async ({ mode = 'initial', offset = 0 } = {}) => {
      if (!userSocietyId || !userHouseId) {
        setLoading(false)
        setRefreshing(false)
        setLoadingMore(false)
        return
      }
      if (mode === 'initial') setLoading(true)
      if (mode === 'refresh') setRefreshing(true)
      if (mode === 'more') setLoadingMore(true)

      try {
        const result = await listVisits({
          societyId: userSocietyId,
          houseId: userHouseId,
          includeGeneral: true,
          limit: PAGE_SIZE,
          offset,
        })
        const rows = result.visits || []
        if (mode === 'more') {
          setVisits((prev) => {
            const seen = new Set(prev.map((v) => v.id))
            const merged = [...prev]
            for (const row of rows) {
              if (!seen.has(row.id)) merged.push(row)
            }
            return merged
          })
        } else {
          setVisits(rows)
        }
        setHasMore(Boolean(result.hasMore))
        setNextOffset(result.nextOffset ?? offset + rows.length)
        setError(null)
      } catch (err) {
        setError({ raw: err?.message, fallback: 'rh.errLoad' })
      } finally {
        if (mode === 'initial') setLoading(false)
        if (mode === 'refresh') setRefreshing(false)
        if (mode === 'more') setLoadingMore(false)
      }
    },
    [userSocietyId, userHouseId],
  )

  const loadGuards = useCallback(async () => {
    if (!userSocietyId) {
      setGuardsLoading(false)
      return
    }
    setGuardsLoading(true)
    try {
      const { guards: rows } = await getOnShiftGuards({ societyId: userSocietyId })
      setGuards(rows || [])
      setGuardsError(false)
    } catch {
      setGuards([])
      setGuardsError(true)
    } finally {
      setGuardsLoading(false)
    }
  }, [userSocietyId])

  useEffect(() => {
    if (!hasAccountContext) {
      return undefined
    }

    let cancelled = false
    listVisits({
      societyId: userSocietyId,
      houseId: userHouseId,
      includeGeneral: true,
      limit: PAGE_SIZE,
      offset: 0,
    })
      .then((result) => {
        if (cancelled) return
        const rows = result.visits || []
        setVisits(rows)
        setHasMore(Boolean(result.hasMore))
        setNextOffset(result.nextOffset ?? rows.length)
        setError(null)
      })
      .catch((err) => {
        if (!cancelled) {
          setError({ raw: err?.message, fallback: 'rh.errLoad' })
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    const subscription = subscribeToVisits({
      societyId: userSocietyId,
      onChange: () => {
        if (!cancelled) {
          loadVisits({ mode: 'silent', offset: 0 })
        }
      },
    })

    return () => {
      cancelled = true
      subscription.unsubscribe()
    }
  }, [hasAccountContext, userSocietyId, userHouseId, loadVisits])

  useEffect(() => {
    if (!userSocietyId) return undefined
    let cancelled = false
    getOnShiftGuards({ societyId: userSocietyId })
      .then(({ guards: rows }) => {
        if (!cancelled) {
          setGuards(rows || [])
          setGuardsError(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setGuards([])
          setGuardsError(true)
        }
      })
      .finally(() => {
        if (!cancelled) setGuardsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [userSocietyId])

  async function handleEnableNotifications() {
    if (!user?.id) return
    setPushBusy(true)
    setPushError(null)
    setPushStatus(null)
    try {
      await subscribeDeviceToPush({ userId: user.id })
      await refreshPushState()
      setPushStatus('rh.pushEnabled')
    } catch (err) {
      await refreshPushState()
      setPushError({ raw: err?.message, fallback: 'rh.errPush' })
    } finally {
      setPushBusy(false)
    }
  }

  const pendingCount = useMemo(() => {
    return visits.filter((v) => {
      if (v.visitType === 'general') return false
      const myHouse = (v.houses || []).find((h) => h.houseId === userHouseId)
      return myHouse?.status === 'pending' && v.gateStatus === 'waiting'
    }).length
  }, [visits, userHouseId])

  const filteredVisits = useMemo(() => {
    const matches = visits.filter((v) => {
      const isGeneral = v.visitType === 'general'
      const myHouse = (v.houses || []).find((h) => h.houseId === userHouseId)
      const isPending = !isGeneral && myHouse?.status === 'pending' && v.gateStatus === 'waiting'

      if (filter === 'pending') return isPending
      if (filter === 'history') return !isPending
      return true
    })

    if (filter === 'all') {
      return [...matches].sort((a, b) => {
        const aHouse = (a.houses || []).find((h) => h.houseId === userHouseId)
        const bHouse = (b.houses || []).find((h) => h.houseId === userHouseId)
        const aPending =
          a.visitType !== 'general' && aHouse?.status === 'pending' && a.gateStatus === 'waiting'
        const bPending =
          b.visitType !== 'general' && bHouse?.status === 'pending' && b.gateStatus === 'waiting'
        if (aPending !== bPending) return aPending ? -1 : 1
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      })
    }
    return matches
  }, [visits, filter, userHouseId])

  const alertsHealthy =
    pushState.supported && pushState.permission === 'granted' && pushState.hasSubscription

  const navItems = [
    { id: 'visits', label: t('nav.res.visits'), icon: ClipboardIcon, badge: pendingCount },
    { id: 'guard', label: t('nav.res.callGuard'), icon: PhoneIcon },
    { id: 'alerts', label: t('nav.res.alerts'), icon: BellIcon },
  ]

  const subtitleParts = []
  if (user?.flatLabel) subtitleParts.push(`${t('common.flat')} ${user.flatLabel}`)
  if (user?.societyName) subtitleParts.push(user.societyName)
  const subtitle = subtitleParts.join(' · ') || t('role.resident')

  const renderAlertsCard = () => (
    <section className="rounded-2xl bg-white border border-[#CFE0F0] p-4 shadow-xs flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-[#0B1F3A]">{t('rh.alertsTitle')}</h3>
          <p className="mt-0.5 text-xs text-[#475E7B] leading-relaxed">
            {alertsHealthy ? t('rh.alertsCompactOn') : t('rh.alertsCompactOff')}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
            alertsHealthy
              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
              : pushState.permission === 'denied' || !pushState.supported
                ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
          }`}
        >
          {t(`perm.${pushState.permission}`)}
        </span>
      </div>

      {!pushState.supported ? (
        <p className="rounded-xl bg-[#F8FBFE] border border-[#EBF3FA] px-3 py-2 text-xs text-[#475E7B]">
          {isIosDevice() && !isStandaloneMode()
            ? t('rh.pushIosInstallHint')
            : t('rh.pushUnsupported')}
        </p>
      ) : pushState.permission === 'denied' ? (
        <p className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-medium text-[#991B1B]">
          {t('rh.pushBlockedHint')}
        </p>
      ) : (
        <>
          {pushState.permission === 'granted' && !pushState.hasSubscription && (
            <p className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 text-xs font-medium text-[#92400E]">
              {t('rh.pushMissingSub')}
            </p>
          )}
          <button
            type="button"
            onClick={handleEnableNotifications}
            disabled={pushBusy}
            aria-label={alertsHealthy ? t('rh.refreshSub') : t('rh.enableNotifications')}
            title={alertsHealthy ? t('rh.refreshSub') : t('rh.enableNotifications')}
            className={
              alertsHealthy
                ? 'self-end inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#0C6BA3] border border-[#0C6BA3] text-white hover:bg-[#095885] transition focus-ring disabled:opacity-50'
                : 'min-h-10 w-full rounded-xl bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#153055] transition focus-ring disabled:opacity-50'
            }
          >
            {alertsHealthy ? (
              <RefreshIcon className={`w-4 h-4 ${pushBusy ? 'animate-spin' : ''}`} />
            ) : pushBusy ? (
              t('rh.enabling')
            ) : (
              t('rh.enableNotifications')
            )}
          </button>
        </>
      )}

      {pushStatus && (
        <p
          role="status"
          aria-live="polite"
          className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-2 text-xs font-medium text-[#065F46]"
        >
          {t(pushStatus)}
        </p>
      )}
      {pushError && (
        <p
          role="alert"
          className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-medium text-[#991B1B]"
        >
          {trErr(pushError.raw, pushError.fallback)}
        </p>
      )}
    </section>
  )

  const renderGuardsCard = () => (
    <section className="rounded-2xl bg-white border border-[#CFE0F0] p-4 shadow-xs flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-[#0B1F3A]">{t('rh.callGuardTitle')}</h3>
          <p className="mt-0.5 text-xs text-[#475E7B] leading-relaxed">
            {t('rh.callGuardSubtitle')}
          </p>
        </div>
        {guardsError && (
          <button
            type="button"
            onClick={loadGuards}
            className="text-xs font-semibold text-[#0C6BA3] hover:underline"
          >
            {t('common.retry')}
          </button>
        )}
      </div>

      {guardsLoading ? (
        <p className="text-xs text-[#475E7B]">{t('common.loading')}</p>
      ) : guardsError ? (
        <p role="alert" className="text-xs font-medium text-[#991B1B]">
          {t('rh.errGuardLoad')}
        </p>
      ) : guards.length === 0 ? (
        <p className="text-xs text-[#475E7B]">{t('vr.noGuard')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {guards.map((guard) => (
            <li key={guard.guardUserId}>
              {guard.phone ? (
                <a
                  href={`tel:${guard.phone}`}
                  className="flex min-h-12 items-center gap-3 rounded-xl bg-[#EBF3FA] border border-[#CFE0F0] px-3 py-2.5 hover:bg-[#DCEBFA] active:scale-[0.99] transition focus-ring"
                >
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0B1F3A] text-white">
                    <PhoneIcon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1 leading-tight">
                    <p className="text-sm font-semibold text-[#0B1F3A] truncate">{guard.name}</p>
                    <p className="text-xs text-[#475E7B] truncate mt-0.5">
                      {guard.gateName} ·{' '}
                      <span className="font-medium text-[#0B1F3A] tabular-nums">{guard.phone}</span>
                    </p>
                  </div>
                </a>
              ) : (
                <span className="block rounded-xl bg-[#F8FBFE] border border-[#EBF3FA] px-3 py-2.5 text-xs text-[#475E7B]">
                  {guard.name} ({guard.gateName}) — {t('common.phoneUnavailable')}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )

  return (
    <AppShell
      user={user}
      subtitle={subtitle}
      navItems={navItems}
      activeNav={activeNav}
      onSelectNav={(id) => setActiveNav(id)}
    >
      <div className="p-4 pb-8 flex flex-col gap-4">
        {activeNav === 'guard' && (
          <>
            <h2 className="text-lg font-bold tracking-tight text-[#0B1F3A]">
              {t('nav.res.callGuard')}
            </h2>
            {renderGuardsCard()}
          </>
        )}

        {activeNav === 'alerts' && (
          <>
            <h2 className="text-lg font-bold tracking-tight text-[#0B1F3A]">
              {t('nav.res.alerts')}
            </h2>
            {renderAlertsCard()}
          </>
        )}

        {activeNav === 'visits' && (
          <>
            {/* Section Heading */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-lg font-bold tracking-tight text-[#0B1F3A]">
                  {t('rh.title')}
                </h2>
                <p className="text-xs text-[#475E7B] mt-0.5 leading-relaxed">
                  {t('rh.subtitle')}
                </p>
              </div>
              {hasAccountContext && (
                <button
                  type="button"
                  onClick={() => {
                    loadVisits({ mode: 'refresh', offset: 0 })
                    loadGuards()
                    refreshPushState()
                  }}
                  disabled={refreshing}
                  aria-label={t('common.refresh')}
                  title={t('common.refresh')}
                  className="shrink-0 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#0C6BA3] border border-[#0C6BA3] text-white hover:bg-[#095885] active:scale-95 transition focus-ring disabled:opacity-50"
                >
                  <RefreshIcon className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                </button>
              )}
            </div>

            {/* Subtle inline alerts prompt only if not yet enabled */}
            {pushState.checked && !alertsHealthy && renderAlertsCard()}

            {/* Visits Card */}
            <section className="rounded-2xl bg-white border border-[#CFE0F0] p-4 shadow-xs flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#475E7B]">
                  {t('rh.requestsWindow')}
                </span>
                {pendingCount > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-0.5 text-[11px] font-semibold text-[#92400E] tabular-nums">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#D97706]" aria-hidden="true" />
                    {pendingCount} {t('status.pending')}
                  </span>
                )}
              </div>

              {hasAccountContext && (
                <div
                  role="tablist"
                  aria-label={t('rh.requestsTitle')}
                  className="grid grid-cols-3 gap-1 rounded-xl bg-[#EBF3FA] p-1 border border-[#CFE0F0]"
                >
                  {[
                    { key: 'all', label: t('rh.filterAll') },
                    {
                      key: 'pending',
                      label:
                        pendingCount > 0
                          ? `${t('rh.filterPending')} (${pendingCount})`
                          : t('rh.filterPending'),
                    },
                    { key: 'history', label: t('rh.filterHistory') },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      role="tab"
                      type="button"
                      aria-selected={filter === tab.key}
                      onClick={() => setFilter(tab.key)}
                      className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition focus-ring ${
                        filter === tab.key
                          ? 'bg-[#0B1F3A] text-white shadow-xs'
                          : 'text-[#475E7B] hover:text-[#0B1F3A]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}

              {!hasAccountContext && (
                <p
                  role="alert"
                  className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3 py-3 text-xs font-medium text-[#92400E]"
                >
                  {t('rh.errMissingHouse')}
                </p>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2.5 flex items-center justify-between gap-2"
                >
                  <p className="text-xs font-medium text-[#991B1B]">
                    {trErr(error.raw, error.fallback)}
                  </p>
                  <button
                    type="button"
                    onClick={() => loadVisits({ mode: 'refresh', offset: 0 })}
                    className="shrink-0 rounded-lg bg-[#B91C1C] px-2.5 py-1 text-xs font-semibold text-white"
                  >
                    {t('common.retry')}
                  </button>
                </div>
              )}

              {hasAccountContext && loading ? (
                <p className="rounded-xl bg-[#F8FBFE] border border-[#EBF3FA] px-3 py-6 text-xs font-medium text-[#475E7B] text-center">
                  {t('rh.loading')}
                </p>
              ) : hasAccountContext && filteredVisits.length === 0 ? (
                <p className="rounded-xl bg-[#F8FBFE] border border-[#EBF3FA] px-3 py-6 text-xs font-medium text-[#475E7B] text-center">
                  {filter === 'pending'
                    ? t('rh.emptyPending')
                    : filter === 'history'
                      ? t('rh.emptyHistory')
                      : t('rh.empty')}
                </p>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {filteredVisits.map((visit) => {
                    const isGeneral = visit.visitType === 'general'
                    const myHouse = (visit.houses || []).find((h) => h.houseId === userHouseId)
                    const isActionable =
                      !isGeneral && myHouse?.status === 'pending' && visit.gateStatus === 'waiting'

                    return (
                      <li key={visit.id}>
                        <Link
                          to={`/resident/visit/${visit.id}`}
                          className={`block rounded-xl border p-3 transition active:scale-[0.99] focus-ring ${
                            isActionable
                              ? 'bg-[#FFFDF5] border-[#FDE68A] border-l-4 border-l-[#D97706]'
                              : 'bg-[#F8FBFE] border-[#CFE0F0] hover:bg-[#EBF3FA]/70'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <VisitorPhoto
                              path={visit.visitorPhotoPath}
                              alt={visit.visitorName}
                              className="w-12 h-12 rounded-xl object-cover border border-[#CFE0F0] shrink-0"
                            />

                            <div className="flex-1 min-w-0 flex flex-col gap-1">
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-sm font-bold text-[#0B1F3A] leading-snug truncate">
                                  {visit.visitorName}
                                </p>
                                <span className="shrink-0 text-[11px] font-medium text-[#475E7B] tabular-nums">
                                  {formatRelativeTime(visit.createdAt, lang)}
                                </span>
                              </div>

                              <p className="text-xs text-[#475E7B] truncate">
                                {visit.purpose}
                                {visit.company ? ` · ${visit.company}` : ''}
                                {visit.vehicleNumber ? ` · ${visit.vehicleNumber}` : ''}
                              </p>

                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                {isGeneral ? (
                                  <span className="inline-flex items-center rounded-full bg-[#EEF2FF] border border-[#C7D2FE] px-2 py-0.5 text-[10px] font-semibold text-[#3730A3]">
                                    {t('rh.generalVisitor')}
                                  </span>
                                ) : (
                                  <span
                                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${getHouseStatusBadgeClass(myHouse?.status)}`}
                                  >
                                    {formatHouseStatus(myHouse?.status, t)}
                                  </span>
                                )}

                                <span
                                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${getGateStatusBadgeClass(visit.gateStatus)}`}
                                >
                                  {t(`status.${visit.gateStatus}`)}
                                </span>
                              </div>
                            </div>
                          </div>

                          {isActionable && (
                            <div className="mt-2.5 flex items-center justify-center rounded-lg bg-[#0B1F3A] px-3 py-2 text-xs font-semibold text-white">
                              {t('rh.viewRespond')}
                            </div>
                          )}
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              )}

              {hasAccountContext && hasMore && (
                <button
                  type="button"
                  onClick={() => loadVisits({ mode: 'more', offset: nextOffset })}
                  disabled={loadingMore}
                  className="min-h-10 w-full rounded-xl bg-[#EBF3FA] border border-[#CFE0F0] px-4 py-2 text-xs font-semibold text-[#0B1F3A] hover:bg-[#DCEBFA] transition focus-ring disabled:opacity-50"
                >
                  {loadingMore ? t('rh.loadingMore') : t('rh.loadMore')}
                </button>
              )}
            </section>

            {/* Quick On-Shift Guard card */}
            {renderGuardsCard()}
          </>
        )}
      </div>
    </AppShell>
  )
}
