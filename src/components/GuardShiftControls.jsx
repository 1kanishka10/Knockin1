import { useCallback, useEffect, useState } from 'react'
import { useLanguage } from '../context/languageHelpers.js'
import { RefreshIcon } from './AppIcons.jsx'
import {
  getSocietyShiftConfig,
  listGuardShiftRequests,
  listSocietyGuards,
  requestShiftCoverOrSwap,
  respondShiftRequest,
  setMyGuardShift,
} from '../services/index.js'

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
  'min-h-10 w-full rounded-xl border border-[#CFE0F0] bg-[#F8FBFE] px-3 py-2 text-xs font-medium text-[#0B1F3A] focus:border-[#0C6BA3] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0C6BA3]/15 disabled:opacity-60 transition'

function formatShiftTime(shift, t) {
  if (shift.shiftStartTime && shift.shiftEndTime) {
    return `${shift.shiftStartTime} – ${shift.shiftEndTime} IST (${t('common.daily')})`
  }
  if (shift.shiftStart && shift.shiftEnd) {
    return `${shift.shiftStart} – ${shift.shiftEnd}`
  }
  return t('common.notSet')
}

function formatDateTime(value, lang) {
  if (!value) return ''
  try {
    return new Date(value).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: 'short',
    })
  } catch {
    return ''
  }
}

export default function GuardShiftControls({
  societyId,
  userId,
  shifts,
  shiftsLoading,
  onShiftChanged,
  section = 'both',
}) {
  const { lang, t, trErr } = useLanguage()
  const showShift = section === 'both' || section === 'shift'
  const showSwap = section === 'both' || section === 'swap'

  const [shiftsPerDay, setShiftsPerDay] = useState(3)
  const [shiftChoice, setShiftChoice] = useState('morning')
  const [customStart, setCustomStart] = useState('06:00')
  const [customEnd, setCustomEnd] = useState('14:00')
  const [gateName, setGateName] = useState('Main Gate')
  const [savingShift, setSavingShift] = useState(false)
  const [shiftNotice, setShiftNotice] = useState(null)
  const [shiftError, setShiftError] = useState(null)

  const shiftOptions = shiftsPerDay === 2 ? TWO_SHIFT_OPTIONS : THREE_SHIFT_OPTIONS
  const effectiveShiftChoice = shiftOptions.some((opt) => opt.value === shiftChoice)
    ? shiftChoice
    : shiftOptions[0].value

  const [guards, setGuards] = useState([])
  const [requests, setRequests] = useState([])
  const [collabLoading, setCollabLoading] = useState(false)
  const [collabError, setCollabError] = useState(null)
  const [collabNotice, setCollabNotice] = useState(null)

  const [requestType, setRequestType] = useState('cover')
  const [myShiftId, setMyShiftId] = useState('')
  const [targetGuardId, setTargetGuardId] = useState('')
  const [targetShiftId, setTargetShiftId] = useState('')
  const [requestNote, setRequestNote] = useState('')
  const [sendingRequest, setSendingRequest] = useState(false)

  const [responseNotes, setResponseNotes] = useState({})
  const [actingRequestId, setActingRequestId] = useState(null)

  const activeDailyShifts = (shifts || []).filter(
    (s) => s.isActive && s.shiftStartTime && s.shiftEndTime,
  )
  const otherGuards = guards.filter((g) => g.userId !== userId)
  const effectiveMyShiftId = activeDailyShifts.some((s) => s.id === myShiftId)
    ? myShiftId
    : activeDailyShifts[0]?.id || ''
  const effectiveTargetGuardId = otherGuards.some((g) => g.userId === targetGuardId)
    ? targetGuardId
    : otherGuards[0]?.userId || ''
  const effectiveTargetGuard =
    otherGuards.find((g) => g.userId === effectiveTargetGuardId) || null
  const effectiveOtherShifts = effectiveTargetGuard?.shifts || []
  const effectiveTargetShiftId = effectiveOtherShifts.some((s) => s.id === targetShiftId)
    ? targetShiftId
    : effectiveOtherShifts[0]?.id || ''

  const loadCollabData = useCallback(async () => {
    if (!societyId) return
    setCollabLoading(true)
    setCollabError(null)
    try {
      const [guardsRes, requestsRes, configRes] = await Promise.all([
        listSocietyGuards({ societyId }),
        listGuardShiftRequests({ societyId }),
        getSocietyShiftConfig({ societyId }).catch(() => ({ shiftsPerDay: 3 })),
      ])
      setGuards(guardsRes.guards || [])
      setRequests(requestsRes.requests || [])
      setShiftsPerDay(configRes.shiftsPerDay === 2 ? 2 : 3)
    } catch (err) {
      setCollabError({ raw: err?.message, fallback: 'gsc.errCollabLoad' })
    } finally {
      setCollabLoading(false)
    }
  }, [societyId])

  useEffect(() => {
    if (!societyId) return undefined
    let cancelled = false
    Promise.all([
      listSocietyGuards({ societyId }),
      listGuardShiftRequests({ societyId }),
      getSocietyShiftConfig({ societyId }).catch(() => ({ shiftsPerDay: 3 })),
    ])
      .then(([guardsRes, requestsRes, configRes]) => {
        if (!cancelled) {
          setGuards(guardsRes.guards || [])
          setRequests(requestsRes.requests || [])
          setShiftsPerDay(configRes.shiftsPerDay === 2 ? 2 : 3)
          setCollabError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setCollabError({ raw: err?.message, fallback: 'gsc.errCollabLoad' })
        }
      })
    return () => {
      cancelled = true
    }
  }, [societyId])

  async function handleSaveOwnShift(event) {
    event.preventDefault()
    setSavingShift(true)
    setShiftError(null)
    setShiftNotice(null)
    try {
      await setMyGuardShift({
        societyId,
        shift: effectiveShiftChoice,
        gateName,
        shiftStartTime: effectiveShiftChoice === 'custom' ? customStart : null,
        shiftEndTime: effectiveShiftChoice === 'custom' ? customEnd : null,
      })
      setShiftNotice('gsc.shiftUpdated')
      if (typeof onShiftChanged === 'function') {
        await onShiftChanged()
      }
      await loadCollabData()
    } catch (err) {
      setShiftError({ raw: err?.message, fallback: 'gsc.errSaveShift' })
    } finally {
      setSavingShift(false)
    }
  }

  async function handleSendRequest(event) {
    event.preventDefault()
    if (!societyId) return
    setSendingRequest(true)
    setCollabError(null)
    setCollabNotice(null)
    try {
      await requestShiftCoverOrSwap({
        societyId,
        targetGuardId: effectiveTargetGuardId,
        requestType,
        requesterShiftId: effectiveMyShiftId,
        targetShiftId: requestType === 'swap' ? effectiveTargetShiftId : null,
        note: requestNote,
      })
      setRequestNote('')
      setCollabNotice({
        key: 'gsc.pendingSent',
        vars: { type: requestType === 'swap' ? t('gsc.swap') : t('gsc.cover') },
      })
      await loadCollabData()
    } catch (err) {
      setCollabError({ raw: err?.message, fallback: 'gsc.errSendReq' })
    } finally {
      setSendingRequest(false)
    }
  }

  async function handleRespond(requestId, decision) {
    setActingRequestId(requestId)
    setCollabError(null)
    setCollabNotice(null)
    try {
      await respondShiftRequest({
        requestId,
        decision,
        note: responseNotes[requestId] || null,
      })
      setResponseNotes((prev) => ({ ...prev, [requestId]: '' }))
      setCollabNotice({
        key:
          decision === 'accept'
            ? 'gsc.acceptedNotice'
            : decision === 'decline'
              ? 'gsc.declinedNotice'
              : 'gsc.cancelledNotice',
      })
      if (decision === 'accept' && typeof onShiftChanged === 'function') {
        await onShiftChanged()
      }
      await loadCollabData()
    } catch (err) {
      setCollabError({ raw: err?.message, fallback: 'gsc.errRespond' })
    } finally {
      setActingRequestId(null)
    }
  }

  const incomingPending = requests.filter(
    (r) => r.targetGuardId === userId && r.status === 'pending',
  )
  const otherRequests = requests.filter(
    (r) => !(r.targetGuardId === userId && r.status === 'pending'),
  )

  return (
    <div className="flex flex-col gap-3.5">
      {showShift && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-bold tracking-tight text-[#0B1F3A]">
            {t('gsc.setChangeShift')}
          </h2>

          <div className="rounded-2xl bg-[#EBF3FA] border border-[#CFE0F0] p-3.5 flex flex-col gap-2">
            <p className="text-xs font-bold text-[#0B1F3A]">{t('gsc.yourShifts')}</p>
            {shiftsLoading ? (
              <p className="text-xs text-[#475E7B]">{t('gsc.loadingShifts')}</p>
            ) : shifts.length === 0 ? (
              <p className="text-xs text-[#475E7B]">{t('gsc.noShifts')}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {shifts.map((shift) => (
                  <li
                    key={shift.id}
                    className="rounded-xl bg-white border border-[#CFE0F0] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-sm font-bold text-[#0B1F3A]">{shift.gateName}</strong>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          shift.isActive
                            ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                            : 'bg-[#F3F7FB] border-[#CFE0F0] text-[#475E7B]'
                        }`}
                      >
                        <span
                          className={`inline-block w-1.5 h-1.5 rounded-full ${
                            shift.isActive ? 'bg-[#10B981]' : 'bg-[#94A3B8]'
                          }`}
                        />
                        {shift.isActive ? t('common.active') : t('common.inactive')}
                      </span>
                    </div>
                    <p className="text-[#475E7B] mt-1">{formatShiftTime(shift, t)}</p>
                    {shift.changeNote && (
                      <p className="text-[#0C6BA3] font-medium mt-0.5">
                        {shift.changeNote}
                        {shift.updatedAt ? ` (${formatDateTime(shift.updatedAt, lang)})` : ''}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <form
            onSubmit={handleSaveOwnShift}
            className="rounded-2xl border border-[#CFE0F0] bg-white p-3.5 shadow-xs flex flex-col gap-3"
          >
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-[#0B1F3A]">{t('secShift.shiftIst')}</span>
              <select
                value={effectiveShiftChoice}
                onChange={(e) => setShiftChoice(e.target.value)}
                disabled={savingShift}
                className={INPUT_CLASS}
              >
                {shiftOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {t(opt.labelKey)}
                  </option>
                ))}
              </select>
            </label>

            {effectiveShiftChoice === 'custom' && (
              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-[#0B1F3A]">{t('gsc.startTime')}</span>
                  <input
                    type="time"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    disabled={savingShift}
                    required
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-[#0B1F3A]">{t('gsc.endTime')}</span>
                  <input
                    type="time"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    disabled={savingShift}
                    required
                    className={INPUT_CLASS}
                  />
                </label>
              </div>
            )}

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-[#0B1F3A]">{t('secShift.gateName')}</span>
              <input
                type="text"
                value={gateName}
                onChange={(e) => setGateName(e.target.value)}
                disabled={savingShift}
                required
                className={INPUT_CLASS}
              />
            </label>

            {shiftNotice && (
              <p className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-2 text-xs font-medium text-[#065F46]">
                {t(shiftNotice)}
              </p>
            )}
            {shiftError && (
              <p
                role="alert"
                className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-medium text-[#991B1B]"
              >
                {trErr(shiftError.raw, shiftError.fallback)}
              </p>
            )}

            <button
              type="submit"
              disabled={savingShift}
              className="min-h-11 w-full rounded-xl bg-[#0B1F3A] text-white py-2.5 px-4 text-sm font-semibold hover:bg-[#153055] active:scale-[0.99] transition focus-ring disabled:opacity-50"
            >
              {savingShift ? t('gsc.savingShift') : t('gsc.saveShift')}
            </button>
          </form>
        </section>
      )}

      {showSwap && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold tracking-tight text-[#0B1F3A]">
              {t('gsc.coverSwapTitle')}
            </h2>
            <button
              type="button"
              onClick={loadCollabData}
              disabled={collabLoading}
              aria-label={t('common.refresh')}
              title={t('common.refresh')}
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#0C6BA3] bg-[#0C6BA3] text-white hover:bg-[#095885] active:scale-95 transition focus-ring disabled:opacity-50"
            >
              <RefreshIcon className={`w-4 h-4 ${collabLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {collabNotice && (
            <p className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-2 text-xs font-medium text-[#065F46]">
              {t(collabNotice.key, collabNotice.vars)}
            </p>
          )}
          {collabError && (
            <p
              role="alert"
              className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-medium text-[#991B1B]"
            >
              {trErr(collabError.raw, collabError.fallback)}
            </p>
          )}

          {incomingPending.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-xs font-bold text-[#0B1F3A]">{t('gsc.incomingTitle')}</p>
              {incomingPending.map((req) => {
                const busy = actingRequestId === req.id
                return (
                  <div
                    key={req.id}
                    className="rounded-2xl bg-[#EBF3FA] border border-[#9DBFE0] p-3.5 flex flex-col gap-2 text-xs"
                  >
                    <p className="font-bold text-sm text-[#0B1F3A]">
                      {t('gsc.askedTo', {
                        name: req.requesterGuardName,
                        type: req.requestType === 'swap' ? t('gsc.swap') : t('gsc.cover'),
                      })}
                    </p>
                    <p className="text-[#475E7B]">
                      {t('gsc.theirShift')} {req.requesterGateName} ({req.requesterStartTime} –{' '}
                      {req.requesterEndTime} IST)
                    </p>
                    {req.requestType === 'swap' && req.targetStartTime && (
                      <p className="text-[#475E7B]">
                        {t('gsc.yourShift')} {req.targetGateName} ({req.targetStartTime} –{' '}
                        {req.targetEndTime} IST)
                      </p>
                    )}
                    {req.note && (
                      <p className="text-[#0B1F3A]">
                        {t('common.note')}: {req.note}
                      </p>
                    )}
                    <input
                      type="text"
                      placeholder={t('gsc.replyPlaceholder')}
                      value={responseNotes[req.id] || ''}
                      onChange={(e) =>
                        setResponseNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      disabled={busy}
                      className="rounded-xl border border-[#CFE0F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0B1F3A]"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleRespond(req.id, 'accept')}
                        disabled={busy}
                        className="flex-1 min-h-9 rounded-xl bg-[#0B1F3A] text-white font-semibold disabled:opacity-50"
                      >
                        {busy ? '…' : t('gsc.accept')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRespond(req.id, 'decline')}
                        disabled={busy}
                        className="flex-1 min-h-9 rounded-xl border border-[#CFE0F0] bg-white text-[#0B1F3A] font-semibold disabled:opacity-50"
                      >
                        {t('gsc.decline')}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {activeDailyShifts.length === 0 ? (
            <p className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] p-3 text-xs font-medium text-[#92400E]">
              {t('gsc.setShiftFirst')}
            </p>
          ) : otherGuards.length === 0 ? (
            <p className="rounded-xl bg-[#EBF3FA] border border-[#CFE0F0] p-3 text-xs font-medium text-[#475E7B]">
              {t('gsc.noOtherGuards')}
            </p>
          ) : (
            <form
              onSubmit={handleSendRequest}
              className="rounded-2xl border border-[#CFE0F0] bg-white p-3.5 shadow-xs flex flex-col gap-3"
            >
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#EBF3FA] p-1 border border-[#CFE0F0]">
                {['cover', 'swap'].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setRequestType(type)}
                    className={`rounded-lg py-2 text-xs font-semibold transition focus-ring ${
                      requestType === type
                        ? 'bg-[#0B1F3A] text-white shadow-xs'
                        : 'text-[#475E7B] hover:text-[#0B1F3A]'
                    }`}
                  >
                    {type === 'swap' ? t('gsc.swap') : t('gsc.cover')}
                  </button>
                ))}
              </div>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-[#0B1F3A]">{t('gsc.myShift')}</span>
                <select
                  value={effectiveMyShiftId}
                  onChange={(e) => setMyShiftId(e.target.value)}
                  disabled={sendingRequest}
                  className={INPUT_CLASS}
                >
                  {activeDailyShifts.map((shift) => (
                    <option key={shift.id} value={shift.id}>
                      {shift.gateName} ({shift.shiftStartTime} – {shift.shiftEndTime})
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-[#0B1F3A]">{t('gsc.askGuard')}</span>
                <select
                  value={effectiveTargetGuardId}
                  onChange={(e) => setTargetGuardId(e.target.value)}
                  disabled={sendingRequest}
                  className={INPUT_CLASS}
                >
                  {otherGuards.map((g) => (
                    <option key={g.userId} value={g.userId}>
                      {g.name}
                      {g.shifts?.length
                        ? ` — ${g.shifts[0].shiftStartTime}–${g.shifts[0].shiftEndTime}`
                        : ` — ${t('gsc.noShiftYet')}`}
                    </option>
                  ))}
                </select>
              </label>

              {requestType === 'swap' && (
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-[#0B1F3A]">
                    {t('gsc.swapTargetShift')}
                  </span>
                  {effectiveOtherShifts.length === 0 ? (
                    <p className="text-xs text-[#475E7B]">{t('gsc.targetNoShift')}</p>
                  ) : (
                    <select
                      value={effectiveTargetShiftId}
                      onChange={(e) => setTargetShiftId(e.target.value)}
                      disabled={sendingRequest}
                      className={INPUT_CLASS}
                    >
                      {effectiveOtherShifts.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.gateName} ({s.shiftStartTime} – {s.shiftEndTime})
                        </option>
                      ))}
                    </select>
                  )}
                </label>
              )}

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-[#0B1F3A]">{t('gsc.noteOptional')}</span>
                <input
                  type="text"
                  placeholder={t('gsc.notePlaceholder')}
                  value={requestNote}
                  onChange={(e) => setRequestNote(e.target.value)}
                  disabled={sendingRequest}
                  className={INPUT_CLASS}
                />
              </label>

              <button
                type="submit"
                disabled={
                  sendingRequest ||
                  !effectiveMyShiftId ||
                  !effectiveTargetGuardId ||
                  (requestType === 'swap' && !effectiveTargetShiftId)
                }
                className="min-h-11 w-full rounded-xl bg-[#0B1F3A] text-white py-2.5 px-4 text-sm font-semibold hover:bg-[#153055] active:scale-[0.99] transition focus-ring disabled:opacity-45"
              >
                {sendingRequest
                  ? t('gsc.sending')
                  : requestType === 'swap'
                    ? t('gsc.sendSwap')
                    : t('gsc.sendCover')}
              </button>
            </form>
          )}

          {otherRequests.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-xs font-bold text-[#0B1F3A]">{t('gsc.recentRequests')}</p>
              {otherRequests.map((req) => {
                const isMinePending =
                  req.requesterGuardId === userId && req.status === 'pending'
                const busy = actingRequestId === req.id
                return (
                  <div
                    key={req.id}
                    className="rounded-xl bg-white border border-[#CFE0F0] p-3 text-xs flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#0B1F3A] truncate">
                        {req.requestType === 'swap' ? t('gsc.swap') : t('gsc.cover')}:{' '}
                        {req.requesterGuardName} → {req.targetGuardName}
                      </span>
                      <span className="shrink-0 rounded-full bg-[#EBF3FA] border border-[#CFE0F0] px-2 py-0.5 text-[10px] font-semibold text-[#0B1F3A]">
                        {t(`status.${req.status}`)}
                      </span>
                    </div>
                    <p className="text-[#475E7B]">
                      {req.requesterGateName} ({req.requesterStartTime} – {req.requesterEndTime})
                      {req.requestType === 'swap' && req.targetStartTime
                        ? ` ⇄ ${req.targetGateName} (${req.targetStartTime} – ${req.targetEndTime})`
                        : ''}
                    </p>
                    {req.note && (
                      <p className="text-[#475E7B]">
                        {t('common.note')}: {req.note}
                      </p>
                    )}
                    {req.responseNote && (
                      <p className="text-[#0B1F3A]">
                        {t('common.reply')}: {req.responseNote}
                      </p>
                    )}
                    {isMinePending && (
                      <button
                        type="button"
                        onClick={() => handleRespond(req.id, 'cancel')}
                        disabled={busy}
                        className="mt-1 self-start rounded-lg border border-[#CFE0F0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#475E7B] hover:bg-[#FEF2F2] hover:border-[#FECACA] hover:text-[#991B1B] disabled:opacity-50"
                      >
                        {busy ? t('gsc.cancelling') : t('gsc.cancelRequest')}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
