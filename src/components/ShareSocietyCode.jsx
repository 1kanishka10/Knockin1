import { useState } from 'react'
import { useAuth } from '../context/authHelpers.js'
import { useLanguage } from '../context/languageHelpers.js'
import { regenerateSocietyCode } from '../services/index.js'

export default function ShareSocietyCode({
  societyId = null,
  societyName,
  societyCode,
  allowRegenerate = false,
}) {
  const { refreshUser } = useAuth()
  const { t, trErr } = useLanguage()
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState(null)
  const [confirmRegen, setConfirmRegen] = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const [regenNotice, setRegenNotice] = useState(null)

  if (!societyCode) return null

  const shareText = t('share.text', {
    society: societyName || t('common.society'),
    societyName: societyName || '',
    code: societyCode,
  })
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`

  async function handleCopy() {
    setCopyError(null)
    try {
      await navigator.clipboard.writeText(societyCode)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopyError(t('share.errCopy'))
    }
  }

  async function handleRegenerate() {
    if (!societyId) return
    setRegenerating(true)
    setCopyError(null)
    setRegenNotice(null)
    try {
      await regenerateSocietyCode({ societyId })
      await refreshUser()
      setConfirmRegen(false)
      setRegenNotice(t('share.regenSuccess'))
    } catch (err) {
      setCopyError(trErr(err?.message, 'share.errRegen'))
      setConfirmRegen(false)
    } finally {
      setRegenerating(false)
    }
  }

  return (
    <section className="rounded-2xl bg-white border border-[#CFE0F0] p-4 shadow-xs flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-[#0B1F3A]">{t('share.title')}</h2>
          <p className="mt-0.5 text-xs text-[#475E7B] leading-relaxed">{t('share.desc')}</p>
        </div>
        <span
          className="shrink-0 rounded-xl border border-[#F5B700] px-3.5 py-1.5 text-sm font-extrabold tracking-[0.14em] text-[#0B1F3A] tabular-nums"
          style={{
            background: 'linear-gradient(135deg, #FFE566 0%, #FFC928 100%)',
            boxShadow: '0 0 14px rgba(255, 201, 40, 0.55), 0 2px 6px rgba(11, 31, 58, 0.12)',
          }}
        >
          {societyCode}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={handleCopy}
          className="min-h-10 rounded-xl bg-[#0B1F3A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#153055] active:scale-[0.99] transition focus-ring"
        >
          {copied ? t('share.copied') : t('share.copy')}
        </button>
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-10 items-center justify-center rounded-xl bg-[#EBF3FA] border border-[#CFE0F0] px-3 py-2 text-xs font-semibold text-[#0B1F3A] hover:bg-[#DCEBFA] active:scale-[0.99] transition focus-ring text-center"
        >
          {t('share.whatsapp')}
        </a>
      </div>

      {allowRegenerate && societyId && (
        confirmRegen ? (
          <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] p-3 flex flex-col gap-2">
            <p className="text-xs font-medium text-[#92400E]">{t('share.regenConfirm')}</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmRegen(false)}
                disabled={regenerating}
                className="min-h-8 rounded-lg bg-white border border-[#CFE0F0] px-3 py-1 text-xs font-semibold text-[#0B1F3A]"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={handleRegenerate}
                disabled={regenerating}
                className="min-h-8 rounded-lg bg-[#0B1F3A] px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
              >
                {regenerating ? t('share.regenerating') : t('share.regenerate')}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setCopyError(null)
              setRegenNotice(null)
              setConfirmRegen(true)
            }}
            className="self-start text-xs font-semibold text-[#0C6BA3] hover:underline focus-ring rounded"
          >
            {t('share.regenerate')}
          </button>
        )
      )}

      {regenNotice && (
        <p
          role="status"
          className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-2 text-xs font-medium text-[#065F46]"
        >
          {regenNotice}
        </p>
      )}
      {copyError && (
        <p
          role="alert"
          className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-medium text-[#991B1B]"
        >
          {copyError}
        </p>
      )}
    </section>
  )
}
