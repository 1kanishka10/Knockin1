import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { CalendarIcon, ClockIcon, KeyIcon, RefreshIcon, UsersIcon } from '../../components/AppIcons.jsx'
import AppShell from '../../components/AppShell.jsx'
import ShareSocietyCode from '../../components/ShareSocietyCode.jsx'
import { useAuth } from '../../context/authHelpers.js'
import { useLanguage } from '../../context/languageHelpers.js'
import {
  appointGuard,
  getSocietyShiftConfig,
  listApprovedMembers,
  listGuardShiftRequests,
  listGuardShifts,
  removeGuardShift,
  setSocietyShiftCount,
} from '../../services/index.js'

const THREE_SHIFT_OPTIONS = [
  { value: 'morning', labelKey: 'shift.morning' },
  { value: 'evening', labelKey: 'shift.evening' },
  { value: 'night', labelKey: 'shift.night3' },
  { value: 'custom', labelKey: 'shift.custom' },
]

const TWO_SHIFT_OPTIONS = [
  { value: 'day', labelKey: 'shift.day' },
  { value: 'night', labelKey: 'shift.night2' },
  { value: 'custom', labelKey: 'shift.custom' },
]

const INPUT_CLASS =
  'min-h-10 w-full rounded-xl border border-[#CFE0F0] bg-[#F8FBFE] px-3 py-2 text-sm font-medium text-[#0B1F3A] focus:border-[#0C6BA3] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0C6BA3]/15 disabled:opacity-60 transition'

function formatShiftTime(shift) {
  if (shift.shiftStartTime && shift.shiftEndTime) {
    return `${shift.shiftStartTime} – ${shift.shiftEndTime} IST`
  }
  if (shift.shiftStart && shift.shiftEnd) {
    return `${shift.shiftStart} – ${shift.shiftEnd}`
  }
  return '—'
}

export default function GuardShifts() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user } = useAuth()
  const { t, trErr } = useLanguage()
  const societyId = user?.societyId
  const [activeView, setActiveView] = useState(() => {
    const requested = location.state?.view
    if (requested === 'assigned' || requested === 'code') return requested
    return 'appoint'
  })

  useEffect(() => {
    const requested = location.state?.view
    if (requested === 'assigned' || requested === 'appoint' || requested === 'code') {
      const timer = setTimeout(() => setActiveView(requested), 0)
      return () => clearTimeout(timer)
    }
    return undefined
  }, [location.state])
  const [members, setMembers] = useState([])
  const [shifts, setShifts] = useState([])
  const [shiftRequests, setShiftRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [removingId, setRemovingId] = useState(null)
  const [confirmRemoveId, setConfirmRemoveId] = useState(null)
  const [error, setError] = useState(null)
  const [feedback, setFeedback] = useState(null)

  const [selectedUserId, setSelectedUserId] = useState('')
  const [shiftsPerDay, setShiftsPerDay] = useState(3)
  const [savingShiftMode, setSavingShiftMode] = useState(false)
  const [shiftSlot, setShiftSlot] = useState('morning')
  const [customStart, setCustomStart] = useState('09:00')
  const [customEnd, setCustomEnd] = useState('17:00')
  const [gateName, setGateName] = useState('Main Gate')

  const shiftOptions = shiftsPerDay === 2 ? TWO_SHIFT_OPTIONS : THREE_SHIFT_OPTIONS
  const effectiveShiftSlot = shiftOptions.some((opt) => opt.value === shiftSlot)
    ? shiftSlot
    : shiftOptions[0].value

  const loadData = useCallback(async () => {
    if (!societyId) return
    setLoading(true)
    setError(null)
    try {
      const [membersRes, shiftsRes, requestsRes, configRes] = await Promise.all([
        listApprovedMembers({ societyId }),
        listGuardShifts({ societyId }),
        listGuardShiftRequests({ societyId }).catch(() => ({ requests: [] })),
        getSocietyShiftConfig({ societyId }).catch(() => ({ shiftsPerDay: 3 })),
      ])
      setMembers(membersRes.members)
      setShifts(shiftsRes.shifts)
      setShiftRequests(requestsRes.requests || [])
      setShiftsPerDay(configRes.shiftsPerDay === 2 ? 2 : 3)
      setSelectedUserId((current) => current || membersRes.members[0]?.userId || '')
    } catch (err) {
      setError({ raw: err?.message, fallback: 'secShift.errLoad' })
    } finally {
      setLoading(false)
    }
  }, [societyId])

  useEffect(() => {
    if (!societyId) return
    let cancelled = false
    Promise.all([
      listApprovedMembers({ societyId }),
      listGuardShifts({ societyId }),
      listGuardShiftRequests({ societyId }).catch(() => ({ requests: [] })),
      getSocietyShiftConfig({ societyId }).catch(() => ({ shiftsPerDay: 3 })),
    ])
      .then(([membersRes, shiftsRes, requestsRes, configRes]) => {
        if (!cancelled) {
          setMembers(membersRes.members)
          setShifts(shiftsRes.shifts)
          setShiftRequests(requestsRes.requests || [])
          setShiftsPerDay(configRes.shiftsPerDay === 2 ? 2 : 3)
          setSelectedUserId((current) => current || membersRes.members[0]?.userId || '')
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError({ raw: err?.message, fallback: 'secShift.errLoad' })
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [societyId])

  async function handleShiftModeChange(nextCount) {
    if (!societyId || nextCount === shiftsPerDay) return
    setSavingShiftMode(true)
    setError(null)
    setFeedback(null)
    try {
      const updated = await setSocietyShiftCount({ societyId, shiftsPerDay: nextCount })
      setShiftsPerDay(updated.shiftsPerDay)
      setShiftSlot((prev) =>
        prev === 'custom' ? 'custom' : updated.shiftsPerDay === 2 ? 'day' : 'morning',
      )
      setFeedback(updated.shiftsPerDay === 2 ? 'secShift.mode2Saved' : 'secShift.mode3Saved')
    } catch (err) {
      setError({ raw: err?.message, fallback: 'secShift.errMode' })
    } finally {
      setSavingShiftMode(false)
    }
  }

  async function handleAppoint(event) {
    event.preventDefault()
    if (!societyId) return
    setError(null)
    setFeedback(null)

    if (effectiveShiftSlot === 'custom' && (!customStart || !customEnd || customStart === customEnd)) {
      setError({ fallback: 'secShift.errCustomTime' })
      return
    }

    setSubmitting(true)
    try {
      await appointGuard({
        societyId,
        userId: selectedUserId,
        shift: effectiveShiftSlot,
        gateName,
        shiftStartTime: effectiveShiftSlot === 'custom' ? customStart : null,
        shiftEndTime: effectiveShiftSlot === 'custom' ? customEnd : null,
      })
      setFeedback('secShift.appointed')
      await loadData()
    } catch (err) {
      setError({ raw: err?.message, fallback: 'secShift.errAppoint' })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleRemove(shiftId) {
    setRemovingId(shiftId)
    setError(null)
    setFeedback(null)
    try {
      await removeGuardShift({ shiftId })
      setConfirmRemoveId(null)
      setFeedback('secShift.removed')
      await loadData()
    } catch (err) {
      setError({ raw: err?.message, fallback: 'secShift.errRemove' })
      setConfirmRemoveId(null)
    } finally {
      setRemovingId(null)
    }
  }

  const navItems = [
    { id: 'requests', label: t('nav.sec.joinRequests'), icon: UsersIcon },
    { id: 'appoint', label: t('nav.sec.appointGuard'), icon: CalendarIcon },
    { id: 'assigned', label: t('nav.sec.guardShifts'), icon: ClockIcon },
    { id: 'code', label: t('nav.sec.societyCode'), icon: KeyIcon },
  ]

  function handleSelectNav(id) {
    if (id === 'requests') {
      navigate('/secretary/join-requests')
      return
    }
    setActiveView(id)
  }

  const subtitle = user?.societyName
    ? `${t('role.secretary')} · ${user.societyName}`
    : t('role.secretary')

  return (
    <AppShell
      user={user}
      subtitle={subtitle}
      navItems={navItems}
      activeNav={activeView}
      onSelectNav={handleSelectNav}
    >
      <div className="p-4 pb-8 flex flex-col gap-3.5">
        {activeView === 'code' ? (
          <>
            <h2 className="text-lg font-bold tracking-tight text-[#0B1F3A]">
              {t('nav.sec.societyCode')}
            </h2>
            <ShareSocietyCode
              societyId={societyId}
              societyName={user?.societyName}
              societyCode={user?.societyCode}
              allowRegenerate
            />
          </>
        ) : activeView === 'assigned' ? (
          <>
            {/* Guard Shifts Header Row */}
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-lg font-bold tracking-tight text-[#0B1F3A]">
                  {t('nav.sec.guardShifts')}
                </h2>
                <p className="text-xs text-[#475E7B]">{t('secShift.subtitle')}</p>
              </div>
              <button
                type="button"
                onClick={loadData}
                disabled={loading}
                aria-label={t('common.refresh')}
                title={t('common.refresh')}
                className="shrink-0 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#0C6BA3] border border-[#0C6BA3] text-white hover:bg-[#095885] active:scale-95 transition focus-ring disabled:opacity-50"
              >
                <RefreshIcon className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {feedback && (
              <p
                role="status"
                className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-2 text-xs font-medium text-[#065F46]"
              >
                {t(feedback)}
              </p>
            )}
            {error && (
              <p
                role="alert"
                className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-medium text-[#991B1B]"
              >
                {trErr(error.raw, error.fallback)}
              </p>
            )}

            {loading ? (
              <p className="rounded-2xl bg-white border border-[#CFE0F0] px-4 py-8 text-xs font-medium text-[#475E7B] text-center">
                {t('secShift.loading')}
              </p>
            ) : (
              <>
                {/* Assigned Shifts */}
                <section className="rounded-2xl bg-white border border-[#CFE0F0] p-4 shadow-xs flex flex-col gap-2.5">
                  <h3 className="text-sm font-bold text-[#0B1F3A]">
                    {t('secShift.assignedTitle')}
                  </h3>
                  {shifts.length === 0 ? (
                    <p className="text-xs text-[#475E7B]">{t('secShift.noShifts')}</p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {shifts.map((shift) => (
                        <li
                          key={shift.id}
                          className="rounded-xl bg-[#F8FBFE] border border-[#CFE0F0] px-3 py-2.5 flex flex-col gap-2"
                        >
                          <div className="flex items-center justify-between gap-2.5">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span
                                  aria-hidden="true"
                                  className={`h-2 w-2 rounded-full shrink-0 ${
                                    shift.isActive ? 'bg-[#10B981]' : 'bg-[#94A3B8]'
                                  }`}
                                />
                                <p className="text-sm font-semibold text-[#0B1F3A] truncate">
                                  {shift.guardName}
                                </p>
                              </div>
                              <p className="text-xs text-[#475E7B] truncate mt-0.5">
                                {shift.gateName} · {formatShiftTime(shift)}
                              </p>
                            </div>
                            {confirmRemoveId !== shift.id && (
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveId(shift.id)}
                                disabled={removingId === shift.id}
                                className="shrink-0 min-h-8 rounded-lg bg-white border border-[#CFE0F0] px-2.5 py-1 text-[11px] font-semibold text-[#475E7B] hover:bg-[#FEF2F2] hover:border-[#FECACA] hover:text-[#991B1B] transition focus-ring disabled:opacity-50"
                              >
                                {t('common.remove')}
                              </button>
                            )}
                          </div>
                          {confirmRemoveId === shift.id && (
                            <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] p-2.5 flex flex-col gap-2">
                              <p className="text-xs font-medium text-[#991B1B]">
                                {t('secShift.removeConfirm', { name: shift.guardName })}
                              </p>
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  onClick={() => setConfirmRemoveId(null)}
                                  disabled={removingId === shift.id}
                                  className="min-h-8 rounded-lg bg-white border border-[#CFE0F0] px-2.5 py-1 text-xs font-semibold text-[#0B1F3A]"
                                >
                                  {t('common.cancel')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemove(shift.id)}
                                  disabled={removingId === shift.id}
                                  className="min-h-8 rounded-lg bg-[#B91C1C] px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
                                >
                                  {removingId === shift.id ? t('common.removing') : t('common.remove')}
                                </button>
                              </div>
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {/* Cover / Swap Requests (shown cleanly only when non-empty) */}
                {shiftRequests.length > 0 && (
                  <section className="rounded-2xl bg-white border border-[#CFE0F0] p-4 shadow-xs flex flex-col gap-2.5">
                    <h3 className="text-sm font-bold text-[#0B1F3A]">
                      {t('secShift.requestsTitle')}
                    </h3>
                    <ul className="flex flex-col gap-2">
                      {shiftRequests.map((req) => (
                        <li
                          key={req.id}
                          className="rounded-xl bg-[#F8FBFE] border border-[#CFE0F0] px-3 py-2.5 text-xs flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-[#0B1F3A] truncate">
                              {req.requestType === 'swap' ? t('gsc.swap') : t('gsc.cover')}:{' '}
                              {req.requesterGuardName} → {req.targetGuardName}
                            </p>
                            <p className="text-[#475E7B] truncate mt-0.5">
                              {req.requesterStartTime} – {req.requesterEndTime} IST
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              req.status === 'pending'
                                ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                                : req.status === 'accepted'
                                  ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                                  : 'bg-[#F3F7FB] border-[#CFE0F0] text-[#475E7B]'
                            }`}
                          >
                            {t(`status.${req.status}`)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )}
          </>
        ) : (
          <>
            {/* Compact Header Row */}
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-lg font-bold tracking-tight text-[#0B1F3A]">
                  {t('secShift.title')}
                </h2>
                <p className="text-xs text-[#475E7B]">{t('secShift.subtitle')}</p>
              </div>
              <button
                type="button"
                onClick={loadData}
                disabled={loading}
                aria-label={t('common.refresh')}
                title={t('common.refresh')}
                className="shrink-0 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#0C6BA3] border border-[#0C6BA3] text-white hover:bg-[#095885] active:scale-95 transition focus-ring disabled:opacity-50"
              >
                <RefreshIcon className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {feedback && (
              <p
                role="status"
                className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-2 text-xs font-medium text-[#065F46]"
              >
                {t(feedback)}
              </p>
            )}
            {error && (
              <p
                role="alert"
                className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-medium text-[#991B1B]"
              >
                {trErr(error.raw, error.fallback)}
              </p>
            )}

            {loading ? (
              <p className="rounded-2xl bg-white border border-[#CFE0F0] px-4 py-8 text-xs font-medium text-[#475E7B] text-center">
                {t('secShift.loading')}
              </p>
            ) : (
              <>
                {/* Compact Shift Pattern Toggle */}
                <section className="rounded-2xl bg-white border border-[#CFE0F0] p-3.5 shadow-xs flex flex-col gap-2">
                  <span className="text-xs font-semibold text-[#475E7B]">
                    {t('secShift.scheduleTitle')}
                  </span>
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#EBF3FA] p-1 border border-[#CFE0F0]">
                    {[
                      { count: 3, label: t('secShift.mode3Title') },
                      { count: 2, label: t('secShift.mode2Title') },
                    ].map((mode) => {
                      const active = shiftsPerDay === mode.count
                      return (
                        <button
                          key={mode.count}
                          type="button"
                          onClick={() => handleShiftModeChange(mode.count)}
                          disabled={savingShiftMode}
                          aria-pressed={active}
                          className={`rounded-lg py-2 text-xs font-semibold transition focus-ring disabled:opacity-60 ${
                            active
                              ? 'bg-[#0B1F3A] text-white shadow-xs'
                              : 'text-[#475E7B] hover:text-[#0B1F3A]'
                          }`}
                        >
                          {mode.label}
                        </button>
                      )
                    })}
                  </div>
                </section>

                {/* Appoint Guard Form (with Custom Time support) */}
                <section className="rounded-2xl bg-white border border-[#CFE0F0] p-4 shadow-xs flex flex-col gap-3">
                  <h3 className="text-sm font-bold text-[#0B1F3A]">
                    {t('secShift.appointTitle')}
                  </h3>
                  {members.length === 0 ? (
                    <p className="text-xs text-[#475E7B]">{t('secShift.noMembers')}</p>
                  ) : (
                    <form onSubmit={handleAppoint} className="flex flex-col gap-2.5">
                      <label className="flex flex-col gap-1">
                        <span className="text-xs font-semibold text-[#0B1F3A]">
                          {t('secShift.approvedMember')}
                        </span>
                        <select
                          value={selectedUserId}
                          onChange={(e) => setSelectedUserId(e.target.value)}
                          disabled={submitting}
                          required
                          className={INPUT_CLASS}
                        >
                          {members.map((member) => (
                            <option key={member.userId} value={member.userId}>
                              {member.name} ({t(`role.${member.role}`)}
                              {member.block && member.flat ? `, ${member.block}-${member.flat}` : ''})
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="text-xs font-semibold text-[#0B1F3A]">
                          {t('secShift.shiftIst')}
                        </span>
                        <select
                          value={effectiveShiftSlot}
                          onChange={(e) => setShiftSlot(e.target.value)}
                          disabled={submitting}
                          required
                          className={INPUT_CLASS}
                        >
                          {shiftOptions.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {t(opt.labelKey)}
                            </option>
                          ))}
                        </select>
                      </label>

                      {effectiveShiftSlot === 'custom' && (
                        <div className="grid grid-cols-2 gap-2.5">
                          <label className="flex flex-col gap-1">
                            <span className="text-xs font-semibold text-[#0B1F3A]">
                              {t('gsc.startTime')}
                            </span>
                            <input
                              type="time"
                              value={customStart}
                              onChange={(e) => setCustomStart(e.target.value)}
                              disabled={submitting}
                              required
                              className={INPUT_CLASS}
                            />
                          </label>
                          <label className="flex flex-col gap-1">
                            <span className="text-xs font-semibold text-[#0B1F3A]">
                              {t('gsc.endTime')}
                            </span>
                            <input
                              type="time"
                              value={customEnd}
                              onChange={(e) => setCustomEnd(e.target.value)}
                              disabled={submitting}
                              required
                              className={INPUT_CLASS}
                            />
                          </label>
                        </div>
                      )}

                      <label className="flex flex-col gap-1">
                        <span className="text-xs font-semibold text-[#0B1F3A]">
                          {t('secShift.gateName')}
                        </span>
                        <input
                          type="text"
                          value={gateName}
                          onChange={(e) => setGateName(e.target.value)}
                          disabled={submitting}
                          required
                          className={INPUT_CLASS}
                        />
                      </label>

                      <button
                        type="submit"
                        disabled={submitting}
                        className="mt-1 min-h-11 w-full rounded-xl bg-[#0B1F3A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#153055] active:scale-[0.99] transition focus-ring disabled:opacity-50"
                      >
                        {submitting ? t('secShift.appointing') : t('secShift.appointBtn')}
                      </button>
                    </form>
                  )}
                </section>
              </>
            )}
          </>
        )}
      </div>
    </AppShell>
  )
}
