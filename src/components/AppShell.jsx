import { useEffect, useState } from 'react'
import { useLanguage } from '../context/languageHelpers.js'
import { CloseIcon, KnockinShieldMark, MenuIcon } from './AppIcons.jsx'
import LanguageToggle from './LanguageToggle.jsx'
import SignOutButton from './SignOutButton.jsx'

function getFirstName(fullName) {
  const clean = String(fullName || '').trim()
  if (!clean) return ''
  return clean.split(/\s+/)[0]
}

/**
 * Unified mobile-first application shell shared across Secretary, Guard, and Resident.
 * - Calm navy single-line header with menu button, personalized greeting/title,
 *   optional headerRight slot, and compact EN / हिं language switcher.
 * - Uniform slide-out side panel with user profile summary, navigation items,
 *   language switcher, and safe sign-out confirmation.
 */
export default function AppShell({
  user,
  title,
  subtitle,
  subtitleDot, // 'green' | 'amber' | null
  navItems = [],
  activeNav,
  onSelectNav,
  headerRight = null,
  drawerOverlay = null,
  scrollable = true,
  children,
}) {
  const { t } = useLanguage()
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setMenuOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const fullName = String(user?.name || '').trim()
  const firstName = getFirstName(user?.name)
  const greetingName = user?.role === 'secretary' ? fullName : firstName
  const displayTitle =
    title || (greetingName ? t('nav.greeting', { name: greetingName }) : t('nav.greetingFallback'))

  const roleLabel = user?.role ? t(`role.${user.role}`) : ''

  function handleNavClick(item) {
    setMenuOpen(false)
    if (typeof onSelectNav === 'function') {
      onSelectNav(item.id, item)
    }
  }

  return (
    <div className="relative flex flex-col h-dvh w-full bg-[#F3F7FB] text-[#0B1F3A] overflow-hidden">
      {/* Unified Single-Line Top Bar */}
      <header className="shrink-0 h-[58px] bg-[#0B1F3A] text-white px-3 flex items-center gap-2.5 z-20 shadow-sm">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label={t('nav.openMenu')}
          aria-expanded={menuOpen}
          className="shrink-0 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/18 active:scale-95 transition focus-ring"
        >
          <MenuIcon className="w-5 h-5" />
        </button>

        <div className="flex-1 min-w-0 flex flex-col justify-center leading-tight">
          <h1 className="truncate text-[15px] font-bold tracking-tight text-white">
            {displayTitle}
          </h1>
          {subtitle && (
            <p className="flex items-center gap-1.5 truncate text-[11px] font-medium text-[#CBE0F5] mt-0.5">
              {subtitleDot && (
                <span
                  aria-hidden="true"
                  className={`inline-block h-1.5 w-1.5 rounded-full shrink-0 ${
                    subtitleDot === 'green' ? 'bg-[#34D399]' : 'bg-[#FBBF24]'
                  }`}
                />
              )}
              <span className="truncate">{subtitle}</span>
            </p>
          )}
        </div>

        <div className="shrink-0 flex items-center gap-1.5">
          {headerRight}
          <LanguageToggle variant="header" />
        </div>
      </header>

      {/* Optional floating popover rendered directly under header (e.g., guard shift card) */}
      {drawerOverlay}

      {/* Slide-out Side Drawer Backdrop */}
      {menuOpen && (
        <button
          type="button"
          aria-label={t('nav.closeMenu')}
          onClick={() => setMenuOpen(false)}
          className="absolute inset-0 z-30 bg-[#0B1F3A]/40 backdrop-blur-[1px] cursor-default transition-opacity"
        />
      )}

      {/* Slide-out Navigation Panel */}
      <aside
        aria-label={t('nav.menuLabel')}
        aria-hidden={!menuOpen}
        className={`absolute inset-y-0 left-0 w-[80%] max-w-[308px] z-40 bg-white border-r border-[#CFE0F0] flex flex-col shadow-2xl transition-transform duration-200 ease-out ${
          menuOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
        }`}
      >
        {/* Drawer Brand Header */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 h-[58px] border-b border-[#EBF3FA]">
          <div className="flex items-center gap-2 min-w-0">
            <KnockinShieldMark className="w-7 h-8" />
            <span className="text-[19px] font-extrabold tracking-tight text-[#0B1F3A] leading-none">
              {t('brand.name')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMenuOpen(false)}
            aria-label={t('nav.closeMenu')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#475E7B] hover:bg-[#EBF3FA] hover:text-[#0B1F3A] transition focus-ring"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        {/* User Profile Card */}
        <div className="shrink-0 mx-3.5 mt-3.5 rounded-2xl bg-[#F3F7FB] border border-[#CFE0F0] p-3.5 flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-[#0B1F3A] truncate">
              {user?.name?.trim() || roleLabel || t('brand.name')}
            </p>
            {roleLabel && (
              <span className="shrink-0 rounded-full bg-[#DCEBFA] px-2 py-0.5 text-[10px] font-semibold text-[#0B1F3A]">
                {roleLabel}
              </span>
            )}
          </div>
          {user?.societyName && (
            <p className="text-xs font-medium text-[#475E7B] truncate">{user.societyName}</p>
          )}
          {user?.flatLabel && (
            <p className="text-xs font-medium text-[#475E7B]">
              {t('common.flat')}: <span className="font-semibold text-[#0B1F3A]">{user.flatLabel}</span>
            </p>
          )}
          {user?.phone && (
            <p className="text-[11px] font-medium text-[#475E7B] tabular-nums">{user.phone}</p>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 min-h-0 overflow-y-auto app-scroll px-3 py-3 flex flex-col gap-1">
          {navItems.map((item) => {
            const isActive = activeNav === item.id
            const Icon = item.icon
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] transition focus-ring ${
                  isActive
                    ? 'bg-[#DCEBFA] font-semibold text-[#0B1F3A]'
                    : 'bg-transparent font-medium text-[#334E6F] hover:bg-[#EBF3FA] hover:text-[#0B1F3A]'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full bg-[#0C6BA3]"
                  />
                )}
                {Icon && (
                  <Icon
                    className={`w-[18px] h-[18px] shrink-0 ${
                      isActive ? 'text-[#0C6BA3]' : 'text-[#475E7B]'
                    }`}
                  />
                )}
                <span className="flex-1 truncate">{item.label}</span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="shrink-0 rounded-full bg-[#0B1F3A] px-2 py-0.5 text-[10px] font-bold text-white tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        {/* Drawer Footer: Language & Sign Out */}
        <div className="shrink-0 border-t border-[#EBF3FA] p-3.5 flex flex-col gap-3 bg-white">
          <LanguageToggle variant="drawer" />
          <SignOutButton />
        </div>
      </aside>

      {/* Main Content Area */}
      {scrollable ? (
        <main className="flex-1 min-h-0 overflow-y-auto app-scroll flex flex-col">
          {children}
        </main>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">{children}</div>
      )}
    </div>
  )
}
