import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarIcon, ClockIcon, KeyIcon, RefreshIcon, UsersIcon } from '../../components/AppIcons.jsx'
import AppShell from '../../components/AppShell.jsx'
import ShareSocietyCode from '../../components/ShareSocietyCode.jsx'
import { useAuth } from '../../context/authHelpers.js'
import { useLanguage } from '../../context/languageHelpers.js'
import {
  getSignedPhotoUrl,
  listJoinRequests,
  removeSocietyMember,
  respondToJoin,
} from '../../services/index.js'

function MemberPhoto({ path, alt }) {
  const [url, setUrl] = useState(null)

  useEffect(() => {
    if (!path) return
    let cancelled = false
    getSignedPhotoUrl({ path })
      .then((res) => {
        if (!cancelled) setUrl(res.url)
      })
      .catch(() => {
        if (!cancelled) setUrl(null)
      })
    return () => {
      cancelled = true
    }
  }, [path])

  if (!url) return null
  return (
    <img
      src={url}
      alt={alt}
      className="w-16 h-16 object-cover rounded-xl border border-[#CFE0F0] bg-[#EBF3FA] shrink-0"
    />
  )
}

function getStatusBadgeClass(status) {
  switch (status) {
    case 'approved':
      return 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
    case 'rejected':
      return 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
    default:
      return 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
  }
}

export default function JoinRequests() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { t, trErr } = useLanguage()
  const societyId = user?.societyId
  const [activeView, setActiveView] = useState('requests') // 'requests' | 'code'
  const [statusFilter, setStatusFilter] = useState('pending')
  const [requests, setRequests] = useState([])
  const [notes, setNotes] = useState({})
  const [loading, setLoading] = useState(true)
  const [actingId, setActingId] = useState(null)
  const [confirmRemoveUserId, setConfirmRemoveUserId] = useState(null)
  const [error, setError] = useState(null)
  const [feedback, setFeedback] = useState(null)

  const loadRequests = useCallback(async () => {
    if (!societyId) return
    setLoading(true)
    setError(null)
    try {
      const result = await listJoinRequests({
        societyId,
        status: statusFilter,
      })
      setRequests(result.requests)
    } catch (err) {
      setError({ raw: err?.message, fallback: 'secJoin.errLoad' })
    } finally {
      setLoading(false)
    }
  }, [societyId, statusFilter])

  useEffect(() => {
    if (!societyId) return
    let cancelled = false
    listJoinRequests({
      societyId,
      status: statusFilter,
    })
      .then((result) => {
        if (!cancelled) {
          setRequests(result.requests)
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError({ raw: err?.message, fallback: 'secJoin.errLoad' })
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [societyId, statusFilter])

  async function handleRespond(requestId, decision) {
    setActingId(requestId)
    setError(null)
    setFeedback(null)
    try {
      await respondToJoin({
        requestId,
        decision,
        note: notes[requestId] || null,
      })
      setFeedback(
        decision === 'approve' ? 'secJoin.feedbackApproved' : 'secJoin.feedbackRejected',
      )
      setNotes((prev) => ({ ...prev, [requestId]: '' }))
      await loadRequests()
    } catch (err) {
      setError({ raw: err?.message, fallback: 'secJoin.errUpdate' })
    } finally {
      setActingId(null)
    }
  }

  async function handleRemoveMember(req) {
    setActingId(req.id)
    setError(null)
    setFeedback(null)
    try {
      await removeSocietyMember({ societyId, userId: req.userId })
      setConfirmRemoveUserId(null)
      setFeedback('secJoin.feedbackRemoved')
      await loadRequests()
    } catch (err) {
      setError({ raw: err?.message, fallback: 'secJoin.errRemoveMember' })
      setConfirmRemoveUserId(null)
    } finally {
      setActingId(null)
    }
  }

  const visibleRequests = requests.filter((req) => req.userId !== user?.id)

  const navItems = [
    { id: 'requests', label: t('nav.sec.joinRequests'), icon: UsersIcon },
    { id: 'appoint', label: t('nav.sec.appointGuard'), icon: CalendarIcon },
    { id: 'assigned', label: t('nav.sec.guardShifts'), icon: ClockIcon },
    { id: 'code', label: t('nav.sec.societyCode'), icon: KeyIcon },
  ]

  function handleSelectNav(id) {
    if (id === 'appoint') {
      navigate('/secretary/guard-shifts', { state: { view: 'appoint' } })
      return
    }
    if (id === 'assigned') {
      navigate('/secretary/guard-shifts', { state: { view: 'assigned' } })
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
      <div className="p-4 pb-8 flex flex-col gap-4">
        {activeView === 'code' ? (
          <>
            <div>
              <h2 className="text-lg font-bold tracking-tight text-[#0B1F3A]">
                {t('nav.sec.societyCode')}
              </h2>
            </div>
            <ShareSocietyCode
              societyId={societyId}
              societyName={user?.societyName}
              societyCode={user?.societyCode}
              allowRegenerate
            />
          </>
        ) : (
          <>
            {/* Section Header */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-lg font-bold tracking-tight text-[#0B1F3A]">
                  {t('secJoin.title')}
                </h2>
                <p className="text-xs text-[#475E7B] mt-0.5 leading-relaxed">
                  {t('secJoin.subtitle')}
                </p>
              </div>
              <button
                type="button"
                onClick={loadRequests}
                disabled={loading}
                aria-label={t('common.refresh')}
                title={t('common.refresh')}
                className="shrink-0 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#0C6BA3] border border-[#0C6BA3] text-white hover:bg-[#095885] active:scale-95 transition focus-ring disabled:opacity-50"
              >
                <RefreshIcon className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Compact Join Code Card */}
            <ShareSocietyCode
              societyId={societyId}
              societyName={user?.societyName}
              societyCode={user?.societyCode}
              allowRegenerate
            />

            {/* Requests Card */}
            <section className="rounded-2xl bg-white border border-[#CFE0F0] p-4 shadow-xs flex flex-col gap-3.5">
              {/* Clean Filter Segmented Tabs */}
              <div
                role="tablist"
                aria-label={t('secJoin.statusLabel')}
                className="grid grid-cols-4 gap-1 rounded-xl bg-[#EBF3FA] p-1 border border-[#CFE0F0]"
              >
                {['pending', 'approved', 'rejected', 'all'].map((status) => (
                  <button
                    key={status}
                    type="button"
                    role="tab"
                    aria-selected={statusFilter === status}
                    onClick={() => setStatusFilter(status)}
                    className={`rounded-lg py-1.5 px-1 text-[11px] font-semibold truncate transition focus-ring ${
                      statusFilter === status
                        ? 'bg-[#0B1F3A] text-white shadow-xs'
                        : 'text-[#475E7B] hover:text-[#0B1F3A]'
                    }`}
                  >
                    {t(`status.${status}`)}
                  </button>
                ))}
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
                <p className="rounded-xl bg-[#F8FBFE] border border-[#EBF3FA] px-4 py-6 text-xs font-medium text-[#475E7B] text-center">
                  {t('secJoin.loading')}
                </p>
              ) : visibleRequests.length === 0 ? (
                <p className="rounded-xl bg-[#F8FBFE] border border-[#EBF3FA] px-4 py-6 text-xs font-medium text-[#475E7B] text-center">
                  {statusFilter === 'all'
                    ? t('secJoin.empty')
                    : t('secJoin.emptyFiltered', { status: t(`status.${statusFilter}`) })}
                </p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {visibleRequests.map((req) => {
                    const isSelf = req.userId === user?.id
                    const isBusy = actingId === req.id
                    return (
                      <li
                        key={req.id}
                        className="rounded-xl bg-[#F8FBFE] border border-[#CFE0F0] p-3.5 flex flex-col gap-3"
                      >
                        <div className="flex gap-3 items-start">
                          {req.photoPath && <MemberPhoto path={req.photoPath} alt={req.name} />}
                          <div className="flex-1 min-w-0 flex flex-col gap-1">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-bold text-[#0B1F3A] break-words">
                                {req.name}
                              </p>
                              <span
                                className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getStatusBadgeClass(req.status)}`}
                              >
                                {t(`status.${req.status}`)}
                              </span>
                            </div>

                            <p className="text-xs font-medium text-[#0C6BA3]">
                              {t(`role.${req.requestedRole}`)}
                            </p>

                            {req.phone && (
                              <p className="text-xs text-[#475E7B] tabular-nums">
                                {t('common.phone')}: {req.phone}
                              </p>
                            )}
                            {req.block && req.flat && (
                              <p className="text-xs font-medium text-[#0B1F3A]">
                                {t('common.flat')}: {req.block}-{req.flat}
                              </p>
                            )}
                            {req.residentsCount != null && (
                              <p className="text-xs text-[#475E7B]">
                                {t('secJoin.residentsCount', { count: req.residentsCount })}
                              </p>
                            )}
                            {req.note && (
                              <p className="text-xs text-[#475E7B]">
                                {t('common.note')}: {req.note}
                              </p>
                            )}
                          </div>
                        </div>

                        {!isSelf && (
                          <div className="flex flex-col gap-2 pt-2 border-t border-[#EBF3FA]">
                            {req.status === 'approved' ? (
                              confirmRemoveUserId === req.userId ? (
                                <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-2.5 flex flex-col gap-2">
                                  <p className="text-xs font-medium text-[#991B1B]">
                                    {t('secJoin.removeMemberConfirm', { name: req.name })}
                                  </p>
                                  <div className="grid grid-cols-2 gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setConfirmRemoveUserId(null)}
                                      disabled={isBusy}
                                      className="min-h-8 rounded-lg bg-white border border-[#CFE0F0] px-2.5 py-1 text-xs font-semibold text-[#0B1F3A]"
                                    >
                                      {t('common.cancel')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveMember(req)}
                                      disabled={isBusy}
                                      className="min-h-8 rounded-lg bg-[#B91C1C] px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
                                    >
                                      {isBusy ? t('common.removing') : t('secJoin.removeMember')}
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmRemoveUserId(req.userId)}
                                  disabled={isBusy}
                                  className="min-h-9 w-full rounded-xl bg-white border border-[#FECACA] px-3 py-1.5 text-xs font-semibold text-[#991B1B] hover:bg-[#FEF2F2] transition focus-ring disabled:opacity-50"
                                >
                                  {t('secJoin.removeMember')}
                                </button>
                              )
                            ) : (
                              <>
                                <input
                                  type="text"
                                  placeholder={t('common.optionalNote')}
                                  value={notes[req.id] || ''}
                                  onChange={(e) =>
                                    setNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                                  }
                                  disabled={isBusy}
                                  className="min-h-9 w-full rounded-lg border border-[#CFE0F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0B1F3A] placeholder:text-[#475E7B]/55 focus:border-[#0C6BA3] focus:outline-none focus:ring-2 focus:ring-[#0C6BA3]/15 disabled:opacity-60"
                                />
                                <div className="grid grid-cols-2 gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleRespond(req.id, 'approve')}
                                    disabled={isBusy}
                                    className="min-h-10 rounded-xl bg-[#0B1F3A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#153055] active:scale-[0.99] transition focus-ring disabled:opacity-45"
                                  >
                                    {isBusy ? t('common.saving') : t('secJoin.approve')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRespond(req.id, 'reject')}
                                    disabled={isBusy || req.status === 'rejected'}
                                    className="min-h-10 rounded-xl bg-white border border-[#CFE0F0] px-3 py-2 text-xs font-semibold text-[#0B1F3A] hover:bg-[#FEF2F2] hover:border-[#FECACA] hover:text-[#991B1B] active:scale-[0.99] transition focus-ring disabled:opacity-45"
                                  >
                                    {isBusy ? t('common.saving') : t('secJoin.reject')}
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  )
}
