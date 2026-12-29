import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import LanguageToggle from '../components/LanguageToggle.jsx'
import LiveCamera from '../components/LiveCamera.jsx'
import SignOutButton from '../components/SignOutButton.jsx'
import { useAuth } from '../context/authHelpers.js'
import { useLanguage } from '../context/languageHelpers.js'
import { joinSociety, uploadMemberPhoto } from '../services/index.js'

const INPUT_CLASS =
  'min-h-11 w-full rounded-xl border border-[#CFE0F0] bg-[#F8FBFE] px-3.5 py-2.5 text-sm font-medium text-[#0B1F3A] placeholder:text-[#475E7B]/55 focus:border-[#0C6BA3] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#0C6BA3]/15 disabled:opacity-60 transition'

export default function JoinSociety() {
  const navigate = useNavigate()
  const { user, refreshUser } = useAuth()
  const { t, trErr } = useLanguage()

  const [societyName, setSocietyName] = useState('')
  const [societyCode, setSocietyCode] = useState('')
  const [name, setName] = useState(user?.name || '')
  const [role, setRole] = useState('resident')
  const [block, setBlock] = useState('')
  const [flat, setFlat] = useState('')
  const [residentsCount, setResidentsCount] = useState('')

  const [photoBlob, setPhotoBlob] = useState(null)
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState(null)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const isReapply = user?.membershipStatus === 'rejected'

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl)
      }
    }
  }, [photoPreviewUrl])

  function handlePhotoCapture(blob) {
    setPhotoBlob(blob)
    setPhotoPreviewUrl(URL.createObjectURL(blob))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError(null)

    if (!photoBlob) {
      setError({ fallback: 'js.errPhotoRequired' })
      return
    }

    setLoading(true)
    try {
      const { path } = await uploadMemberPhoto({ file: photoBlob })
      await joinSociety({
        societyName,
        societyCode,
        name,
        photoPath: path,
        role,
        block: role === 'resident' ? block : null,
        flat: role === 'resident' ? flat : null,
        residentsCount:
          role === 'resident' && residentsCount !== '' ? Number(residentsCount) : null,
      })
      await refreshUser()
      navigate('/pending-approval', { replace: true })
    } catch (err) {
      setError({ raw: err?.message, fallback: 'js.errSubmit' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="h-dvh w-full bg-[#F3F7FB] flex flex-col overflow-y-auto app-scroll">
      <header className="relative shrink-0 overflow-hidden bg-[#0B1F3A] px-4 pt-3.5 pb-10 rounded-b-[2rem]">
        <div className="flex items-center justify-between gap-2 mb-3">
          <Link
            to={isReapply ? '/pending-approval' : '/create-or-join'}
            className="inline-flex h-9 items-center gap-1 rounded-xl bg-white/10 px-2.5 text-xs font-semibold text-white hover:bg-white/18 transition focus-ring"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
            <span>{t('common.back')}</span>
          </Link>
          <LanguageToggle variant="header" />
        </div>
        <h1 className="text-xl font-bold tracking-tight text-white">
          {isReapply ? t('js.titleReapply') : t('js.title')}
        </h1>
        <p className="mt-1 text-xs font-normal text-[#CBE0F5] leading-relaxed">{t('js.info')}</p>
      </header>

      <div className="relative -mt-5 px-4 pb-8 flex flex-col gap-4">
        <section className="rounded-2xl bg-white border border-[#CFE0F0] p-5 shadow-sm flex flex-col gap-4">
          {isReapply && (
            <p className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3.5 py-2.5 text-xs font-medium text-[#92400E]">
              {t('js.reapplyBanner')}
            </p>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
            <fieldset className="flex flex-col gap-1.5">
              <legend className="text-xs font-semibold text-[#0B1F3A] mb-1">
                {t('js.joiningAs')}
              </legend>
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#EBF3FA] p-1 border border-[#CFE0F0]">
                {['resident', 'guard'].map((opt) => (
                  <label
                    key={opt}
                    className={`flex items-center justify-center rounded-lg py-2 text-xs font-semibold cursor-pointer transition ${
                      role === opt
                        ? 'bg-[#0B1F3A] text-white shadow-xs'
                        : 'text-[#475E7B] hover:text-[#0B1F3A]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="joinRole"
                      value={opt}
                      checked={role === opt}
                      onChange={() => setRole(opt)}
                      disabled={loading}
                      className="sr-only"
                    />
                    <span>{t(`role.${opt}`)}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-[#0B1F3A]">{t('js.societyName')}</span>
              <input
                type="text"
                value={societyName}
                onChange={(e) => setSocietyName(e.target.value)}
                placeholder={t('js.societyNamePlaceholder')}
                disabled={loading}
                required
                className={INPUT_CLASS}
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-[#0B1F3A]">{t('js.joinCode')}</span>
              <input
                type="text"
                value={societyCode}
                onChange={(e) => setSocietyCode(e.target.value)}
                placeholder={t('js.joinCodePlaceholder')}
                disabled={loading}
                required
                className={`${INPUT_CLASS} tracking-wider font-semibold`}
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-[#0B1F3A]">{t('js.yourName')}</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('js.yourNamePlaceholder')}
                disabled={loading}
                required
                className={INPUT_CLASS}
              />
            </label>

            {role === 'resident' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-semibold text-[#0B1F3A]">{t('js.block')}</span>
                    <input
                      type="text"
                      value={block}
                      onChange={(e) => setBlock(e.target.value)}
                      placeholder={t('js.blockPlaceholder')}
                      disabled={loading}
                      required
                      className={INPUT_CLASS}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-semibold text-[#0B1F3A]">{t('js.flat')}</span>
                    <input
                      type="text"
                      value={flat}
                      onChange={(e) => setFlat(e.target.value)}
                      placeholder={t('js.flatPlaceholder')}
                      disabled={loading}
                      required
                      className={INPUT_CLASS}
                    />
                  </label>
                </div>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-[#0B1F3A]">
                    {t('js.residentsCount')}
                  </span>
                  <input
                    type="number"
                    min="1"
                    value={residentsCount}
                    onChange={(e) => setResidentsCount(e.target.value)}
                    disabled={loading}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </label>
              </>
            )}

            <LiveCamera
              label={t('js.photoLabel')}
              facingMode="user"
              alt={t('js.photoAlt')}
              disabled={loading}
              onCapture={handlePhotoCapture}
              previewUrl={photoPreviewUrl}
              showFaceGuide
            />

            <button
              type="submit"
              disabled={loading}
              className="mt-1 min-h-12 w-full rounded-xl bg-[#0B1F3A] px-5 py-3 text-sm font-semibold text-white hover:bg-[#153055] active:scale-[0.99] transition focus-ring disabled:opacity-50"
            >
              {loading ? t('js.submitting') : isReapply ? t('js.submitReapply') : t('js.submit')}
            </button>
          </form>

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2.5 text-xs font-medium text-[#991B1B]"
            >
              {trErr(error.raw, error.fallback)}
            </p>
          )}
        </section>

        <SignOutButton />
      </div>
    </main>
  )
}
