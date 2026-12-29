import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/authHelpers.js'
import { useLanguage } from '../context/languageHelpers.js'
import { LogOutIcon } from './AppIcons.jsx'

export default function SignOutButton({ fullWidth = true }) {
  const { signOutUser } = useAuth()
  const { t, trErr } = useLanguage()
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function handleSignOut() {
    setBusy(true)
    setError(null)
    try {
      await signOutUser()
      navigate('/login', { replace: true })
    } catch (err) {
      setError(trErr(err?.message, 'common.signOutError'))
      setConfirming(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={`flex flex-col items-center gap-2 ${fullWidth ? 'w-full' : ''}`}>
      {confirming ? (
        <div
          role="group"
          aria-label={t('common.signOutConfirmTitle')}
          className="w-full rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 flex flex-col gap-2.5 items-center"
        >
          <p className="text-xs font-semibold text-[#991B1B] text-center">
            {t('common.signOutConfirmTitle')}
          </p>
          <div className="flex w-full gap-2">
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={busy}
              className="flex-1 min-h-9 rounded-lg bg-white border border-[#CFE0F0] px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] hover:bg-[#F3F7FB] transition focus-ring disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              disabled={busy}
              className="flex-1 min-h-9 rounded-lg bg-[#B91C1C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#991B1B] transition focus-ring disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {busy ? t('common.signingOut') : t('common.signOutConfirmBtn')}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setError(null)
            setConfirming(true)
          }}
          disabled={busy}
          className={`${
            fullWidth ? 'w-full' : ''
          } inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2]/70 px-4 py-2 text-sm font-semibold text-[#991B1B] hover:bg-[#FEF2F2] active:scale-[0.99] transition focus-ring disabled:opacity-50 disabled:cursor-not-allowed`}
        >
          <LogOutIcon className="w-4 h-4 shrink-0" />
          <span>{t('common.signOut')}</span>
        </button>
      )}
      {error && (
        <p
          role="alert"
          className="w-full rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-semibold text-[#991B1B]"
        >
          {error}
        </p>
      )}
    </div>
  )
}
