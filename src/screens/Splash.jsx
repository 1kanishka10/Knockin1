import { useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import LanguageToggle from '../components/LanguageToggle.jsx'
import LoginCard from '../components/LoginCard.jsx'
import { getDefaultRouteForUser, useAuth } from '../context/authHelpers.js'
import { useLanguage } from '../context/languageHelpers.js'

const HOLD_CENTER_MS = 1050
const SWEEP_DURATION_MS = 820

/**
 * Seamless connected landing screen:
 * 1. White Knockin logo emerges dead-center directly on the dark navy backdrop.
 * 2. The exact same logo smoothly sweeps upward into the Login header slot while
 *    the dark navy backdrop retracts into the rounded header curve and the
 *    Log In / Sign Up card glides up from below.
 * 3. Silently updates the route to /login with identical resting coordinates so
 *    there is zero jump or flicker.
 */
export default function Splash() {
  const navigate = useNavigate()
  const { user, loading, error, refreshUser } = useAuth()
  const { t, trErr } = useLanguage()

  const [holdDone, setHoldDone] = useState(false)
  const [sweeping, setSweeping] = useState(false)

  // Step 1: hold centered logo briefly so the user clearly sees the brand moment.
  useEffect(() => {
    const timer = setTimeout(() => setHoldDone(true), HOLD_CENTER_MS)
    return () => clearTimeout(timer)
  }, [])

  // Step 2: once auth resolved & hold done, trigger sweep for unauthenticated users.
  useEffect(() => {
    if (!holdDone || loading || error || user) return undefined
    const raf = requestAnimationFrame(() => setSweeping(true))
    return () => cancelAnimationFrame(raf)
  }, [holdDone, loading, error, user])

  // Step 3: once the sweep animation settles, replace URL with /login cleanly.
  useEffect(() => {
    if (!sweeping || user) return undefined
    const timer = setTimeout(() => {
      navigate('/login', { replace: true, state: { fromSplash: true } })
    }, SWEEP_DURATION_MS + 60)
    return () => clearTimeout(timer)
  }, [sweeping, user, navigate])

  // Authenticated users go directly to their role home after the logo hold.
  if (!loading && !error && user && holdDone) {
    return <Navigate to={getDefaultRouteForUser(user)} replace />
  }

  if (!loading && error) {
    return (
      <main className="h-dvh w-full bg-[#F3F7FB] flex flex-col">
        <header className="relative bg-[#0B1F3A] px-5 pt-3.5 pb-10 rounded-b-[2rem]">
          <div className="flex justify-end mb-2">
            <LanguageToggle variant="header" />
          </div>
          <div className="flex flex-col items-center gap-2 text-center">
            <img
              src="/knockin-logo-white.png"
              alt={t('brand.name')}
              className="h-[102px] w-auto object-contain"
            />
            <p className="text-[13px] font-medium text-[#CBE0F5]">{t('brand.tagline')}</p>
          </div>
        </header>

        <section className="mx-4 -mt-6 rounded-2xl bg-white border border-[#CFE0F0] p-5 shadow-md shadow-[#0B1F3A]/8 flex flex-col gap-4">
          <p
            role="alert"
            className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-sm font-medium text-[#991B1B]"
          >
            {trErr(error)}
          </p>
          <button
            type="button"
            onClick={refreshUser}
            className="min-h-12 w-full rounded-xl bg-[#0B1F3A] px-5 py-3 text-sm font-semibold text-white hover:bg-[#153055] active:scale-[0.99] transition focus-ring"
          >
            {t('common.retry')}
          </button>
        </section>
      </main>
    )
  }

  return (
    <main
      onClick={() => {
        if (!loading && !error && !user && !sweeping) {
          setHoldDone(true)
          setSweeping(true)
        }
      }}
      className={`relative h-dvh w-full bg-[#F3F7FB] flex flex-col ${
        sweeping ? 'overflow-y-auto app-scroll' : 'overflow-hidden cursor-pointer'
      }`}
    >
      {/* Shared Navy Backdrop that smoothly retracts into the Login header curve */}
      <div
        aria-hidden="true"
        className="splash-backdrop-layer pointer-events-none absolute top-0 left-0 right-0 z-0 bg-[#0B1F3A] overflow-hidden"
        style={{
          height: sweeping ? '220px' : '100%',
          borderBottomLeftRadius: sweeping ? '2rem' : '0px',
          borderBottomRightRadius: sweeping ? '2rem' : '0px',
        }}
      >
        {/* Subtle ambient radial glows */}
        <div className="animate-glow-breathe absolute -top-24 -right-20 h-72 w-72 rounded-full bg-[#0C6BA3]/25 blur-3xl" />
        <div
          className={`absolute left-1/2 -translate-x-1/2 h-56 w-56 rounded-full bg-[#7BBCE4]/14 blur-3xl transition-opacity duration-500 ${
            sweeping ? 'opacity-0' : 'opacity-100 top-[46%] -translate-y-1/2'
          }`}
        />
        <div className="absolute -bottom-28 -left-20 h-64 w-64 rounded-full bg-[#9DBFE0]/10 blur-3xl" />
      </div>

      {/* Language Toggle (always cleanly in top-right) */}
      <div
        className={`relative z-20 flex justify-end px-4 pt-3.5 transition-opacity duration-500 ${
          sweeping ? 'opacity-100' : 'opacity-90'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <LanguageToggle variant="header" />
      </div>

      {/* Exact SAME White Logo element sweeping smoothly from center -> top header */}
      <div
        className="splash-logo-stage pointer-events-none absolute left-0 right-0 z-20 flex justify-center"
        style={{
          top: '48px',
          transform: sweeping ? 'translateY(0) scale(1)' : 'translateY(calc(46dvh - 99px)) scale(1.62)',
        }}
      >
        <img
          src="/knockin-logo-white.png"
          alt={t('brand.name')}
          className="animate-logo-emerge h-[102px] w-auto object-contain drop-shadow-[0_12px_28px_rgba(0,0,0,0.3)]"
        />
      </div>

      {/* Tagline gliding in lockstep right underneath the logo */}
      <p
        className="splash-tagline-stage pointer-events-none absolute left-0 right-0 z-20 text-center text-[13px] font-medium tracking-wide text-[#CBE0F5]"
        style={{
          top: '158px',
          transform: sweeping ? 'translateY(0)' : 'translateY(calc(46dvh - 60px))',
          opacity: 1,
        }}
      >
        {t('brand.tagline')}
      </p>

      {/* Subtle loading dot hint while centered only */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute left-0 right-0 bottom-10 z-20 flex flex-col items-center gap-2 transition-opacity duration-300 ${
          sweeping ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-[#7BBCE4]/80 animate-pulse" />
          <span className="h-1.5 w-1.5 rounded-full bg-[#7BBCE4]/60 animate-pulse [animation-delay:150ms]" />
          <span className="h-1.5 w-1.5 rounded-full bg-[#7BBCE4]/40 animate-pulse [animation-delay:300ms]" />
        </div>
      </div>

      {/* Spacer matching exact resting header overlap (220px - 28px = 192px; minus top bar ~42px = 150px) */}
      <div className="shrink-0 h-[150px]" aria-hidden="true" />

      {/* Login/Sign Up Card smoothly gliding upward right beneath the logo */}
      <div
        className="splash-card-stage relative z-10"
        style={{
          opacity: sweeping ? 1 : 0,
          transform: sweeping ? 'translateY(0)' : 'translateY(48px)',
          pointerEvents: sweeping ? 'auto' : 'none',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <LoginCard />
      </div>
    </main>
  )
}
