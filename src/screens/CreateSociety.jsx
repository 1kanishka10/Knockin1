import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import LanguageToggle from '../components/LanguageToggle.jsx'
import SignOutButton from '../components/SignOutButton.jsx'
import { useAuth } from '../context/authHelpers.js'
import { useLanguage } from '../context/languageHelpers.js'
import { createSociety } from '../services/index.js'

const INPUT_CLASS =
  'min-h-11 w-full rounded-xl border border-[#CFE0F0] bg-[#F8FBFE] px-3.5 py-2.5 text-sm font-medium text-[#0B1F3A] placeholder:text-[#475E7B]/55 focus:border-[#0C6BA3] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#0C6BA3]/15 disabled:opacity-60 transition'

export default function CreateSociety() {
  const navigate = useNavigate()
  const { user, refreshUser } = useAuth()
  const { t, trErr } = useLanguage()

  const [userName, setUserName] = useState(user?.name || '')
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [totalFlats, setTotalFlats] = useState('')
  const [secretaryFlat, setSecretaryFlat] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  async function handleSubmit(event) {
    event.preventDefault()
    setLoading(true)
    setError(null)
    try {
      await createSociety({
        userName,
        name,
        address,
        totalFlats: totalFlats === '' ? 0 : Number(totalFlats),
        secretaryFlat: secretaryFlat || null,
      })
      await refreshUser()
      navigate('/secretary/join-requests', { replace: true })
    } catch (err) {
      setError(err?.message || '')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="h-dvh w-full bg-[#F3F7FB] flex flex-col overflow-y-auto app-scroll">
      <header className="relative shrink-0 overflow-hidden bg-[#0B1F3A] px-4 pt-3.5 pb-10 rounded-b-[2rem]">
        <div className="flex items-center justify-between gap-2 mb-3">
          <Link
            to="/create-or-join"
            className="inline-flex h-9 items-center gap-1 rounded-xl bg-white/10 px-2.5 text-xs font-semibold text-white hover:bg-white/18 transition focus-ring"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
            <span>{t('common.back')}</span>
          </Link>
          <LanguageToggle variant="header" />
        </div>
        <h1 className="text-xl font-bold tracking-tight text-white">{t('cs.title')}</h1>
        <p className="mt-1 text-xs font-normal text-[#CBE0F5] leading-relaxed">
          {t('cs.subtitle')}
        </p>
      </header>

      <div className="relative -mt-5 px-4 pb-8 flex flex-col gap-4">
        <section className="rounded-2xl bg-white border border-[#CFE0F0] p-5 shadow-sm flex flex-col gap-4">
          {user?.phone && (
            <p className="rounded-xl bg-[#EBF3FA] border border-[#CFE0F0] px-3 py-2 text-xs font-medium text-[#0B1F3A] tabular-nums">
              {t('cs.verifiedPhone', { phone: user.phone })}
            </p>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-[#0B1F3A]">{t('cs.yourName')}</span>
              <input
                type="text"
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                placeholder={t('cs.yourNamePlaceholder')}
                disabled={loading}
                required
                className={INPUT_CLASS}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-[#0B1F3A]">{t('cs.societyName')}</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('cs.societyNamePlaceholder')}
                disabled={loading}
                required
                className={INPUT_CLASS}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-[#0B1F3A]">{t('cs.societyAddress')}</span>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={t('cs.societyAddressPlaceholder')}
                disabled={loading}
                required
                className={INPUT_CLASS}
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-[#0B1F3A]">{t('cs.totalFlats')}</span>
                <input
                  type="number"
                  min="0"
                  value={totalFlats}
                  onChange={(e) => setTotalFlats(e.target.value)}
                  disabled={loading}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-[#0B1F3A]">{t('cs.yourFlat')}</span>
                <input
                  type="text"
                  value={secretaryFlat}
                  onChange={(e) => setSecretaryFlat(e.target.value)}
                  placeholder={t('cs.yourFlatPlaceholder')}
                  disabled={loading}
                  className={INPUT_CLASS}
                />
              </label>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="mt-1 min-h-12 w-full rounded-xl bg-[#0B1F3A] px-5 py-3 text-sm font-semibold text-white hover:bg-[#153055] active:scale-[0.99] transition focus-ring disabled:opacity-50"
            >
              {loading ? t('cs.submitting') : t('cs.submit')}
            </button>
          </form>

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2.5 text-xs font-medium text-[#991B1B]"
            >
              {trErr(error, 'cs.errCreate')}
            </p>
          )}
        </section>

        <SignOutButton />
      </div>
    </main>
  )
}
