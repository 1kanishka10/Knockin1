import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { RefreshIcon } from '../components/AppIcons.jsx'
import LanguageToggle from '../components/LanguageToggle.jsx'
import SignOutButton from '../components/SignOutButton.jsx'
import { useAuth } from '../context/authHelpers.js'
import { useLanguage } from '../context/languageHelpers.js'
import { cancelMyJoinRequest } from '../services/index.js'

export default function PendingApproval() {
  const navigate = useNavigate()
  const { user, refreshUser } = useAuth()
  const { t, trErr } = useLanguage()
  const [refreshing, setRefreshing] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [error, setError] = useState(null)

  const isRejected = user?.membershipStatus === 'rejected'

  async function handleRefresh() {
    setRefreshing(true)
    setError(null)
    try {
      await refreshUser()
    } catch (err) {
      setError({ raw: err?.message, fallback: 'pa.errRefresh' })
    } finally {
      setRefreshing(false)
    }
  }

  async function handleCancelRequest() {
    setCancelling(true)
    setError(null)
    try {
      await cancelMyJoinRequest()
      await refreshUser()
      navigate('/create-or-join', { replace: true })
    } catch (err) {
      setError({ raw: err?.message, fallback: 'pa.errCancel' })
      setConfirmCancel(false)
    } finally {
      setCancelling(false)
    }
  }

  return (
    <main className="h-dvh w-full bg-[#F3F7FB] flex flex-col overflow-y-auto app-scroll">
      <header className="relative shrink-0 overflow-hidden bg-[#0B1F3A] px-5 pt-4 pb-12 rounded-b-[2rem]">
        <div className="relative flex justify-end mb-3">
          <LanguageToggle variant="header" />
        </div>
        <div className="relative flex flex-col items-center gap-2 text-center">
          <img
            src="/knockin-logo-white.png"
            alt={t('brand.name')}
            className="h-24 w-auto object-contain drop-shadow-[0_10px_24px_rgba(0,0,0,0.28)]"
          />
          <h1 className="text-xl font-bold tracking-tight text-white">
            {isRejected ? t('pa.titleRejected') : t('pa.titlePending')}
          </h1>
        </div>
      </header>

      <section className="relative -mt-6 mx-4 mb-6 rounded-2xl bg-white border border-[#CFE0F0] p-5 shadow-sm flex flex-col gap-4">
        <p
          className={
            isRejected
              ? 'rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-sm font-medium text-[#991B1B] leading-relaxed'
              : 'rounded-xl bg-[#EBF3FA] border border-[#CFE0F0] px-4 py-3 text-sm font-medium text-[#0B1F3A] leading-relaxed'
          }
        >
          {isRejected ? t('pa.rejectedMsg') : t('pa.pendingMsg')}
        </p>

        {(user?.role || user?.membershipNote) && (
          <div className="rounded-xl bg-[#F8FBFE] border border-[#EBF3FA] px-3.5 py-3 flex flex-col gap-1.5 text-xs text-[#0B1F3A]">
            {user?.role && (
              <p>
                <span className="font-medium text-[#475E7B]">{t('pa.requestedRole')} </span>
                <span className="font-semibold">{t(`role.${user.role}`)}</span>
              </p>
            )}
            {user?.membershipNote && (
              <p>
                <span className="font-medium text-[#475E7B]">{t('pa.noteFromSecretary')} </span>
                <span className="font-semibold">{user.membershipNote}</span>
              </p>
            )}
          </div>
        )}

        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing || cancelling}
            aria-label={t('pa.refreshStatus')}
            title={t('pa.refreshStatus')}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#EBF3FA] border border-[#CFE0F0] text-[#0B1F3A] hover:bg-[#DCEBFA] active:scale-[0.97] transition focus-ring disabled:opacity-50"
          >
            <RefreshIcon className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {isRejected ? (
          <Link
            to="/join-society"
            className="flex min-h-12 w-full items-center justify-center rounded-xl bg-[#0B1F3A] px-5 py-3 text-sm font-semibold text-white hover:bg-[#153055] active:scale-[0.99] transition focus-ring"
          >
            {t('pa.applyAgain')}
          </Link>
        ) : confirmCancel ? (
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 flex flex-col gap-2.5">
            <p className="text-xs font-medium text-[#991B1B] text-center">
              {t('pa.cancelConfirm')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmCancel(false)}
                disabled={cancelling}
                className="min-h-9 rounded-lg bg-white border border-[#CFE0F0] px-3 py-1.5 text-xs font-semibold text-[#0B1F3A]"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={handleCancelRequest}
                disabled={cancelling}
                className="min-h-9 rounded-lg bg-[#B91C1C] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                {cancelling ? t('pa.cancelling') : t('pa.cancelRequest')}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmCancel(true)}
            disabled={refreshing}
            className="min-h-10 w-full rounded-xl bg-white border border-[#CFE0F0] px-4 py-2 text-xs font-semibold text-[#475E7B] hover:bg-[#FEF2F2] hover:border-[#FECACA] hover:text-[#991B1B] transition focus-ring"
          >
            {t('pa.cancelRequest')}
          </button>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2.5 text-xs font-medium text-[#991B1B]"
          >
            {trErr(error.raw, error.fallback)}
          </p>
        )}

        <div className="pt-2 border-t border-[#EBF3FA]">
          <SignOutButton />
        </div>
      </section>
    </main>
  )
}
