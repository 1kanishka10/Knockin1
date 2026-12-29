import { useLanguage } from '../../context/languageHelpers.js'
import { sanitizePhoneDigits } from '../../utils/phone.js'
import VisitorPhoto from '../VisitorPhoto.jsx'
import { OCCUPATION_OPTIONS } from './guardHelpers.js'

const INPUT_CLASS =
  'min-h-10 w-full rounded-xl border border-[#CFE0F0] bg-white px-3 py-2 text-sm font-medium text-[#0B1F3A] placeholder:text-[#475E7B]/55 focus:border-[#0C6BA3] focus:outline-none focus:ring-2 focus:ring-[#0C6BA3]/15 transition'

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

export default function GuardProfileStep({
  name,
  phone,
  occupation,
  visitType,
  houses,
  photoPreviewUrl,
  uploadedPhotoPath,
  speaking,
  formError,
  onNameChange,
  onPhoneChange,
  onOccupationSelect,
  onOccupationChange,
  onVisitTypeChange,
  onHouseChange,
  onAddHouse,
  onRemoveHouse,
  onRetakePhoto,
  onReadAloud,
  onClearAndReenter,
  onBack,
  onSubmit,
}) {
  const { t } = useLanguage()
  const selectedOccupation = OCCUPATION_OPTIONS.includes(occupation) ? occupation : 'Other'

  return (
    <form
      onSubmit={onSubmit}
      className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#F3F7FB]"
    >
      <div className="shrink-0 flex items-center gap-3 px-4 py-3 bg-white border-b border-[#EBF3FA]">
        {photoPreviewUrl ? (
          <img
            src={photoPreviewUrl}
            alt={t('common.visitor')}
            className="w-11 h-11 rounded-xl object-cover border border-[#CFE0F0] shrink-0"
          />
        ) : uploadedPhotoPath ? (
          <VisitorPhoto
            path={uploadedPhotoPath}
            alt={name || t('common.visitor')}
            className="w-11 h-11 rounded-xl object-cover border border-[#CFE0F0] bg-[#EBF3FA] shrink-0"
          />
        ) : null}
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-[#0B1F3A] leading-tight truncate">
            {t('gp.title')}
          </h2>
          <button
            type="button"
            onClick={onRetakePhoto}
            className="text-xs font-semibold text-[#0C6BA3] hover:underline"
          >
            {t('gp.retakePhoto')}
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto app-scroll px-4 py-3.5 flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-[#0B1F3A]">{t('gp.visitorName')}</span>
          <input
            type="text"
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            onFocus={scrollFocusedIntoView}
            placeholder={t('gp.namePlaceholder')}
            autoComplete="off"
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-[#0B1F3A]">{t('gp.phoneLabel')}</span>
          <input
            type="tel"
            inputMode="numeric"
            maxLength={10}
            value={phone}
            onChange={(e) => onPhoneChange(sanitizePhoneDigits(e.target.value))}
            onFocus={scrollFocusedIntoView}
            placeholder={t('gp.phonePlaceholder')}
            autoComplete="off"
            className={`${INPUT_CLASS} tabular-nums`}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-[#0B1F3A]">{t('gp.occupationLabel')}</span>
          <div className="flex gap-2">
            <select
              value={selectedOccupation}
              onChange={(e) => onOccupationSelect(e.target.value)}
              onFocus={scrollFocusedIntoView}
              className="w-[44%] min-h-10 rounded-xl border border-[#CFE0F0] bg-white px-2.5 py-2 text-sm font-medium text-[#0B1F3A] focus:border-[#0C6BA3] focus:outline-none focus:ring-2 focus:ring-[#0C6BA3]/15"
            >
              {OCCUPATION_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {t(`gp.occ.${opt}`)}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={occupation}
              onChange={(e) => onOccupationChange(e.target.value)}
              onFocus={scrollFocusedIntoView}
              placeholder={t('gp.purposePlaceholder')}
              className="flex-1 min-w-0 min-h-10 rounded-xl border border-[#CFE0F0] bg-white px-3 py-2 text-sm font-medium text-[#0B1F3A] placeholder:text-[#475E7B]/55 focus:border-[#0C6BA3] focus:outline-none focus:ring-2 focus:ring-[#0C6BA3]/15"
            />
          </div>
        </label>

        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-[#0B1F3A]">{t('gp.destination')}</span>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#EBF3FA] p-1 border border-[#CFE0F0]">
            <button
              type="button"
              onClick={() => onVisitTypeChange('houses')}
              className={`rounded-lg py-2 text-xs font-semibold transition focus-ring ${
                visitType !== 'general'
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'text-[#475E7B] hover:text-[#0B1F3A]'
              }`}
            >
              {t('gp.specificFlats')}
            </button>
            <button
              type="button"
              onClick={() => onVisitTypeChange('general')}
              className={`rounded-lg py-2 text-xs font-semibold transition focus-ring ${
                visitType === 'general'
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'text-[#475E7B] hover:text-[#0B1F3A]'
              }`}
            >
              {t('gp.general')}
            </button>
          </div>

          {visitType !== 'general' && (
            <div className="flex flex-col gap-2 pt-0.5">
              {houses.map((house, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    type="text"
                    placeholder={t('gp.blockPlaceholder')}
                    value={house.block}
                    onChange={(e) => onHouseChange(idx, 'block', e.target.value)}
                    onFocus={scrollFocusedIntoView}
                    aria-label={`${t('gp.blockPlaceholder')} ${idx + 1}`}
                    className="w-[38%] min-h-10 rounded-xl border border-[#CFE0F0] bg-white px-2.5 py-2 text-sm font-medium text-[#0B1F3A] placeholder:text-[#475E7B]/55 focus:border-[#0C6BA3] focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder={t('gp.flatPlaceholder')}
                    value={house.flat}
                    onChange={(e) => onHouseChange(idx, 'flat', e.target.value)}
                    onFocus={scrollFocusedIntoView}
                    aria-label={`${t('gp.flatPlaceholder')} ${idx + 1}`}
                    className="flex-1 min-w-0 min-h-10 rounded-xl border border-[#CFE0F0] bg-white px-2.5 py-2 text-sm font-medium text-[#0B1F3A] placeholder:text-[#475E7B]/55 focus:border-[#0C6BA3] focus:outline-none"
                  />
                  {houses.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onRemoveHouse(idx)}
                      aria-label={`${t('common.remove')} ${idx + 1}`}
                      className="rounded-xl border border-[#CFE0F0] bg-white px-3 text-xs font-bold text-[#475E7B] hover:bg-[#FEF2F2] hover:text-[#991B1B]"
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={onAddHouse}
                className="self-start text-xs font-semibold text-[#0C6BA3] hover:underline"
              >
                {t('gp.addFlat')}
              </button>
            </div>
          )}
        </div>

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onReadAloud}
            className="flex-1 min-h-9 rounded-xl border border-[#CFE0F0] bg-[#EBF3FA] py-2 px-3 text-xs font-semibold text-[#0B1F3A] hover:bg-[#DCEBFA] transition focus-ring"
          >
            {speaking ? t('gp.speaking') : t('gp.readAloud')}
          </button>
          <button
            type="button"
            onClick={onClearAndReenter}
            className="flex-1 min-h-9 rounded-xl border border-[#CFE0F0] bg-white py-2 px-3 text-xs font-semibold text-[#475E7B] hover:bg-[#EBF3FA] hover:text-[#0B1F3A] transition focus-ring"
          >
            {t('gp.clearReenter')}
          </button>
        </div>

        {formError && (
          <p
            role="alert"
            className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-medium text-[#991B1B]"
          >
            {formError}
          </p>
        )}
      </div>

      <div className="shrink-0 px-4 py-3 border-t border-[#EBF3FA] bg-white flex gap-2.5">
        <button
          type="button"
          onClick={onBack}
          className="min-h-11 rounded-xl border border-[#CFE0F0] bg-white text-[#0B1F3A] py-2.5 px-4 text-sm font-semibold hover:bg-[#EBF3FA] transition focus-ring"
        >
          {t('common.back')}
        </button>
        <button
          type="submit"
          className="flex-1 min-h-11 rounded-xl bg-[#0B1F3A] text-white py-2.5 px-4 text-sm font-semibold hover:bg-[#153055] active:scale-[0.99] transition focus-ring"
        >
          {t('gp.continueOtp')}
        </button>
      </div>
    </form>
  )
}
