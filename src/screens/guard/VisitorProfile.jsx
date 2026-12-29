import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import GuardShell from '../../components/guard/GuardShell.jsx'
import { formatShortDateTime, translateOccupation } from '../../components/guard/guardHelpers.js'
import { GuardShieldIcon, PendingStatusBadge, PhoneGlyph } from '../../components/guard/GuardIcons.jsx'
import VisitorPhoto from '../../components/VisitorPhoto.jsx'
import { useAuth } from '../../context/authHelpers.js'
import { useLanguage } from '../../context/languageHelpers.js'
import {
  createVisit,
  findVisitor,
  getMyGuardShifts,
  getVisitorProfile,
  listVerifiedResidents,
  markIn,
  markOut,
  removeVisitor,
  sendVisitorOtp,
  sendVisitPush,
  verifyVisitorOtp,
} from '../../services/index.js'

function getShieldVariant(visitor) {
  const hasVerifiedHouse = (visitor?.verifiedHouses?.length || 0) > 0
  if (hasVerifiedHouse && visitor?.otpVerified) return 'green'
  if (hasVerifiedHouse) return 'gold'
  return 'pending'
}

export default function VisitorProfile() {
  const { visitorId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { user, refreshUser } = useAuth()
  const { lang, t, trErr } = useLanguage()

  const isApprovedGuard = user?.role === 'guard' && user?.membershipStatus === 'approved'
  const isOnShift = Boolean(user?.isOnShift)
  const societyId = user?.societyId || null

  const [shifts, setShifts] = useState([])

  // Search / browse state
  const [searchQuery, setSearchQuery] = useState('')
  const [results, setResults] = useState([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchError, setSearchError] = useState(null)

  // Single profile state
  const [visitor, setVisitor] = useState(null)
  const [residents, setResidents] = useState([])
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileError, setProfileError] = useState(null)
  const [actionBusy, setActionBusy] = useState(false)
  const [notice, setNotice] = useState(null)

  // Inline OTP verification
  const [showOtpForm, setShowOtpForm] = useState(false)
  const [otpInput, setOtpInput] = useState('')
  const [otpError, setOtpError] = useState(null)
  const [otpSentTo, setOtpSentTo] = useState('')
  const [otpSending, setOtpSending] = useState(false)
  const [otpResendCooldown, setOtpResendCooldown] = useState(0)

  // Inline remove confirmation
  const [confirmRemove, setConfirmRemove] = useState(false)

  const loadShifts = useCallback(async () => {
    try {
      const res = await getMyGuardShifts()
      setShifts(res.shifts || [])
    } catch {
      // Ignore shift fetch error.
    }
  }, [])

  useEffect(() => {
    if (otpResendCooldown <= 0) return undefined
    const timer = setTimeout(() => {
      setOtpResendCooldown((prev) => Math.max(0, prev - 1))
    }, 1000)
    return () => clearTimeout(timer)
  }, [otpResendCooldown])

  useEffect(() => {
    let cancelled = false
    getMyGuardShifts()
      .then((res) => {
        if (!cancelled) setShifts(res.shifts || [])
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const handleRefreshShift = useCallback(async () => {
    await refreshUser()
    await loadShifts()
  }, [refreshUser, loadShifts])

  const loadProfile = useCallback(async () => {
    if (!isApprovedGuard || !visitorId) return
    setProfileLoading(true)
    setProfileError(null)
    try {
      const { visitor: loaded } = await getVisitorProfile({ visitorId })
      setVisitor(loaded)
      if (!loaded) {
        setResidents([])
        setProfileError({ fallback: 'vp.notFound' })
        return
      }
      if (isOnShift && loaded.verifiedHouses.length > 0) {
        const { residents: rows } = await listVerifiedResidents({ visitorId: loaded.id })
        setResidents(rows || [])
      } else {
        setResidents([])
      }
    } catch (err) {
      setProfileError({ raw: err?.message, fallback: 'vp.errLoad' })
    } finally {
      setProfileLoading(false)
    }
  }, [isApprovedGuard, isOnShift, visitorId, t, trErr])

  useEffect(() => {
    if (!isApprovedGuard || visitorId || !societyId) return undefined
    let cancelled = false
    const timer = setTimeout(() => {
      if (cancelled) return
      setSearchLoading(true)
      setSearchError(null)
      findVisitor({ societyId, query: searchQuery })
        .then(({ visitors }) => {
          if (!cancelled) setResults(visitors || [])
        })
        .catch((err) => {
          if (!cancelled) {
            setSearchError({ raw: err?.message, fallback: 'vp.errSearch' })
          }
        })
        .finally(() => {
          if (!cancelled) setSearchLoading(false)
        })
    }, 150)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [isApprovedGuard, visitorId, societyId, searchQuery, trErr])

  useEffect(() => {
    if (!isApprovedGuard || !visitorId) return undefined
    let cancelled = false
    getVisitorProfile({ visitorId })
      .then(async ({ visitor: loaded }) => {
        if (cancelled) return
        setShowOtpForm(false)
        setOtpInput('')
        setOtpError(null)
        setOtpSentTo('')
        setOtpResendCooldown(0)
        setConfirmRemove(false)
        setNotice(null)
        setVisitor(loaded)
        if (!loaded) {
          setResidents([])
          setProfileError({ fallback: 'vp.notFound' })
          return
        }
        setProfileError(null)
        if (isOnShift && loaded.verifiedHouses.length > 0) {
          const { residents: rows } = await listVerifiedResidents({ visitorId: loaded.id })
          if (!cancelled) setResidents(rows || [])
        } else {
          setResidents([])
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setProfileError({ raw: err?.message, fallback: 'vp.errLoad' })
        }
      })
      .finally(() => {
        if (!cancelled) setProfileLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [isApprovedGuard, isOnShift, visitorId, t, trErr])

  async function handleReturnIn() {
    if (!visitor || !societyId) return
    setActionBusy(true)
    setProfileError(null)
    setNotice(null)
    try {
      const hasVerifiedHouses = visitor.verifiedHouses.length > 0
      const canGeneralReturn = !hasVerifiedHouses && visitor.isGeneralVisitor && visitor.otpVerified

      if (!hasVerifiedHouses && !canGeneralReturn) {
        setProfileError({ fallback: 'vp.errNoApprovedFlat' })
        return
      }

      const { visit } = await createVisit({
        societyId,
        visitorId: visitor.id,
        visitorName: visitor.name,
        visitorPhone: visitor.phone,
        purpose: visitor.occupation || visitor.purpose || 'Visitor',
        visitType: hasVerifiedHouses ? 'houses' : 'general',
        houses: hasVerifiedHouses
          ? visitor.verifiedHouses.map((h) => ({ block: h.block, flat: h.flat }))
          : [],
        visitorPhotoPath: visitor.photoUrl,
      })

      await markIn({ visitId: visit.id })
      await loadProfile()

      if (hasVerifiedHouses) {
        sendVisitPush({ visitId: visit.id, event: 'return_in' }).catch(() => {})
        setNotice('vp.markedInNotified')
      } else {
        setNotice('vp.markedInGeneral')
      }
    } catch (err) {
      setProfileError({ raw: err?.message, fallback: 'gl.errMarkIn' })
      await loadProfile()
    } finally {
      setActionBusy(false)
    }
  }

  async function handleMarkOut() {
    if (!visitor?.activeVisit) return
    const active = visitor.activeVisit
    setActionBusy(true)
    setProfileError(null)
    setNotice(null)
    try {
      await markOut({ visitId: active.id })
      await loadProfile()
      if (active.visitType === 'houses' && visitor.verifiedHouses.length > 0) {
        sendVisitPush({ visitId: active.id, event: 'return_out' }).catch(() => {})
        setNotice('vp.markedOutNotified')
      } else {
        setNotice('vp.markedOut')
      }
    } catch (err) {
      setProfileError({ raw: err?.message, fallback: 'gl.errMarkOut' })
    } finally {
      setActionBusy(false)
    }
  }

  async function handleSendOtp() {
    if (!visitor) return
    setOtpSending(true)
    setOtpError(null)
    try {
      const result = await sendVisitorOtp({ visitorId: visitor.id })
      setOtpSentTo(result.maskedPhone || visitor.phone || '')
      setOtpResendCooldown(result.cooldownSeconds || 30)
    } catch (err) {
      if (err?.retryAfterSeconds) {
        setOtpResendCooldown(Number(err.retryAfterSeconds))
      }
      setOtpError(trErr(err?.message, 'go.errSendOtp'))
    } finally {
      setOtpSending(false)
    }
  }

  async function handleVerifyOtpSubmit(event) {
    event.preventDefault()
    if (!visitor) return
    const cleanOtp = otpInput.replace(/\D/g, '')
    if (!/^\d{6}$/.test(cleanOtp)) {
      setOtpError(t('go.errEnterSixDigits'))
      return
    }
    setActionBusy(true)
    setOtpError(null)
    setNotice(null)
    try {
      await verifyVisitorOtp({ visitorId: visitor.id, code: cleanOtp })
      setShowOtpForm(false)
      setOtpInput('')
      setOtpSentTo('')
      await loadProfile()
      setNotice('vp.otpVerified')
    } catch (err) {
      setOtpError(trErr(err?.message, 'vp.errOtp'))
    } finally {
      setActionBusy(false)
    }
  }

  async function handleConfirmRemove() {
    if (!visitor) return
    setActionBusy(true)
    setProfileError(null)
    try {
      await removeVisitor({ visitorId: visitor.id })
      navigate('/guard/visitor', { replace: true })
    } catch (err) {
      setProfileError({ raw: err?.message, fallback: 'vp.errRemove' })
      setActionBusy(false)
    }
  }

  const shieldVariant = visitor ? getShieldVariant(visitor) : null
  const isInside = Boolean(visitor?.activeVisit)
  const canReturnInHouses = Boolean(visitor && visitor.verifiedHouses.length > 0)
  const canReturnInGeneral = Boolean(
    visitor && !canReturnInHouses && visitor.isGeneralVisitor && visitor.otpVerified,
  )

  return (
    <GuardShell
      user={user}
      shifts={shifts}
      onRefreshShift={handleRefreshShift}
      activeNav="saved"
    >
      {!visitorId ? (
        <main className="flex-1 min-h-0 flex flex-col gap-3 p-4 overflow-hidden bg-[#F3F7FB]">
          <div className="shrink-0 flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold tracking-tight text-[#0B1F3A]">
              {t('vp.savedTitle')}
            </h2>
            {!isOnShift && (
              <span className="rounded-full bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-0.5 text-[10px] font-semibold text-[#92400E]">
                {t('common.readOnly')}
              </span>
            )}
          </div>

          <div className="shrink-0 flex gap-2">
            <input
              type="search"
              placeholder={t('vp.searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 min-w-0 min-h-10 rounded-xl border border-[#CFE0F0] bg-white px-3 py-2 text-xs font-medium text-[#0B1F3A] placeholder:text-[#475E7B]/55 focus:border-[#0C6BA3] focus:outline-none focus:ring-2 focus:ring-[#0C6BA3]/15"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="shrink-0 rounded-xl border border-[#CFE0F0] bg-white px-3 py-2 text-xs font-semibold text-[#0B1F3A]"
              >
                {t('common.clear')}
              </button>
            )}
          </div>

          {searchError && (
            <p
              role="alert"
              className="shrink-0 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-medium text-[#991B1B]"
            >
              {trErr(searchError.raw, searchError.fallback)}
            </p>
          )}

          <div className="flex-1 min-h-0 overflow-y-auto app-scroll flex flex-col gap-2 pr-0.5">
            {searchLoading ? (
              <p className="text-xs font-medium text-[#475E7B] py-8 text-center">
                {t('vp.searching')}
              </p>
            ) : results.length === 0 ? (
              <p className="text-xs font-medium text-[#475E7B] py-8 text-center">
                {t('vp.noMatch')}
              </p>
            ) : (
              results.map((item) => {
                const itemShield = getShieldVariant(item)
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(`/guard/visitor/${item.id}`)}
                    className="w-full text-left rounded-2xl border border-[#CFE0F0] bg-white p-3 flex items-center gap-3 hover:bg-[#EBF3FA]/60 active:scale-[0.99] transition shadow-xs"
                  >
                    <VisitorPhoto
                      path={item.photoUrl}
                      alt={item.name}
                      className="w-11 h-11 rounded-xl object-cover border border-[#CFE0F0] bg-[#EBF3FA] shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-sm text-[#0B1F3A] truncate">
                          {item.name}
                        </span>
                        {itemShield === 'green' || itemShield === 'gold' ? (
                          <GuardShieldIcon variant={itemShield} className="w-4 h-[18px] shrink-0" />
                        ) : (
                          <PendingStatusBadge />
                        )}
                      </div>
                      <p className="text-xs text-[#475E7B] truncate">
                        {item.occupation || item.purpose || t('common.visitor')} ·{' '}
                        <span className="tabular-nums">{item.phone || t('gh.noPhone')}</span>
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        item.activeVisit
                          ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                          : 'bg-[#EBF3FA] border-[#CFE0F0] text-[#475E7B]'
                      }`}
                    >
                      {item.activeVisit ? t('status.inside') : t('status.outside')}
                    </span>
                  </button>
                )
              })
            )}
          </div>

          <button
            type="button"
            onClick={() => navigate('/guard', { state: { view: 'home' } })}
            className="shrink-0 min-h-11 w-full rounded-xl border border-[#CFE0F0] bg-white text-[#0B1F3A] py-2.5 px-4 text-sm font-semibold hover:bg-[#EBF3FA]"
          >
            {t('gh.backToHome')}
          </button>
        </main>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#F3F7FB]">
          <div className="flex-1 min-h-0 overflow-y-auto app-scroll p-4 flex flex-col gap-3">
            <button
              type="button"
              onClick={() => navigate('/guard/visitor')}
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
              <span>{t('vp.allSavedVisitors')}</span>
            </button>
            {!isOnShift && (
              <p className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 text-xs font-medium text-[#92400E]">
                {t('vp.offShiftNotice')}
              </p>
            )}
            {profileLoading && (
              <p className="text-xs font-medium text-[#475E7B] py-8 text-center">
                {t('vp.loadingProfile')}
              </p>
            )}
            {profileError && (
              <p
                role="alert"
                className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-medium text-[#991B1B]"
              >
                {trErr(profileError.raw, profileError.fallback)}
              </p>
            )}
            {notice && (
              <p className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-2 text-xs font-medium text-[#065F46]">
                {t(notice)}
              </p>
            )}

            {!profileLoading && visitor && (
              <>
                <div className="rounded-2xl bg-white border border-[#CFE0F0] p-3.5 shadow-xs flex items-center gap-3.5">
                  <VisitorPhoto
                    path={visitor.photoUrl}
                    alt={visitor.name}
                    className="w-18 h-18 rounded-2xl object-cover border border-[#CFE0F0] bg-[#EBF3FA] shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h2 className="text-base font-bold text-[#0B1F3A] truncate">
                        {visitor.name}
                      </h2>
                      {shieldVariant === 'green' || shieldVariant === 'gold' ? (
                        <GuardShieldIcon variant={shieldVariant} className="w-5 h-6 shrink-0" />
                      ) : (
                        <PendingStatusBadge />
                      )}
                    </div>
                    <p className="text-xs font-medium text-[#475E7B]">
                      {visitor.occupation || visitor.purpose || t('common.visitor')}
                    </p>
                    <p className="text-xs font-semibold text-[#0B1F3A] tabular-nums mt-0.5">
                      {visitor.phone || t('common.phoneUnavailable')}
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl bg-white border border-[#CFE0F0] p-3.5 text-xs flex flex-col gap-2 text-[#0B1F3A] shadow-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#475E7B]">{t('vp.otpStatus')}</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        visitor.otpVerified
                          ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                          : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                      }`}
                    >
                      {visitor.otpVerified ? t('status.verified') : t('status.pending')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#475E7B]">{t('vp.currentStatus')}</span>
                    <span className="font-semibold">
                      {isInside
                        ? t('vp.insideSince', {
                            time: formatShortDateTime(
                              visitor.activeVisit.inAt || visitor.activeVisit.createdAt,
                              lang,
                            ),
                          })
                        : t('status.outside')}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium text-[#475E7B] shrink-0">
                      {t('vp.approvedFlats')}
                    </span>
                    <span className="font-semibold text-right">
                      {visitor.verifiedHouses.length > 0
                        ? visitor.verifiedHouses.map((h) => `${h.block}-${h.flat}`).join(', ')
                        : visitor.isGeneralVisitor
                          ? t('vp.generalVisit')
                          : t('vp.noneYet')}
                    </span>
                  </div>
                </div>

                {isOnShift && !visitor.otpVerified && (
                  <div className="rounded-2xl border border-[#CFE0F0] bg-white p-3.5 flex flex-col gap-2 shadow-xs">
                    {!showOtpForm ? (
                      <button
                        type="button"
                        onClick={() => {
                          setShowOtpForm(true)
                          setOtpError(null)
                          handleSendOtp()
                        }}
                        disabled={actionBusy}
                        className="min-h-10 w-full rounded-xl border border-[#CFE0F0] bg-[#EBF3FA] py-2 text-xs font-semibold text-[#0B1F3A] hover:bg-[#DCEBFA] disabled:opacity-50"
                      >
                        {t('vp.verifyOtpBtn')}
                      </button>
                    ) : (
                      <form onSubmit={handleVerifyOtpSubmit} className="flex flex-col gap-2">
                        {otpSending ? (
                          <p className="text-xs font-medium text-[#0C6BA3]">{t('go.sendingOtp')}</p>
                        ) : otpSentTo ? (
                          <p className="text-xs font-medium text-[#065F46]">
                            {t('go.sentTo', { phone: otpSentTo })}
                          </p>
                        ) : null}
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={otpInput}
                          onChange={(e) =>
                            setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          placeholder={t('go.otpPlaceholder')}
                          className="w-full rounded-xl border border-[#CFE0F0] bg-[#F8FBFE] px-3 py-2 text-center text-lg font-bold tracking-[0.25em] tabular-nums text-[#0B1F3A]"
                        />
                        <button
                          type="button"
                          onClick={handleSendOtp}
                          disabled={actionBusy || otpSending || otpResendCooldown > 0}
                          className="self-center text-xs font-semibold text-[#0C6BA3] hover:underline disabled:text-[#475E7B] disabled:no-underline disabled:opacity-70"
                        >
                          {otpSending
                            ? t('go.sendingOtp')
                            : otpResendCooldown > 0
                              ? t('go.resendIn', { seconds: otpResendCooldown })
                              : otpSentTo
                                ? t('go.resendOtp')
                                : t('go.sendOtpBtn')}
                        </button>
                        {otpError && (
                          <p role="alert" className="text-xs font-medium text-[#991B1B]">
                            {otpError}
                          </p>
                        )}
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setShowOtpForm(false)
                              setOtpInput('')
                              setOtpError(null)
                              setOtpSentTo('')
                            }}
                            className="flex-1 min-h-9 rounded-xl border border-[#CFE0F0] bg-white py-1.5 text-xs font-semibold text-[#0B1F3A]"
                          >
                            {t('common.cancel')}
                          </button>
                          <button
                            type="submit"
                            disabled={actionBusy}
                            className="flex-1 min-h-9 rounded-xl bg-[#0B1F3A] py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                          >
                            {actionBusy ? t('vp.verifying') : t('vp.confirmOtp')}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {residents.length > 0 && (
                  <div className="rounded-2xl border border-[#CFE0F0] bg-white p-3.5 flex flex-col gap-2 shadow-xs">
                    <p className="text-xs font-bold text-[#0B1F3A]">{t('vp.callResident')}</p>
                    <div className="flex flex-col gap-1.5">
                      {residents.map((r) =>
                        r.phone ? (
                          <a
                            key={`${r.houseId}-${r.userId}`}
                            href={`tel:${r.phone}`}
                            className="flex items-center gap-2 rounded-xl bg-[#EBF3FA] border border-[#CFE0F0] px-3 py-2 text-xs font-semibold text-[#0B1F3A]"
                          >
                            <PhoneGlyph className="w-3.5 h-3.5 text-[#0C6BA3]" />
                            <span className="truncate">
                              {r.name} ({r.block}-{r.flat})
                            </span>
                            <span className="ml-auto tabular-nums text-[#475E7B]">{r.phone}</span>
                          </a>
                        ) : (
                          <span
                            key={`${r.houseId}-${r.userId}`}
                            className="rounded-xl bg-[#F8FBFE] px-3 py-2 text-xs text-[#475E7B]"
                          >
                            {r.name} ({r.block}-{r.flat}) — {t('gh.noPhone')}
                          </span>
                        ),
                      )}
                    </div>
                  </div>
                )}

                {isOnShift && (
                  <div className="pt-1">
                    {!confirmRemove ? (
                      <button
                        type="button"
                        onClick={() => setConfirmRemove(true)}
                        disabled={actionBusy}
                        className="min-h-10 w-full rounded-xl border border-[#FECACA] bg-[#FEF2F2]/70 py-2 text-xs font-semibold text-[#991B1B] hover:bg-[#FEF2F2] disabled:opacity-50"
                      >
                        {t('vp.removeProfile')}
                      </button>
                    ) : (
                      <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 flex flex-col gap-2">
                        <p className="text-xs font-medium text-[#991B1B]">
                          {t('vp.confirmRemovePrompt', { name: visitor.name })}
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmRemove(false)}
                            className="flex-1 min-h-9 rounded-lg border border-[#CFE0F0] bg-white py-1.5 text-xs font-semibold text-[#0B1F3A]"
                          >
                            {t('common.cancel')}
                          </button>
                          <button
                            type="button"
                            onClick={handleConfirmRemove}
                            disabled={actionBusy}
                            className="flex-1 min-h-9 rounded-lg bg-[#B91C1C] py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                          >
                            {actionBusy ? t('common.removing') : t('vp.confirmRemove')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="shrink-0 p-3.5 border-t border-[#EBF3FA] bg-white flex flex-col gap-2">
            {isOnShift && visitor && isInside && (
              <button
                type="button"
                onClick={handleMarkOut}
                disabled={actionBusy}
                className="min-h-11 w-full rounded-xl border border-[#CFE0F0] bg-[#EBF3FA] text-[#0B1F3A] py-2.5 text-sm font-semibold hover:bg-[#DCEBFA] disabled:opacity-50"
              >
                {actionBusy ? t('common.updating') : t('gl.markOut')}
              </button>
            )}
            {isOnShift && visitor && !isInside && (canReturnInHouses || canReturnInGeneral) && (
              <button
                type="button"
                onClick={handleReturnIn}
                disabled={actionBusy}
                className="min-h-11 w-full rounded-xl bg-[#0B1F3A] text-white py-2.5 text-sm font-semibold hover:bg-[#153055] disabled:opacity-50"
              >
                {actionBusy ? t('common.updating') : t('gl.markIn')}
              </button>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => navigate('/guard/visitor')}
                className="flex-1 min-h-9 rounded-xl border border-[#CFE0F0] bg-white text-[#0B1F3A] py-2 text-xs font-semibold hover:bg-[#EBF3FA]"
              >
                {t('vp.allSavedVisitors')}
              </button>
              <button
                type="button"
                onClick={() => navigate('/guard', { state: { view: 'home' } })}
                className="flex-1 min-h-9 rounded-xl border border-[#CFE0F0] bg-white text-[#0B1F3A] py-2 text-xs font-semibold hover:bg-[#EBF3FA]"
              >
                {t('common.home')}
              </button>
            </div>
          </div>
        </div>
      )}
    </GuardShell>
  )
}
