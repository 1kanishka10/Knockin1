import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { BellIcon, ClipboardIcon, PhoneIcon } from '../../components/AppIcons.jsx'
import AppShell from '../../components/AppShell.jsx'
import { useAuth } from '../../context/authHelpers.js'
import { useLanguage } from '../../context/languageHelpers.js'
import {
  getOnShiftGuards,
  getSignedPhotoUrl,
  getVisit,
  respondToVisit,
  subscribeToVisit,
} from '../../services/index.js'
import {
  formatDateTime,
  formatHouseStatus,
  getGateStatusBadgeClass,
  getHouseStatusBadgeClass,
} from '../../utils/residentFormat.js'

const PHOTO_REFRESH_MS = 45 * 60 * 1000

export default function VisitRequest() {
  const { visitId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { lang, t, trErr } = useLanguage()

  const [visit, setVisit] = useState(null)
  const [photoState, setPhotoState] = useState({ path: null, url: null, failed: false })
  const [photoRetryTick, setPhotoRetryTick] = useState(0)

  const [guards, setGuards] = useState([])
  const [guardsError, setGuardsError] = useState(false)
  const [guardsLoading, setGuardsLoading] = useState(Boolean(user?.societyId))

  const [loading, setLoading] = useState(Boolean(visitId))
  const [responding, setResponding] = useState(false)
  const [noteInput, setNoteInput] = useState('')
  const [pendingConfirm, setPendingConfirm] = useState(null)
  const [error, setError] = useState(visitId ? null : { fallback: 'vr.missingId' })
  const [feedback, setFeedback] = useState(null)

  const userSocietyId = user?.societyId || null
  const userHouseId = user?.houseId || null

  useEffect(() => {
    if (!visitId) return undefined

    let cancelled = false
    getVisit({ visitId })
      .then(({ visit: loaded }) => {
        if (!cancelled) {
          setVisit(loaded)
          setError(loaded ? null : { fallback: 'vr.notFound' })
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError({ raw: err?.message, fallback: 'vr.errLoad' })
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    const subscription = subscribeToVisit({
      visitId,
      onUpdate: (updated) => {
        if (cancelled) return
        setVisit(updated)
        setPendingConfirm(null)
        setFeedback((prev) => {
          if (!prev) return null
          const updatedHouse = (updated?.houses || []).find((h) => h.houseId === userHouseId)
          if (updatedHouse && updatedHouse.status !== prev) return null
          if (updated?.gateStatus && updated.gateStatus !== 'waiting') return null
          return prev
        })
      },
    })

    return () => {
      cancelled = true
      subscription.unsubscribe()
    }
  }, [visitId, userHouseId])

  const photoPath = visit?.visitorPhotoPath || null
  useEffect(() => {
    if (!photoPath) return undefined

    let cancelled = false
    const loadSignedPhoto = () => {
      getSignedPhotoUrl({ path: photoPath })
        .then(({ url }) => {
          if (!cancelled) {
            setPhotoState({ path: photoPath, url: url || null, failed: !url })
          }
        })
        .catch(() => {
          if (!cancelled) {
            setPhotoState({ path: photoPath, url: null, failed: true })
          }
        })
    }

    loadSignedPhoto()
    const timer = window.setInterval(loadSignedPhoto, PHOTO_REFRESH_MS)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [photoPath, photoRetryTick])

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

  const isGeneral = visit?.visitType === 'general'
  const myHouse = (visit?.houses || []).find((h) => h.houseId === user?.houseId) || null
  const canRespond = Boolean(!isGeneral && myHouse && visit?.gateStatus === 'waiting')

  async function submitResponse(status) {
    if (!visit || !user?.houseId) return
    setResponding(true)
    setError(null)
    setFeedback(null)
    setPendingConfirm(null)

    const trimmedNote = noteInput.trim()
    const noteToSend =
      trimmedNote || (status === 'unexpected' ? t('vr.unexpectedDefaultNote') : null)

    try {
      await respondToVisit({
        visitId: visit.id,
        houseId: user.houseId,
        status,
        note: noteToSend,
      })
      const { visit: refreshed } = await getVisit({ visitId: visit.id })
      if (refreshed) setVisit(refreshed)
      setFeedback(status)
      setNoteInput('')
    } catch (err) {
      setError({ raw: err?.message, fallback: 'vr.errRespond' })
    } finally {
      setResponding(false)
    }
  }

  function handleActionClick(status) {
    if (!canRespond || responding) return
    if (myHouse && myHouse.status !== 'pending' && myHouse.status !== status) {
      setPendingConfirm(status)
      return
    }
    submitResponse(status)
  }

  const showPhoto = Boolean(
    photoPath && photoState.path === photoPath && photoState.url && !photoState.failed,
  )
  const photoFailed = Boolean(photoPath && photoState.path === photoPath && photoState.failed)

  const navItems = [
    { id: 'visits', label: t('nav.res.visits'), icon: ClipboardIcon },
    { id: 'guard', label: t('nav.res.callGuard'), icon: PhoneIcon },
    { id: 'alerts', label: t('nav.res.alerts'), icon: BellIcon },
  ]

  const subtitleParts = []
  if (user?.flatLabel) subtitleParts.push(`${t('common.flat')} ${user.flatLabel}`)
  if (user?.societyName) subtitleParts.push(user.societyName)

  return (
    <AppShell
      user={user}
      title={t('vr.title')}
      subtitle={subtitleParts.join(' · ') || t('role.resident')}
      navItems={navItems}
      activeNav="visits"
      onSelectNav={(id) => navigate('/resident', { state: { tab: id } })}
    >
      <div className="p-4 pb-8 flex flex-col gap-3.5">
        <Link
          to="/resident"
          className="self-start inline-flex items-center gap-1 text-xs font-semibold text-[#0C6BA3] hover:underline focus-ring rounded"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-3.5 w-3.5"
            aria-hidden="true"
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
          <span>{t('vr.backHome')}</span>
        </Link>

        {loading && (
          <p className="rounded-2xl bg-white border border-[#CFE0F0] px-4 py-8 text-xs font-medium text-[#475E7B] text-center">
            {t('vr.loading')}
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]"
          >
            {trErr(error.raw, error.fallback)}
          </div>
        )}

        {feedback && (
          <p
            role="status"
            aria-live="polite"
            className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3.5 py-2.5 text-xs font-medium text-[#065F46]"
          >
            {t('vr.responseSaved', { status: formatHouseStatus(feedback, t) })}
          </p>
        )}

        {!loading && visit && (
          <section className="rounded-2xl bg-white border border-[#CFE0F0] p-4 shadow-xs flex flex-col gap-4">
            <div className="flex items-start gap-3.5">
              <div className="flex flex-col items-center gap-1 shrink-0">
                {showPhoto ? (
                  <img
                    src={photoState.url}
                    alt={visit.visitorName}
                    onError={() => setPhotoState({ path: photoPath, url: null, failed: true })}
                    className="w-20 h-20 object-cover rounded-2xl border border-[#CFE0F0]"
                  />
                ) : (
                  <div
                    role="img"
                    aria-label={visit.visitorName || t('vr.noPhoto')}
                    className="w-20 h-20 rounded-2xl border border-[#CFE0F0] bg-[#EBF3FA] flex items-center justify-center shrink-0"
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 64 64"
                      fill="none"
                      className="h-3/5 w-3/5 text-[#0C6BA3]"
                    >
                      <circle cx="32" cy="22" r="11" fill="currentColor" />
                      <path d="M12 54c0-11 9-18 20-18s20 7 20 18v2H12v-2Z" fill="currentColor" />
                    </svg>
                  </div>
                )}
                {photoFailed && (
                  <button
                    type="button"
                    onClick={() => setPhotoRetryTick((n) => n + 1)}
                    className="text-[11px] font-semibold text-[#0C6BA3] underline"
                  >
                    {t('vr.photoRetry')}
                  </button>
                )}
              </div>

              <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                <h2 className="text-base font-bold text-[#0B1F3A] leading-tight break-words">
                  {visit.visitorName}
                </h2>
                <p className="text-xs font-medium text-[#475E7B] break-words">{visit.purpose}</p>

                {visit.visitorPhone ? (
                  <a
                    href={`tel:${visit.visitorPhone}`}
                    className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#EBF3FA] border border-[#CFE0F0] px-2.5 py-1 text-[11px] font-semibold text-[#0B1F3A] hover:bg-[#DCEBFA] transition tabular-nums"
                  >
                    <PhoneIcon className="h-3 w-3 text-[#0C6BA3]" />
                    <span>{visit.visitorPhone}</span>
                  </a>
                ) : (
                  <span className="text-xs text-[#475E7B]">
                    {t('common.phone')}: {t('common.notProvided')}
                  </span>
                )}

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {isGeneral ? (
                    <span className="inline-flex items-center rounded-full bg-[#EEF2FF] border border-[#C7D2FE] px-2 py-0.5 text-[10px] font-semibold text-[#3730A3]">
                      {t('rh.generalVisitor')}
                    </span>
                  ) : (
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${getHouseStatusBadgeClass(myHouse?.status)}`}
                    >
                      {myHouse ? formatHouseStatus(myHouse.status, t) : t('vr.notLinked')}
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

            {photoFailed && (
              <p className="text-xs font-medium text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-xl px-3 py-2">
                {t('vr.errPhoto')}
              </p>
            )}

            {isGeneral && (
              <p className="rounded-xl bg-[#EEF2FF] border border-[#C7D2FE] px-3 py-2.5 text-xs font-medium text-[#3730A3]">
                {t('vr.generalInfo')}
              </p>
            )}

            {canRespond && (
              <div className="flex flex-col gap-2.5 pt-3 border-t border-[#EBF3FA]">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-[#0B1F3A]">{t('vr.noteLabel')}</span>
                  <input
                    type="text"
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder={t('vr.notePlaceholder')}
                    maxLength={200}
                    disabled={responding}
                    className="w-full rounded-xl border border-[#CFE0F0] bg-[#F8FBFE] px-3 py-2 text-xs text-[#0B1F3A] placeholder:text-[#475E7B]/55 focus:border-[#0C6BA3] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0C6BA3]/15"
                  />
                </label>

                {pendingConfirm && (
                  <div
                    role="alertdialog"
                    aria-label={t('vr.changeConfirmTitle')}
                    className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] p-3 flex flex-col gap-2"
                  >
                    <p className="text-xs font-bold text-[#92400E]">{t('vr.changeConfirmTitle')}</p>
                    <p className="text-xs text-[#92400E]">
                      {t('vr.changeConfirmBody', {
                        current: formatHouseStatus(myHouse?.status, t),
                        next: formatHouseStatus(pendingConfirm, t),
                      })}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setPendingConfirm(null)}
                        disabled={responding}
                        className="flex-1 min-h-9 rounded-lg bg-white border border-[#CFE0F0] px-3 py-1.5 text-xs font-semibold text-[#0B1F3A]"
                      >
                        {t('common.cancel')}
                      </button>
                      <button
                        type="button"
                        onClick={() => submitResponse(pendingConfirm)}
                        disabled={responding}
                        className="flex-1 min-h-9 rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        {t('vr.confirmChange')}
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleActionClick('approved')}
                    disabled={responding}
                    className="min-h-11 rounded-xl bg-[#0B1F3A] px-3 py-2 text-sm font-semibold text-white hover:bg-[#153055] active:scale-[0.98] transition focus-ring disabled:opacity-50"
                  >
                    {t('vr.accept')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleActionClick('rejected')}
                    disabled={responding}
                    className="min-h-11 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-sm font-semibold text-[#991B1B] hover:bg-[#FEE2E2] active:scale-[0.98] transition focus-ring disabled:opacity-50"
                  >
                    {t('vr.decline')}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleActionClick('unexpected')}
                  disabled={responding}
                  className="min-h-10 w-full rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 text-xs font-semibold text-[#92400E] hover:bg-[#FEF3C7] active:scale-[0.99] transition focus-ring disabled:opacity-50"
                >
                  {t('vr.unexpected')}
                </button>
              </div>
            )}

            {!isGeneral && myHouse && visit.gateStatus !== 'waiting' && (
              <p className="rounded-xl bg-[#F8FBFE] border border-[#EBF3FA] px-3 py-2 text-xs font-medium text-[#475E7B]">
                {t('vr.closedNotice', { status: t(`status.${visit.gateStatus}`) })}
              </p>
            )}

            <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 rounded-xl bg-[#F8FBFE] border border-[#EBF3FA] p-3 text-xs">
              {user?.flatLabel && (
                <div>
                  <dt className="font-medium text-[#475E7B]">{t('vr.yourFlat')}</dt>
                  <dd className="font-semibold text-[#0B1F3A] mt-0.5">{user.flatLabel}</dd>
                </div>
              )}
              <div>
                <dt className="font-medium text-[#475E7B]">{t('vr.requestedAt')}</dt>
                <dd className="font-semibold text-[#0B1F3A] mt-0.5 tabular-nums">
                  {formatDateTime(visit.createdAt, lang)}
                </dd>
              </div>
              {visit.company && (
                <div>
                  <dt className="font-medium text-[#475E7B]">{t('vr.companyLabel')}</dt>
                  <dd className="font-semibold text-[#0B1F3A] mt-0.5 break-words">
                    {visit.company}
                  </dd>
                </div>
              )}
              {visit.vehicleNumber && (
                <div>
                  <dt className="font-medium text-[#475E7B]">{t('vr.vehicleLabel')}</dt>
                  <dd className="font-semibold text-[#0B1F3A] mt-0.5 break-words">
                    {visit.vehicleNumber}
                  </dd>
                </div>
              )}
              {visit.inAt && (
                <div>
                  <dt className="font-medium text-[#475E7B]">{t('vr.enteredAt')}</dt>
                  <dd className="font-semibold text-[#065F46] mt-0.5 tabular-nums">
                    {formatDateTime(visit.inAt, lang)}
                  </dd>
                </div>
              )}
              {visit.outAt && (
                <div>
                  <dt className="font-medium text-[#475E7B]">{t('vr.exitedAt')}</dt>
                  <dd className="font-semibold text-[#475E7B] mt-0.5 tabular-nums">
                    {formatDateTime(visit.outAt, lang)}
                  </dd>
                </div>
              )}
              {myHouse?.respondedAt && (
                <div className="col-span-2">
                  <dt className="font-medium text-[#475E7B]">{t('vr.respondedAt')}</dt>
                  <dd className="font-semibold text-[#0B1F3A] mt-0.5 tabular-nums">
                    {formatDateTime(myHouse.respondedAt, lang)}
                  </dd>
                </div>
              )}
              {myHouse?.note && (
                <div className="col-span-2">
                  <dt className="font-medium text-[#475E7B]">{t('vr.yourNote')}</dt>
                  <dd className="font-semibold text-[#0B1F3A] mt-0.5 break-words">
                    {myHouse.note}
                  </dd>
                </div>
              )}
            </dl>
          </section>
        )}

        <section className="rounded-2xl bg-white border border-[#CFE0F0] p-4 shadow-xs flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#0B1F3A]">{t('vr.callGuard')}</h2>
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
              {t('vr.errGuardLoad')}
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
                      className="flex min-h-12 items-center gap-3 rounded-xl bg-[#EBF3FA] border border-[#CFE0F0] px-3 py-2.5 hover:bg-[#DCEBFA] transition focus-ring"
                    >
                      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0B1F3A] text-white">
                        <PhoneIcon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0 flex-1 leading-tight">
                        <p className="text-sm font-semibold text-[#0B1F3A] truncate">
                          {guard.name}
                        </p>
                        <p className="text-xs text-[#475E7B] truncate mt-0.5">
                          {guard.gateName} ·{' '}
                          <span className="font-medium text-[#0B1F3A] tabular-nums">
                            {guard.phone}
                          </span>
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
      </div>
    </AppShell>
  )
}
