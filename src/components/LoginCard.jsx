import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getDefaultRouteForUser, useAuth } from '../context/authHelpers.js'
import { useLanguage } from '../context/languageHelpers.js'
import { sendOtp, verifyOtp } from '../services/index.js'
import { sanitizePhoneDigits } from '../utils/phone.js'

/**
 * Shared Log In / Sign Up card used by both Login.jsx and the connected
 * Splash -> Login sweep transition so there is zero layout jump or flicker.
 */
export default function LoginCard() {
  const navigate = useNavigate()
  const { setUser } = useAuth()
  const { t, trErr } = useLanguage()

  const [mode, setMode] = useState('login') // 'login' | 'signup'
  const [phone, setPhone] = useState('')
  const [normalizedPhone, setNormalizedPhone] = useState('')
  const [otp, setOtp] = useState('')
  const [step, setStep] = useState('phone') // 'phone' | 'otp'
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [info, setInfo] = useState(null)

  function handleSwitchMode(nextMode) {
    if (nextMode === mode) return
    setMode(nextMode)
    setError(null)
    setInfo(null)
    if (step === 'otp') {
      setStep('phone')
      setOtp('')
    }
  }

  async function handleSendOtp(event) {
    event.preventDefault()
    setError(null)
    setInfo(null)
    const cleanPhone = sanitizePhoneDigits(phone)
    if (cleanPhone.length !== 10) {
      setError({ fallback: 'phone.errTenDigits' })
      return
    }
    setLoading(true)
    try {
      const result = await sendOtp({ phone: cleanPhone })
      setNormalizedPhone(result.phone)
      setStep('otp')
      setInfo({ key: 'login.otpSentInfo', vars: { phone: result.phone } })
    } catch (err) {
      setError({ raw: err?.message, fallback: 'login.errSendOtp' })
    } finally {
      setLoading(false)
    }
  }

  async function handleVerifyOtp(event) {
    event.preventDefault()
    setLoading(true)
    setError(null)
    setInfo(null)
    try {
      const result = await verifyOtp({ phone: normalizedPhone || phone, code: otp })
      if (!result.verified || !result.user) {
        setError({ raw: result.error, fallback: 'login.errInvalidOtp' })
        return
      }
      setUser(result.user)
      navigate(getDefaultRouteForUser(result.user), { replace: true })
    } catch (err) {
      setError({ raw: err?.message, fallback: 'login.errVerifyOtp' })
    } finally {
      setLoading(false)
    }
  }

  async function handleResend() {
    setLoading(true)
    setError(null)
    setInfo(null)
    try {
      const result = await sendOtp({ phone: normalizedPhone || phone })
      setNormalizedPhone(result.phone)
      setInfo({ key: 'login.otpResentInfo', vars: { phone: result.phone } })
    } catch (err) {
      setError({ raw: err?.message, fallback: 'login.errResendOtp' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="mx-4 mb-6 rounded-2xl bg-white border border-[#CFE0F0] p-5 shadow-md shadow-[#0B1F3A]/8 flex flex-col gap-5">
      {/* Log In / Sign Up Switcher */}
      <div
        role="tablist"
        aria-label={`${t('login.tabLogin')} / ${t('login.tabSignup')}`}
        className="grid grid-cols-2 gap-1 rounded-xl bg-[#EBF3FA] p-1 border border-[#CFE0F0]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'login'}
          onClick={() => handleSwitchMode('login')}
          className={`rounded-lg py-2.5 text-sm font-semibold transition focus-ring ${
            mode === 'login'
              ? 'bg-[#0B1F3A] text-white shadow-xs'
              : 'text-[#475E7B] hover:text-[#0B1F3A]'
          }`}
        >
          {t('login.tabLogin')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'signup'}
          onClick={() => handleSwitchMode('signup')}
          className={`rounded-lg py-2.5 text-sm font-semibold transition focus-ring ${
            mode === 'signup'
              ? 'bg-[#0B1F3A] text-white shadow-xs'
              : 'text-[#475E7B] hover:text-[#0B1F3A]'
          }`}
        >
          {t('login.tabSignup')}
        </button>
      </div>

      {/* Heading & friendly subtitle */}
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight text-[#0B1F3A] leading-tight">
          {mode === 'login' ? t('login.title') : t('login.signupTitle')}
        </h1>
        <p className="text-sm font-normal leading-relaxed text-[#475E7B]">
          {step === 'otp'
            ? t('login.subtitleOtp')
            : mode === 'login'
              ? t('login.subtitleLogin')
              : t('login.subtitleSignup')}
        </p>
      </div>

      {step === 'phone' ? (
        <form onSubmit={handleSendOtp} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-[#0B1F3A]">
              {t('login.phoneLabel')}
            </span>
            <div className="flex items-center rounded-xl border border-[#CFE0F0] bg-[#F8FBFE] focus-within:border-[#0C6BA3] focus-within:bg-white focus-within:ring-3 focus-within:ring-[#0C6BA3]/15 transition overflow-hidden">
              <span className="shrink-0 pl-3.5 pr-2.5 text-sm font-semibold text-[#475E7B] border-r border-[#CFE0F0] py-3 select-none">
                +91
              </span>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                autoComplete="tel-national"
                placeholder={t('login.phonePlaceholder')}
                value={phone}
                onChange={(e) => {
                  const next = sanitizePhoneDigits(e.target.value)
                  setPhone(next)
                  if (error?.fallback === 'phone.errTenDigits' && next.length === 10) {
                    setError(null)
                  }
                }}
                onBlur={() => {
                  if (phone.length > 0 && phone.length < 10) {
                    setError({ fallback: 'phone.errTenDigits' })
                  }
                }}
                disabled={loading}
                required
                className="h-12 w-full min-w-0 bg-transparent px-3 text-base font-semibold tracking-wide tabular-nums text-[#0B1F3A] placeholder:text-[#475E7B]/55 placeholder:text-sm placeholder:font-normal placeholder:tracking-normal focus:outline-none disabled:opacity-60"
              />
            </div>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="min-h-12 w-full rounded-xl bg-[#0B1F3A] px-5 py-3 text-sm font-semibold text-white shadow-xs hover:bg-[#153055] active:scale-[0.99] transition focus-ring disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? t('login.sendingOtp') : t('login.sendOtp')}
          </button>

          <p className="text-xs text-center text-[#475E7B] leading-relaxed">
            {t('login.otpHelp')}
          </p>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4">
          <p className="rounded-xl bg-[#EBF3FA] border border-[#CFE0F0] px-3 py-2 text-xs font-medium text-[#0B1F3A] text-center break-all tabular-nums">
            {t('login.sentTo', { phone: normalizedPhone })}
          </p>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-[#0B1F3A]">
              {t('login.otpLabel')}
            </span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder={t('login.otpPlaceholder')}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              disabled={loading}
              required
              className="h-12 w-full rounded-xl border border-[#CFE0F0] bg-[#F8FBFE] px-3 text-center text-xl font-bold tracking-[0.28em] tabular-nums text-[#0B1F3A] placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-[#475E7B]/55 focus:border-[#0C6BA3] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#0C6BA3]/15 transition disabled:opacity-60"
            />
          </label>

          <button
            type="submit"
            disabled={loading}
            className="min-h-12 w-full rounded-xl bg-[#0B1F3A] px-5 py-3 text-sm font-semibold text-white shadow-xs hover:bg-[#153055] active:scale-[0.99] transition focus-ring disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? t('login.verifying') : t('login.verifyOtp')}
          </button>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={handleResend}
              disabled={loading}
              className="min-h-9 px-1 text-xs font-semibold text-[#0C6BA3] hover:underline focus-ring rounded disabled:opacity-50"
            >
              {t('login.resendOtp')}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep('phone')
                setOtp('')
                setError(null)
                setInfo(null)
              }}
              disabled={loading}
              className="min-h-9 px-1 text-xs font-semibold text-[#475E7B] hover:text-[#0B1F3A] hover:underline focus-ring rounded disabled:opacity-50"
            >
              {t('login.changeNumber')}
            </button>
          </div>
        </form>
      )}

      {info && info.key !== 'login.otpSentInfo' && (
        <p className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-2 text-xs font-medium text-[#065F46] text-center">
          {t(info.key, info.vars)}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-medium text-[#991B1B] text-center"
        >
          {trErr(error.raw, error.fallback)}
        </p>
      )}

      {step === 'phone' && (
        <div className="pt-2 border-t border-[#EBF3FA] text-center">
          <button
            type="button"
            onClick={() => handleSwitchMode(mode === 'login' ? 'signup' : 'login')}
            className="text-xs font-semibold text-[#0C6BA3] hover:underline focus-ring rounded px-2 py-1"
          >
            {mode === 'login' ? t('login.switchToSignup') : t('login.switchToLogin')}
          </button>
        </div>
      )}
    </section>
  )
}
