import { useLanguage } from '../context/languageHelpers.js'

/**
 * Clean language switcher supporting EN / हिंदी across every screen.
 * variant="header" — subtle glass pill for dark navy headers (never overlaps).
 * variant="drawer" — full segmented row inside the navigation side drawer.
 * variant="light"  — subtle pill on light backgrounds.
 */
export default function LanguageToggle({ variant = 'header' }) {
  const { lang, setLang, t } = useLanguage()

  if (variant === 'drawer') {
    return (
      <div className="flex flex-col gap-1.5">
        <span className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#475E7B]">
          {t('nav.language')}
        </span>
        <div
          role="group"
          aria-label={t('nav.language')}
          className="grid grid-cols-2 gap-1 rounded-xl bg-[#EBF3FA] p-1 border border-[#CFE0F0]"
        >
          <button
            type="button"
            onClick={() => setLang('en')}
            aria-pressed={lang === 'en'}
            className={`rounded-lg py-2 text-xs font-semibold transition focus-ring ${
              lang === 'en'
                ? 'bg-[#0B1F3A] text-white shadow-sm'
                : 'text-[#475E7B] hover:text-[#0B1F3A]'
            }`}
          >
            English
          </button>
          <button
            type="button"
            onClick={() => setLang('hi')}
            aria-pressed={lang === 'hi'}
            className={`rounded-lg py-2 text-xs font-semibold transition focus-ring ${
              lang === 'hi'
                ? 'bg-[#0B1F3A] text-white shadow-sm'
                : 'text-[#475E7B] hover:text-[#0B1F3A]'
            }`}
          >
            हिंदी
          </button>
        </div>
      </div>
    )
  }

  if (variant === 'light') {
    return (
      <div
        role="group"
        aria-label={t('nav.language')}
        className="inline-flex items-center rounded-full bg-white p-0.5 border border-[#CFE0F0] shadow-xs"
      >
        <button
          type="button"
          onClick={() => setLang('en')}
          aria-pressed={lang === 'en'}
          className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition focus-ring ${
            lang === 'en' ? 'bg-[#0B1F3A] text-white' : 'text-[#475E7B] hover:text-[#0B1F3A]'
          }`}
        >
          EN
        </button>
        <button
          type="button"
          onClick={() => setLang('hi')}
          aria-pressed={lang === 'hi'}
          className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition focus-ring ${
            lang === 'hi' ? 'bg-[#0B1F3A] text-white' : 'text-[#475E7B] hover:text-[#0B1F3A]'
          }`}
        >
          हिंदी
        </button>
      </div>
    )
  }

  // Default: compact dark-header pill
  return (
    <div
      role="group"
      aria-label={t('nav.language')}
      className="shrink-0 inline-flex items-center rounded-full bg-white/12 p-0.5 border border-white/20"
    >
      <button
        type="button"
        onClick={() => setLang('en')}
        aria-pressed={lang === 'en'}
        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold leading-none transition focus-ring ${
          lang === 'en' ? 'bg-white text-[#0B1F3A]' : 'text-white/85 hover:text-white'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLang('hi')}
        aria-pressed={lang === 'hi'}
        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold leading-none transition focus-ring ${
          lang === 'hi' ? 'bg-white text-[#0B1F3A]' : 'text-white/85 hover:text-white'
        }`}
      >
        हिं
      </button>
    </div>
  )
}
