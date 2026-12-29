import { Link } from 'react-router-dom'
import LanguageToggle from '../components/LanguageToggle.jsx'
import SignOutButton from '../components/SignOutButton.jsx'
import { useAuth } from '../context/authHelpers.js'
import { useLanguage } from '../context/languageHelpers.js'

export default function CreateOrJoin() {
  const { user } = useAuth()
  const { t } = useLanguage()

  return (
    <main className="h-dvh w-full bg-[#F3F7FB] flex flex-col overflow-y-auto app-scroll">
      <header className="relative shrink-0 overflow-hidden bg-[#0B1F3A] px-5 pt-4 pb-12 rounded-b-[2rem]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 h-48 w-48 rounded-full bg-[#0C6BA3]/25 blur-3xl"
        />
        <div className="relative flex justify-end mb-3">
          <LanguageToggle variant="header" />
        </div>
        <div className="relative flex flex-col items-center gap-2 text-center">
          <img
            src="/knockin-logo-white.png"
            alt={t('brand.name')}
            className="h-24 w-auto object-contain drop-shadow-[0_10px_24px_rgba(0,0,0,0.28)]"
          />
          <h1 className="text-xl font-bold tracking-tight text-white">{t('coj.title')}</h1>
          <p className="text-xs font-medium text-[#CBE0F5] max-w-[260px]">
            {t('coj.subtitle')}
          </p>
        </div>
      </header>

      <section className="relative -mt-6 mx-4 mb-6 rounded-2xl bg-white border border-[#CFE0F0] p-5 shadow-sm flex flex-col gap-4">
        {user?.phone && (
          <p className="rounded-xl bg-[#EBF3FA] border border-[#CFE0F0] px-3 py-2 text-center text-xs font-medium text-[#0B1F3A] tabular-nums">
            {t('coj.signedInAs', { phone: user.phone })}
          </p>
        )}

        <nav className="flex flex-col gap-3">
          <Link
            to="/create-society"
            className="flex flex-col gap-1 rounded-xl bg-[#0B1F3A] p-4 text-white hover:bg-[#153055] active:scale-[0.99] transition focus-ring"
          >
            <span className="text-base font-semibold">{t('coj.createSociety')}</span>
            <span className="text-xs font-normal text-[#CBE0F5]">
              {t('coj.createSocietyDesc')}
            </span>
          </Link>

          <Link
            to="/join-society"
            className="flex flex-col gap-1 rounded-xl bg-[#EBF3FA] border border-[#CFE0F0] p-4 text-[#0B1F3A] hover:bg-[#DCEBFA] active:scale-[0.99] transition focus-ring"
          >
            <span className="text-base font-semibold">{t('coj.joinSociety')}</span>
            <span className="text-xs font-normal text-[#475E7B]">
              {t('coj.joinSocietyDesc')}
            </span>
          </Link>
        </nav>

        <div className="pt-2 border-t border-[#EBF3FA]">
          <SignOutButton />
        </div>
      </section>
    </main>
  )
}
