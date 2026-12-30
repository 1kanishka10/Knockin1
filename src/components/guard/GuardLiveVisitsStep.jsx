import { useState } from 'react'
import { useLanguage } from '../../context/languageHelpers.js'
import { RefreshIcon } from '../AppIcons.jsx'
import VisitorPhoto from '../VisitorPhoto.jsx'
import { formatShortDateTime, translateOccupation } from './guardHelpers.js'
import { GuardShieldIcon, PhoneGlyph } from './GuardIcons.jsx'

function getHouseChipClass(status) {
  switch (status) {
    case 'approved':
      return 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
    case 'rejected':
      return 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
    case 'unexpected':
      return 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
    default:
      return 'bg-[#EBF3FA] border-[#CFE0F0] text-[#0B1F3A]'
  }
}

function getHouseStatusText(status, t) {
  switch (status) {
    case 'approved':
      return t('status.approved')
    case 'rejected':
      return t('status.declined')
    case 'unexpected':
      return t('status.alert')
    default:
      return t('status.waiting')
  }
}

function getVisitDecision(visit, t) {
  if (visit.visitType === 'general') {
    return visit.visitorOtpVerified
      ? { canMarkIn: true, note: t('gl.noteOtpVerified') }
      : { canMarkIn: false, note: t('gl.noteOtpRequired') }
  }
  const houses = visit.houses || []
  const anyApproved = houses.some((h) => h.status === 'approved')
  const anyUnexpected = houses.some((h) => h.status === 'unexpected')
  const allNo =
    houses.length > 0 && houses.every((h) => h.status === 'rejected' || h.status === 'unexpected')

  if (anyApproved) {
    const flats = houses
      .filter((h) => h.status === 'approved')
      .map((h) => `${h.block}-${h.flat}`)
      .join(', ')
    return {
      canMarkIn: true,
      note: anyUnexpected
        ? t('gl.noteApprovedAlert', { flats })
        : t('gl.noteApproved', { flats }),
    }
  }
  if (allNo) {
    return {
      canMarkIn: false,
      note: anyUnexpected ? t('gl.noteUnexpected') : t('gl.noteDeclined'),
    }
  }
  return {
    canMarkIn: false,
    note: anyUnexpected ? t('gl.noteWaitingAlert') : t('gl.noteWaiting'),
  }
}

export default function GuardLiveVisitsStep({
  visits,
  loading,
  error,
  notice,
  userIsOnShift,
  actionVisitId,
  residentsByVisit,
  onRefresh,
  onMarkIn,
  onMarkOut,
  onLoadResidents,
  onNewVisitor,
  onOpenVisit,
}) {
  const { lang, t } = useLanguage()
  const [filter, setFilter] = useState('all')
  const [selectedSnapshot, setSelectedSnapshot] = useState(null)

  const filteredVisits = (visits || []).filter((visit) => {
    if (filter === 'waiting') return visit.gateStatus === 'waiting'
    if (filter === 'in') return visit.gateStatus === 'in'
    return true
  })

  const waitingCount = (visits || []).filter((v) => v.gateStatus === 'waiting').length
  const insideCount = (visits || []).filter((v) => v.gateStatus === 'in').length

  if (selectedSnapshot) {
    const isGeneralSnap = selectedSnapshot.visitType === 'general'
    const housesSnap = selectedSnapshot.houses || []
    return (
      <main className="flex-1 min-h-0 flex flex-col gap-3 p-4 overflow-hidden">
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <VisitorPhoto
              path={selectedSnapshot.visitorPhotoPath}
              alt={selectedSnapshot.visitorName}
              className="w-20 h-20 rounded-[14px] object-cover border-2 border-[#93C5FD] bg-[#DCEEFF] shrink-0"
            />
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-bold text-[#0B1F3A] truncate">
                {selectedSnapshot.visitorName}
              </h2>
              <p className="text-xs font-medium text-[#0B1F3A]/80">
                {translateOccupation(selectedSnapshot.purpose, t) || t('gui.visitorFallback')}
              </p>
              <p className="text-xs font-semibold text-[#0B1F3A] tabular-nums mt-0.5">
                {selectedSnapshot.visitorPhone || t('gui.phoneNotProvided')}
              </p>
            </div>
          </div>

          <div className="rounded-[14px] bg-[#DCEEFF] border border-[#93C5FD] p-3 text-xs flex flex-col gap-1.5 text-[#0B1F3A]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold">{t('gui.otpStatus')}</span>
              <span className="font-semibold">
                {selectedSnapshot.visitorOtpVerified ? t('status.verified') : t('status.pending')}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold">{t('gui.currentStatus')}</span>
              <span className="font-semibold capitalize">{selectedSnapshot.gateStatus}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold">{t('gui.destination')}</span>
              <span className="font-semibold text-right">
                {isGeneralSnap
                  ? t('gui.generalVisit')
                  : housesSnap.map((h) => `${h.block}-${h.flat}`).join(', ') || t('gui.noneYet')}
              </span>
            </div>
            <p className="text-[11px] text-[#0B1F3A]/70 pt-1 border-t border-[#93C5FD]/50">
              {formatShortDateTime(selectedSnapshot.createdAt, lang)}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSelectedSnapshot(null)}
          className="shrink-0 w-full rounded-[12px] border-2 border-[#16a34a] bg-[#16a34a] text-white py-2.5 px-4 text-sm font-bold hover:brightness-95 active:scale-[0.99] transition"
        >
          {t('common.back')}
        </button>
      </main>
    )
  }

  return (
    <main className="flex-1 min-h-0 flex flex-col gap-3 p-4 overflow-hidden bg-[#F3F7FB]">
      <div className="shrink-0 flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold tracking-tight text-[#0B1F3A]">{t('gl.title')}</h2>
        <button
          type="button"
          onClick={onRefresh}
          aria-label={t('common.refresh')}
          title={t('common.refresh')}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#0C6BA3] bg-[#0C6BA3] text-white hover:bg-[#095885] active:scale-95 transition focus-ring"
        >
          <RefreshIcon className="w-4 h-4" />
        </button>
      </div>

      {/* Uniform Segmented Filter Tabs */}
      <div className="shrink-0 grid grid-cols-3 gap-1 rounded-xl bg-[#EBF3FA] p-1 border border-[#CFE0F0]">
        {[
          { id: 'all', label: t('gl.filterAll', { count: visits.length }) },
          { id: 'waiting', label: t('gl.filterWaiting', { count: waitingCount }) },
          { id: 'in', label: t('gl.filterInside', { count: insideCount }) },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition focus-ring ${
              filter === item.id
                ? 'bg-[#0B1F3A] text-white shadow-xs'
                : 'text-[#475E7B] hover:text-[#0B1F3A]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {!userIsOnShift && (
        <p className="shrink-0 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 text-xs font-medium text-[#92400E]">
          {t('gl.offShiftHint')}
        </p>
      )}
      {notice && (
        <p className="shrink-0 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-2 text-xs font-medium text-[#065F46]">
          {notice}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="shrink-0 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-medium text-[#991B1B]"
        >
          {error}
        </p>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto app-scroll flex flex-col gap-2.5 pr-0.5">
        {loading ? (
          <p className="text-xs font-medium text-[#475E7B] py-8 text-center">{t('gl.loading')}</p>
        ) : filteredVisits.length === 0 ? (
          <p className="text-xs font-medium text-[#475E7B] py-8 text-center">
            {filter === 'all' ? t('gl.emptyAll') : t('gl.emptyFiltered')}
          </p>
        ) : (
          filteredVisits.map((visit) => {
            const decision = getVisitDecision(visit, t)
            const busy = actionVisitId === visit.id
            const isGeneral = visit.visitType === 'general'
            const houses = visit.houses || []
            const isApproved = isGeneral
              ? true
              : houses.some((h) => h.status === 'approved')
            const shieldVariant =
              isApproved && visit.visitorOtpVerified
                ? 'green'
                : isApproved
                  ? 'gold'
                  : 'red'
            const shieldTitle =
              shieldVariant === 'green'
                ? t('badge.complete')
                : shieldVariant === 'gold'
                  ? t('badge.residentVerified')
                  : t('badge.noApproval')
            const residents = residentsByVisit[visit.id]

            const handleCardClick = () => {
              if (visit.visitorId && typeof onOpenVisit === 'function') {
                onOpenVisit(visit)
              } else {
                setSelectedSnapshot(visit)
              }
            }

            return (
              <article
                key={visit.id}
                onClick={handleCardClick}
                className="rounded-2xl border border-[#CFE0F0] bg-white p-3 shadow-xs flex flex-col gap-2.5 cursor-pointer"
              >
                <div className="flex items-start gap-2.5">
                  <VisitorPhoto
                    path={visit.visitorPhotoPath}
                    alt={visit.visitorName}
                    className="w-11 h-11 rounded-xl object-cover border border-[#CFE0F0] bg-[#EBF3FA] shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-sm leading-tight text-[#0B1F3A] truncate">
                      {visit.visitorName}
                    </p>
                    <p className="text-xs text-[#475E7B] truncate mt-0.5">
                      {visit.purpose}
                      {isGeneral ? ` · ${t('gh.generalVisit')}` : ''}
                    </p>
                    <p className="text-[11px] text-[#475E7B]/85 mt-0.5 tabular-nums">
                      {formatShortDateTime(visit.createdAt, lang)}
                      {visit.gateStatus === 'in' && (
                        <span className="ml-1.5 font-semibold text-[#065F46]">
                          ·{' '}
                          {visit.visitorOtpVerified
                            ? t('gl.insideVerified')
                            : t('gl.insideUnverified')}
                        </span>
                      )}
                      {visit.gateStatus === 'out' && (
                        <span className="ml-1.5 inline-flex items-center rounded-full bg-[#FEF2F2] border border-[#FECACA] px-1.5 py-0 text-[10px] font-semibold text-[#991B1B]">
                          {t('status.out')}
                        </span>
                      )}
                    </p>
                  </div>

                  {shieldVariant ? (
                    <GuardShieldIcon
                      variant={shieldVariant}
                      className="w-5 h-6 shrink-0"
                      title={shieldTitle}
                    />
                  ) : (
                    <span className="shrink-0 rounded-full bg-[#EBF3FA] border border-[#CFE0F0] px-2 py-0.5 text-[10px] font-semibold text-[#0B1F3A]">
                      {t(`status.${visit.gateStatus}`)}
                    </span>
                  )}
                </div>

                {!isGeneral && (visit.houses || []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {visit.houses.map((h) => (
                      <span
                        key={h.houseId}
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getHouseChipClass(h.status)}`}
                      >
                        {h.block}-{h.flat}: {getHouseStatusText(h.status, t)}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 text-[11px] pt-2 border-t border-[#EBF3FA]">
                  <span className="text-[#475E7B] font-medium truncate">{decision.note}</span>
                  {userIsOnShift && visit.gateStatus === 'waiting' && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isGeneral && !residents && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onLoadResidents(visit.id)
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#CFE0F0] bg-[#EBF3FA] px-2.5 py-1 font-semibold text-[#0B1F3A] hover:bg-[#DCEBFA]"
                        >
                          <PhoneGlyph className="w-3 h-3" />
                          <span>{t('gl.call')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onMarkIn(visit)
                        }}
                        disabled={busy || !decision.canMarkIn}
                        className="rounded-lg bg-[#0B1F3A] px-2.5 py-1 font-semibold text-white hover:bg-[#153055] disabled:opacity-40"
                      >
                        {busy ? '…' : t('gl.markIn')}
                      </button>
                    </div>
                  )}
                  {userIsOnShift && visit.gateStatus === 'in' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onMarkOut(visit)
                      }}
                      disabled={busy}
                      className="shrink-0 rounded-lg border border-[#CFE0F0] bg-[#EBF3FA] px-2.5 py-1 font-semibold text-[#0B1F3A] hover:bg-[#DCEBFA] disabled:opacity-40"
                    >
                      {busy ? '…' : t('gl.markOut')}
                    </button>
                  )}
                </div>

                {Array.isArray(residents) && residents.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#EBF3FA]">
                    {residents.map((r) =>
                      r.phone ? (
                        <a
                          key={`${r.houseId}-${r.userId}`}
                          href={`tel:${r.phone}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#EBF3FA] border border-[#CFE0F0] px-2.5 py-1 text-[11px] font-semibold text-[#0B1F3A]"
                        >
                          <PhoneGlyph className="w-3 h-3 text-[#0C6BA3]" />
                          <span>
                            {r.block}-{r.flat} {r.name}
                          </span>
                        </a>
                      ) : (
                        <span
                          key={`${r.houseId}-${r.userId}`}
                          className="rounded-lg bg-[#F8FBFE] px-2.5 py-1 text-[11px] text-[#475E7B]"
                        >
                          {r.block}-{r.flat} {r.name} ({t('gh.noPhone')})
                        </span>
                      ),
                    )}
                  </div>
                )}
              </article>
            )
          })
        )}
      </div>

      <button
        type="button"
        onClick={onNewVisitor}
        className="shrink-0 min-h-11 w-full rounded-xl bg-[#0B1F3A] text-white py-2.5 px-4 text-sm font-semibold hover:bg-[#153055] active:scale-[0.99] transition focus-ring"
      >
        {t('gh.newVisitor')}
      </button>
    </main>
  )
}
