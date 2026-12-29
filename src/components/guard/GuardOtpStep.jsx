import { useLanguage } from '../../context/languageHelpers.js'
import { MicGlyph, StopGlyph } from './GuardIcons.jsx'

function scrollFocusedIntoView(event) {
  const el = event?.currentTarget
  if (!el || typeof el.scrollIntoView !== 'function') return
  setTimeout(() => {
    try {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    } catch {
      // Ignore scroll errors.
    }
  }, 150)
}

export default function GuardOtpStep({
  phone,
  visitorName,
  isGeneral,
  otpInput,
  otpTranscript,
  otpListening,
  otpError,
  otpSentTo,
  otpSending,
  resendCooldown,
  saving,
  onOtpChange,
  onSpeakOtp,
  onSendOtp,
  onSubmit,
  onSendUnverified,
  onBack,
}) {
  const { t } = useLanguage()

  return (
    <form
      onSubmit={onSubmit}
      className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#F3F7FB]"
    >
      <div className="shrink-0 px-4 py-3 bg-white border-b border-[#EBF3FA]">
        <h2 className="text-base font-bold text-[#0B1F3A] leading-tight">{t('go.title')}</h2>
        <p className="text-xs text-[#475E7B] truncate mt-0.5 tabular-nums">
          {visitorName || t('common.visitor')}
          {phone ? ` · ${phone}` : ''}
        </p>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto app-scroll px-4 py-4 flex flex-col items-center justify-center gap-3">
        <button
          type="button"
          onClick={onSpeakOtp}
          disabled={saving}
          aria-label={otpListening ? t('go.listening') : t('go.speakOtp')}
          className={`relative w-[124px] h-[124px] rounded-full flex flex-col items-center justify-center gap-1.5 text-xs font-semibold text-white border-[6px] border-white transition active:scale-95 focus-ring disabled:opacity-50 ${
            otpListening
              ? 'bg-[#0C6BA3] shadow-[0_0_0_3px_#7BBCE4,0_8px_18px_rgba(12,107,163,0.3)]'
              : 'bg-[#0B1F3A] shadow-[0_0_0_1px_#CFE0F0,0_8px_18px_rgba(11,31,58,0.2)]'
          }`}
        >
          {otpListening && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -inset-2 rounded-full border-3 border-[#7BBCE4] animate-ping opacity-45"
            />
          )}
          {otpListening ? <StopGlyph className="w-8 h-8" /> : <MicGlyph className="w-9 h-11" />}
          <span>{otpListening ? t('go.listening') : t('go.speakOtp')}</span>
        </button>

        <div className="text-center max-w-[280px]">
          <p className="text-sm font-bold text-[#0B1F3A]">{t('go.prompt')}</p>
          {otpSending ? (
            <p className="text-xs font-medium text-[#0C6BA3] mt-1">{t('go.sendingOtp')}</p>
          ) : otpSentTo ? (
            <p className="text-xs font-medium text-[#065F46] mt-1">
              {t('go.sentTo', { phone: otpSentTo })}
            </p>
          ) : null}
          {isGeneral && (
            <p className="text-[11px] font-medium text-[#92400E] mt-1">
              {t('go.mandatoryGeneral')}
            </p>
          )}
        </div>

        {otpTranscript && (
          <p className="text-xs font-medium text-[#0B1F3A] bg-[#EBF3FA] border border-[#CFE0F0] rounded-xl px-3 py-1.5">
            {t('go.heard', { text: otpTranscript })}
          </p>
        )}

        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={otpInput}
          onChange={(e) => onOtpChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
          onFocus={scrollFocusedIntoView}
          placeholder={t('go.otpPlaceholder')}
          aria-label={t('go.otpPlaceholder')}
          disabled={saving}
          className="w-full max-w-[220px] rounded-xl border border-[#CFE0F0] bg-white px-3 py-2.5 text-center text-xl font-bold tracking-[0.26em] tabular-nums text-[#0B1F3A] placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-[#475E7B]/55 focus:border-[#0C6BA3] focus:outline-none focus:ring-3 focus:ring-[#0C6BA3]/15"
        />

        <button
          type="button"
          onClick={onSendOtp}
          disabled={saving || otpSending || resendCooldown > 0}
          className="text-xs font-semibold text-[#0C6BA3] hover:underline disabled:text-[#475E7B] disabled:no-underline disabled:opacity-70"
        >
          {otpSending
            ? t('go.sendingOtp')
            : resendCooldown > 0
              ? t('go.resendIn', { seconds: resendCooldown })
              : otpSentTo
                ? t('go.resendOtp')
                : t('go.sendOtpBtn')}
        </button>

        {otpError && (
          <p
            role="alert"
            className="w-full rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-medium text-[#991B1B] text-center"
          >
            {otpError}
          </p>
        )}
      </div>

      <div className="shrink-0 px-4 py-3 border-t border-[#EBF3FA] bg-white flex flex-col gap-2">
        <button
          type="submit"
          disabled={saving}
          className="min-h-11 w-full rounded-xl bg-[#0B1F3A] text-white py-2.5 px-4 text-sm font-semibold hover:bg-[#153055] active:scale-[0.99] transition focus-ring disabled:opacity-50"
        >
          {saving ? t('common.sending') : t('go.verifySend')}
        </button>

        {!isGeneral && (
          <button
            type="button"
            onClick={onSendUnverified}
            disabled={saving}
            className="min-h-10 w-full rounded-xl border border-[#CFE0F0] bg-[#EBF3FA] text-[#0B1F3A] py-2 px-3 text-xs font-semibold hover:bg-[#DCEBFA] transition focus-ring disabled:opacity-50"
          >
            {t('go.sendUnverified')}
          </button>
        )}

        <button
          type="button"
          onClick={onBack}
          disabled={saving}
          className="w-full text-center text-xs font-semibold text-[#475E7B] hover:text-[#0B1F3A] py-1 underline underline-offset-2 disabled:opacity-50"
        >
          {t('go.backToDetails')}
        </button>
      </div>
    </form>
  )
}
