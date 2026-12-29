import { useLocation } from 'react-router-dom'
import LanguageToggle from '../components/LanguageToggle.jsx'
import LoginCard from '../components/LoginCard.jsx'
import { useLanguage } from '../context/languageHelpers.js'

/**
 * Login / Sign Up screen with exact same resting geometry as Splash.jsx so
 * the sweep transition lands with zero jump or flicker.
 */
export default function Login() {
  const location = useLocation()
  const { t } = useLanguage()
  const fromSplash = Boolean(location.state?.fromSplash)

  return (
    <main className="relative h-dvh w-full bg-[#F3F7FB] flex flex-col overflow-y-auto app-scroll">
      {/* Dark navy header matching Splash resting height (220px) */}
      <header className="relative shrink-0 h-[220px] overflow-hidden bg-[#0B1F3A] rounded-b-[2rem]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-20 h-72 w-72 rounded-full bg-[#0C6BA3]/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 -left-20 h-64 w-64 rounded-full bg-[#9DBFE0]/10 blur-3xl"
        />

        <div className="relative z-10 flex justify-end px-4 pt-3.5">
          <LanguageToggle variant="header" />
        </div>

        {/* White Knockin logo directly on dark navy (exact same top: 48px as Splash) */}
        <div
          className="pointer-events-none absolute left-0 right-0 flex justify-center"
          style={{ top: '48px' }}
        >
          <img
            src="/knockin-logo-white.png"
            alt={t('brand.name')}
            className="h-[102px] w-auto object-contain drop-shadow-[0_12px_28px_rgba(0,0,0,0.3)]"
          />
        </div>

        <p
          className="pointer-events-none absolute left-0 right-0 text-center text-[13px] font-medium tracking-wide text-[#CBE0F5]"
          style={{ top: '158px' }}
        >
          {t('brand.tagline')}
        </p>
      </header>

      {/* Main Auth Card overlapping header by 28px (exact same 192px top as Splash) */}
      <div className={`relative z-10 -mt-[28px] ${fromSplash ? '' : 'animate-fade-up'}`}>
        <LoginCard />
      </div>
    </main>
  )
}
