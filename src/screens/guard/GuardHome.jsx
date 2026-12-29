import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import GuardShiftControls from '../../components/GuardShiftControls.jsx'
import GuardShell from '../../components/guard/GuardShell.jsx'
import {
  GuardShieldIcon,
  MicGlyph,
  StopGlyph,
} from '../../components/guard/GuardIcons.jsx'
import {
  buildMissingPrompt,
  detectSpeakerLanguage,
  formatDestinationShort,
  formatShortDateTime,
  getMissingVisitorFields,
  matchVisitorByPhone,
  OCCUPATION_OPTIONS,
} from '../../components/guard/guardHelpers.js'
import LiveCamera from '../../components/LiveCamera.jsx'
import VisitorPhoto from '../../components/VisitorPhoto.jsx'
import { useAuth } from '../../context/authHelpers.js'
import {
  createVisit,
  findVisitor,
  getMyGuardShifts,
  listVisits,
  listVisitTargetResidents,
  markIn,
  markOut,
  markVisitorOtpVerified,
  parseVoice,
  saveVisitor,
  sendVisitPush,
  subscribeToVisits,
  uploadVisitorPhoto,
} from '../../services/index.js'
import { sanitizePhoneDigits } from '../../utils/phone.js'
import {
  buildReadbackSpeech,
  extractDigitsFromSpeech,
  getSpeechErrorMessage,
  getSpeechRecognitionConstructor,
  speakText,
  stopSpeaking,
} from '../../utils/speech.js'
import { isReturnVisit } from '../../utils/visitorStatus.js'

const SIMULATED_OTP = '123456'
const SILENCE_AUTO_STOP_MS = 1800

function getVisitDecision(visit) {
  if (visit.visitType === 'general') {
    return visit.visitorOtpVerified
      ? { canMarkIn: true, note: 'OTP verified — ready to mark in.' }
      : { canMarkIn: false, note: 'OTP required before marking in.' }
  }
  const houses = visit.houses || []
  const anyApproved = houses.some((h) => h.status === 'approved')
  const anyUnexpected = houses.some((h) => h.status === 'unexpected')
  const allNo =
    houses.length > 0 && houses.every((h) => h.status === 'rejected' || h.status === 'unexpected')

  if (anyApproved) {
    const flats = houses
      .filter((h) => h.status === 'approved')
      .map((h) => `${h.block}-${h.flat}`)
      .join(', ')
    return {
      canMarkIn: true,
      note: anyUnexpected
        ? `Approved by ${flats} (alert reported elsewhere).`
        : `Approved by ${flats}.`,
    }
  }
  if (allNo) {
    return {
      canMarkIn: false,
      note: anyUnexpected ? 'Resident reported unexpected visitor.' : 'Declined by resident(s).',
    }
  }
  return {
    canMarkIn: false,
    note: anyUnexpected
      ? 'Waiting for response (alert reported).'
      : 'Waiting for resident approval.',
  }
}

function getVisitorShieldVariant(visitor) {
  const hasVerifiedHouse = (visitor?.verifiedHouses?.length || 0) > 0
  if (!hasVerifiedHouse && !visitor?.otpVerified) return null
  if (hasVerifiedHouse && visitor?.otpVerified) return 'green'
  if (hasVerifiedHouse) return 'gold'
  return 'green'
}

export default function GuardHome() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, refreshUser } = useAuth()

  const userIsApprovedGuard = user?.role === 'guard' && user?.membershipStatus === 'approved'
  const userIsOnShift = Boolean(user?.isOnShift)
  const userSocietyId = user?.societyId || null

  // Active view inside the 100dvh guard shell:
  // 'home' | 'saved' | 'match' | 'camera' | 'profile' | 'otp' | 'live' | 'shifts' | 'swap'
  const [view, setView] = useState(() => location.state?.view || 'home')

  // Shifts
  const [shifts, setShifts] = useState([])
  const [shiftsLoading, setShiftsLoading] = useState(true)
  const [shiftsError, setShiftsError] = useState(null)

  // Live visits
  const [visits, setVisits] = useState([])
  const [visitsLoading, setVisitsLoading] = useState(false)
  const [visitsError, setVisitsError] = useState(null)
  const [visitsNotice, setVisitsNotice] = useState(null)
  const [actionVisitId, setActionVisitId] = useState(null)
  const [residentsByVisit, setResidentsByVisit] = useState({})

  // Saved visitors list (tab)
  const [savedVisitors, setSavedVisitors] = useState([])
  const [savedSearch, setSavedSearch] = useState('')
  const [savedLoading, setSavedLoading] = useState(false)
  const [savedError, setSavedError] = useState(null)
  const [savedListening, setSavedListening] = useState(false)

  // Voice capture state (home screen, always hi-IN Hindi + English mix)
  const [listening, setListening] = useState(false)
  const [parsing, setParsing] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [statusMessage, setStatusMessage] = useState('')
  const [voiceError, setVoiceError] = useState(null)
  const [speakerLang, setSpeakerLang] = useState('hi-IN')

  // Visitor entry draft state
  const [name, setName] = useState('')
  const [nameHi, setNameHi] = useState(null)
  const [phone, setPhone] = useState('')
  const [occupation, setOccupation] = useState('')
  const [occupationHi, setOccupationHi] = useState(null)
  const [visitType, setVisitType] = useState('') // '' | 'houses' | 'general'
  const [houses, setHouses] = useState([{ block: '', flat: '' }])

  // Matched saved visitor (strictly matched by 10-digit phone number)
  const [matchedVisitor, setMatchedVisitor] = useState(null)
  const [reusingMatchedPhoto, setReusingMatchedPhoto] = useState(false)

  // Photo capture
  const [photoBlob, setPhotoBlob] = useState(null)
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState(null)
  const [cameraResetKey, setCameraResetKey] = useState(0)

  // Profile / OTP / Saving
  const [formError, setFormError] = useState(null)
  const [otpInput, setOtpInput] = useState('')
  const [otpTranscript, setOtpTranscript] = useState('')
  const [otpListening, setOtpListening] = useState(false)
  const [otpError, setOtpError] = useState(null)
  const [speaking, setSpeaking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploadedPhotoPath, setUploadedPhotoPath] = useState(null)
  const [savedVisitorRecord, setSavedVisitorRecord] = useState(null)

  const mountedRef = useRef(true)
  const recognitionRef = useRef(null)
  const savedRecognitionRef = useRef(null)
  const otpRecognitionRef = useRef(null)
  const silenceTimerRef = useRef(null)
  const sessionTextRef = useRef('')
  const draftRef = useRef({
    name: '',
    nameHi: null,
    phone: '',
    occupation: '',
    occupationHi: null,
    visitType: '',
    houses: [{ block: '', flat: '' }],
  })

  useEffect(() => {
    draftRef.current = { name, nameHi, phone, occupation, occupationHi, visitType, houses }
  }, [name, nameHi, phone, occupation, occupationHi, visitType, houses])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current)
      for (const ref of [recognitionRef, savedRecognitionRef, otpRecognitionRef]) {
        if (ref.current) {
          try {
            ref.current.abort()
          } catch {
            // Ignore cleanup errors.
          }
          ref.current = null
        }
      }
      stopSpeaking()
    }
  }, [])

  useEffect(() => {
    if (location.state?.view) {
      setView(location.state.view)
    }
  }, [location.state])

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl)
      }
    }
  }, [photoPreviewUrl])

  const loadShifts = useCallback(async () => {
    setShiftsLoading(true)
    setShiftsError(null)
    try {
      const result = await getMyGuardShifts()
      if (mountedRef.current) setShifts(result.shifts || [])
    } catch (err) {
      if (mountedRef.current) setShiftsError(err?.message || 'Could not load your shifts.')
    } finally {
      if (mountedRef.current) setShiftsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadShifts()
  }, [loadShifts])

  const loadVisits = useCallback(
    async ({ silent = false } = {}) => {
      if (!userIsApprovedGuard || !userSocietyId) return
      if (!silent) setVisitsLoading(true)
      try {
        const { visits: rows } = await listVisits({ societyId: userSocietyId })
        if (mountedRef.current) {
          setVisits(rows || [])
          setVisitsError(null)
        }
      } catch (err) {
        if (mountedRef.current) setVisitsError(err?.message || 'Could not load visits.')
      } finally {
        if (mountedRef.current && !silent) setVisitsLoading(false)
      }
    },
    [userIsApprovedGuard, userSocietyId],
  )

  useEffect(() => {
    if (!userIsApprovedGuard || !userSocietyId) return undefined
    let cancelled = false
    loadVisits()
    const subscription = subscribeToVisits({
      societyId: userSocietyId,
      onChange: () => {
        if (!cancelled) loadVisits({ silent: true })
      },
    })
    return () => {
      cancelled = true
      subscription.unsubscribe()
    }
  }, [userIsApprovedGuard, userSocietyId, loadVisits])

  const loadSavedVisitors = useCallback(
    async (queryText = '') => {
      if (!userIsApprovedGuard || !userSocietyId) return
      setSavedLoading(true)
      setSavedError(null)
      try {
        const { visitors } = await findVisitor({ societyId: userSocietyId, query: queryText })
        if (mountedRef.current) setSavedVisitors(visitors || [])
      } catch (err) {
        if (mountedRef.current) {
          setSavedError(err?.message || 'Could not load saved visitors.')
        }
      } finally {
        if (mountedRef.current) setSavedLoading(false)
      }
    },
    [userIsApprovedGuard, userSocietyId],
  )

  useEffect(() => {
    if (view !== 'saved' || !userIsApprovedGuard || !userSocietyId) return undefined
    const timer = setTimeout(() => {
      loadSavedVisitors(savedSearch)
    }, 150)
    return () => clearTimeout(timer)
  }, [view, savedSearch, userIsApprovedGuard, userSocietyId, loadSavedVisitors])

  const handleRefreshAll = useCallback(async () => {
    setShiftsError(null)
    await refreshUser()
    await loadShifts()
    await loadVisits({ silent: true })
  }, [refreshUser, loadShifts, loadVisits])

  function stopHomeRecognition({ abort = false } = {}) {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current)
      silenceTimerRef.current = null
    }
    if (recognitionRef.current) {
      try {
        if (abort) recognitionRef.current.abort()
        else recognitionRef.current.stop()
      } catch {
        // Ignore stop/abort errors.
      }
      if (abort) recognitionRef.current = null
    }
    if (abort) setListening(false)
  }

  function stopSavedRecognition() {
    if (savedRecognitionRef.current) {
      try {
        savedRecognitionRef.current.abort()
      } catch {
        // Ignore abort errors.
      }
      savedRecognitionRef.current = null
    }
    setSavedListening(false)
  }

  function stopOtpRecognition() {
    if (otpRecognitionRef.current) {
      try {
        otpRecognitionRef.current.abort()
      } catch {
        // Ignore abort errors.
      }
      otpRecognitionRef.current = null
    }
    setOtpListening(false)
  }

  function resetEntry() {
    stopSpeaking()
    stopHomeRecognition({ abort: true })
    stopOtpRecognition()
    setName('')
    setNameHi(null)
    setPhone('')
    setOccupation('')
    setOccupationHi(null)
    setVisitType('')
    setHouses([{ block: '', flat: '' }])
    setTranscript('')
    setStatusMessage('')
    setVoiceError(null)
    setFormError(null)
    setMatchedVisitor(null)
    setReusingMatchedPhoto(false)
    setPhotoBlob(null)
    setPhotoPreviewUrl(null)
    setCameraResetKey((k) => k + 1)
    setUploadedPhotoPath(null)
    setSavedVisitorRecord(null)
    setOtpInput('')
    setOtpTranscript('')
    setOtpError(null)
    setSpeaking(false)
  }

  function handleSelectNav(target) {
    stopSpeaking()
    stopHomeRecognition({ abort: true })
    stopSavedRecognition()
    stopOtpRecognition()
    if (target === 'home') {
      setView('home')
      return
    }
    setView(target)
  }

  // Strictly match saved visitors by 10-digit phone number, NEVER by name.
  async function checkAndAdvance(draftOverride = null, langOverride = null) {
    const draft = draftOverride || draftRef.current
    const activeLang = langOverride || speakerLang || 'hi-IN'
    const missing = getMissingVisitorFields(draft, activeLang)

    if (missing.length > 0) {
      const prompt = buildMissingPrompt(missing, activeLang)
      setStatusMessage(prompt)
      setVoiceError(null)
      speakText(prompt, activeLang, 1.05)
      return false
    }

    setStatusMessage('')
    setVoiceError(null)
    stopSpeaking()

    const cleanPhone = sanitizePhoneDigits(draft.phone)
    if (userSocietyId && cleanPhone.length === 10) {
      try {
        const { visitors } = await findVisitor({ societyId: userSocietyId, query: cleanPhone })
        if (!mountedRef.current) return false
        const exactMatch = matchVisitorByPhone(visitors, cleanPhone)
        if (exactMatch) {
          setMatchedVisitor(exactMatch)
          setView('match')
          return true
        }
      } catch {
        // Proceed to camera if lookup fails so gate flow is never blocked.
      }
    }

    setMatchedVisitor(null)
    setReusingMatchedPhoto(false)
    setView('camera')
    return true
  }

  async function handleParseCapturedSpeech(textToParse) {
    const clean = String(textToParse || '').trim()
    if (!clean) {
      setVoiceError('No speech detected. Tap the mic and speak clearly.')
      return
    }

    const detectedLang = detectSpeakerLanguage(clean)
    setSpeakerLang(detectedLang)
    setTranscript(clean)
    setParsing(true)
    setVoiceError(null)
    setStatusMessage(detectedLang === 'hi-IN' ? 'समझ रहे हैं…' : 'Understanding…')

    try {
      const result = await parseVoice({
        transcript: clean,
        language: 'hi-IN',
        societyId: userSocietyId,
      })
      if (!mountedRef.current) return

      const current = draftRef.current
      const nextDraft = {
        name: result.name || current.name,
        nameHi: result.name ? result.nameHi || null : current.nameHi,
        phone: result.phone ? sanitizePhoneDigits(result.phone) || current.phone : current.phone,
        occupation: result.occupation || current.occupation,
        occupationHi: result.occupation ? result.occupationHi || null : current.occupationHi,
        visitType:
          result.visitType === 'general'
            ? 'general'
            : result.visitType === 'houses' && result.houses.length > 0
              ? 'houses'
              : current.visitType,
        houses:
          result.visitType === 'general'
            ? [{ block: '', flat: '' }]
            : result.visitType === 'houses' && result.houses.length > 0
              ? result.houses.map((h) => ({ block: h.block || '', flat: h.flat || '' }))
              : current.houses,
      }

      setName(nextDraft.name)
      setNameHi(nextDraft.nameHi)
      setPhone(nextDraft.phone)
      setOccupation(nextDraft.occupation)
      setOccupationHi(nextDraft.occupationHi)
      setVisitType(nextDraft.visitType)
      setHouses(nextDraft.houses)
      draftRef.current = nextDraft

      // Auto-run OK check immediately after parsing.
      await checkAndAdvance(nextDraft, detectedLang)
    } catch (err) {
      if (!mountedRef.current) return
      setStatusMessage('')
      setVoiceError(
        err?.message || 'Could not understand speech. Tap the mic to retry or enter manually.',
      )
    } finally {
      if (mountedRef.current) setParsing(false)
    }
  }

  function handleMicPress() {
    if (listening) {
      stopHomeRecognition({ abort: false })
      return
    }
    if (parsing) return

    setVoiceError(null)
    setStatusMessage('')
    stopSpeaking()

    const SpeechRecognition = getSpeechRecognitionConstructor()
    if (!SpeechRecognition) {
      setVoiceError('Speech recognition is not supported on this browser. Enter details manually.')
      return
    }

    sessionTextRef.current = ''
    const recognition = new SpeechRecognition()
    // Written rule: recognise in hi-IN (Hindi + English mix).
    recognition.lang = 'hi-IN'
    recognition.continuous = true
    recognition.interimResults = true
    recognition.maxAlternatives = 1

    let finalBuffer = ''
    let interimBuffer = ''
    let hadError = false

    const scheduleAutoStop = () => {
      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current)
      silenceTimerRef.current = setTimeout(() => {
        silenceTimerRef.current = null
        if (recognitionRef.current === recognition) {
          try {
            recognition.stop()
          } catch {
            // Ignore stop error.
          }
        }
      }, SILENCE_AUTO_STOP_MS)
    }

    recognition.onstart = () => {
      if (mountedRef.current) {
        setListening(true)
        setStatusMessage('Listening… Speak name, phone, work, and flat or General.')
      }
    }

    recognition.onresult = (event) => {
      let nextFinal = ''
      let nextInterim = ''
      for (let i = 0; i < event.results.length; i += 1) {
        const chunk = event.results[i][0]?.transcript || ''
        if (event.results[i].isFinal) nextFinal += `${chunk} `
        else nextInterim += `${chunk} `
      }
      finalBuffer = nextFinal.trim()
      interimBuffer = nextInterim.trim()
      const combined = [finalBuffer, interimBuffer].filter(Boolean).join(' ').trim()
      sessionTextRef.current = combined
      if (mountedRef.current) {
        setTranscript(combined)
        setStatusMessage(combined)
      }
      if (combined) scheduleAutoStop()
    }

    recognition.onerror = (event) => {
      if (event.error === 'no-speech') return
      hadError = true
      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current)
        silenceTimerRef.current = null
      }
      if (!mountedRef.current) return
      setListening(false)
      setStatusMessage('')
      setVoiceError(getSpeechErrorMessage(event.error))
    }

    recognition.onend = () => {
      recognitionRef.current = null
      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current)
        silenceTimerRef.current = null
      }
      if (!mountedRef.current) return
      setListening(false)
      const captured = sessionTextRef.current.trim()
      if (captured && !hadError) {
        handleParseCapturedSpeech(captured)
      } else if (!hadError) {
        setStatusMessage('')
        setVoiceError('No speech detected. Tap the mic and speak clearly.')
      }
    }

    recognitionRef.current = recognition
    try {
      recognition.start()
    } catch (err) {
      recognitionRef.current = null
      setListening(false)
      setVoiceError(err?.message || 'Could not start the microphone.')
    }
  }

  function handleSpeakSavedPhone() {
    if (savedListening) {
      stopSavedRecognition()
      return
    }
    const SpeechRecognition = getSpeechRecognitionConstructor()
    if (!SpeechRecognition) {
      setSavedError('Speech recognition is not supported on this browser.')
      return
    }
    setSavedError(null)
    const recognition = new SpeechRecognition()
    recognition.lang = 'hi-IN'
    recognition.continuous = false
    recognition.interimResults = false
    recognition.maxAlternatives = 1

    recognition.onstart = () => {
      if (mountedRef.current) setSavedListening(true)
    }
    recognition.onresult = async (event) => {
      const raw = event.results?.[0]?.[0]?.transcript || ''
      const digits = sanitizePhoneDigits(extractDigitsFromSpeech(raw))
      if (!mountedRef.current) return
      if (digits) {
        setSavedSearch(digits)
        if (digits.length === 10 && userSocietyId) {
          try {
            const { visitors } = await findVisitor({ societyId: userSocietyId, query: digits })
            const exact = matchVisitorByPhone(visitors, digits)
            if (exact && mountedRef.current) {
              navigate(`/guard/visitor/${exact.id}`)
            }
          } catch {
            // Leave search query visible so list loads normally.
          }
        }
      } else {
        setSavedSearch(raw.trim())
      }
    }
    recognition.onerror = (event) => {
      if (mountedRef.current) {
        setSavedListening(false)
        setSavedError(getSpeechErrorMessage(event.error))
      }
    }
    recognition.onend = () => {
      savedRecognitionRef.current = null
      if (mountedRef.current) setSavedListening(false)
    }
    savedRecognitionRef.current = recognition
    try {
      recognition.start()
    } catch {
      savedRecognitionRef.current = null
      setSavedListening(false)
    }
  }

  function handleConfirmMatchedVisitor() {
    if (!matchedVisitor) return
    setName(matchedVisitor.name || name)
    setPhone(sanitizePhoneDigits(matchedVisitor.phone) || phone)
    if (!occupation && matchedVisitor.occupation) {
      setOccupation(matchedVisitor.occupation)
    }
    setSavedVisitorRecord(matchedVisitor)
    if (matchedVisitor.photoUrl) {
      setUploadedPhotoPath(matchedVisitor.photoUrl)
      setReusingMatchedPhoto(true)
    }
    setView('profile')
  }

  function handleRejectMatchedVisitor() {
    setMatchedVisitor(null)
    setSavedVisitorRecord(null)
    setUploadedPhotoPath(null)
    setReusingMatchedPhoto(false)
    setView('camera')
  }

  function handlePhotoCapture(blob) {
    setPhotoBlob(blob)
    setUploadedPhotoPath(null)
    setReusingMatchedPhoto(false)
    setPhotoPreviewUrl(URL.createObjectURL(blob))
    setFormError(null)
  }

  function handleHouseChange(index, field, value) {
    setHouses((prev) => prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item)))
  }

  function handleReadAloud() {
    const { text, lang } = buildReadbackSpeech({
      language: speakerLang,
      name: name.trim(),
      nameHi,
      phone: phone.trim(),
      occupation: occupation.trim(),
      occupationHi,
      visitType,
      houses,
    })
    setSpeaking(true)
    speakText(text, lang, 1.1).finally(() => {
      if (mountedRef.current) setSpeaking(false)
    })
  }

  function handleProceedToOtp(e) {
    e?.preventDefault?.()
    setFormError(null)
    const cleanPhone = sanitizePhoneDigits(phone)
    if (!name.trim()) {
      setFormError('Enter visitor name.')
      return
    }
    if (cleanPhone.length !== 10) {
      setFormError('Enter a valid 10-digit phone number.')
      return
    }
    if (!occupation.trim()) {
      setFormError('Select or enter occupation / purpose.')
      return
    }
    const dest = formatDestinationShort(visitType, houses)
    if (!dest) {
      setFormError('Enter at least one block and flat, or choose General.')
      return
    }
    if (!photoBlob && !reusingMatchedPhoto && !uploadedPhotoPath) {
      setFormError('Capture a live visitor photo first.')
      return
    }
    stopSpeaking()
    setOtpError(null)
    setView('otp')
    const otpPrompt = speakerLang === 'hi-IN' ? 'कृपया OTP बताइए' : 'Please tell the OTP'
    speakText(otpPrompt, speakerLang, 1.05)
  }

  function handleStartOtpSpeech() {
    if (otpListening) {
      stopOtpRecognition()
      return
    }
    setOtpError(null)
    const SpeechRecognition = getSpeechRecognitionConstructor()
    if (!SpeechRecognition) {
      setOtpError('Speech recognition is not supported. Type the OTP below.')
      return
    }
    const recognition = new SpeechRecognition()
    recognition.lang = 'hi-IN'
    recognition.continuous = false
    recognition.interimResults = false
    recognition.maxAlternatives = 1
    recognition.onstart = () => {
      if (mountedRef.current) setOtpListening(true)
    }
    recognition.onresult = (event) => {
      const raw = event.results?.[0]?.[0]?.transcript || ''
      const digits = extractDigitsFromSpeech(raw)
      if (!mountedRef.current) return
      setOtpTranscript(raw)
      if (digits) setOtpInput(digits.slice(0, 6))
      else setOtpError('Could not hear digits. Please say or type the 6-digit OTP.')
    }
    recognition.onerror = (event) => {
      if (mountedRef.current) {
        setOtpListening(false)
        setOtpError(getSpeechErrorMessage(event.error))
      }
    }
    recognition.onend = () => {
      otpRecognitionRef.current = null
      if (mountedRef.current) setOtpListening(false)
    }
    otpRecognitionRef.current = recognition
    try {
      recognition.start()
    } catch {
      otpRecognitionRef.current = null
      setOtpListening(false)
    }
  }

  async function persistVisit({ verifyOtp }) {
    const isGeneral = visitType === 'general'
    if (isGeneral && !verifyOtp) {
      setOtpError('OTP is required for General visits.')
      return
    }
    setSaving(true)
    setOtpError(null)
    setFormError(null)
    stopSpeaking()
    stopOtpRecognition()

    try {
      if (!userSocietyId) {
        throw new Error('Could not find your active society. Refresh shift status and try again.')
      }

      let photoPath = uploadedPhotoPath
      if (!photoPath) {
        const uploaded = await uploadVisitorPhoto({ societyId: userSocietyId, file: photoBlob })
        photoPath = uploaded.path
        setUploadedPhotoPath(photoPath)
      }

      let visitor = savedVisitorRecord
      if (!visitor) {
        const saved = await saveVisitor({
          societyId: userSocietyId,
          name: name.trim(),
          phone: sanitizePhoneDigits(phone),
          occupation: occupation.trim(),
          purpose: occupation.trim(),
          photoUrl: photoPath,
        })
        visitor = saved.visitor
        setSavedVisitorRecord(visitor)
      }

      if (verifyOtp && !visitor.otpVerified) {
        const verified = await markVisitorOtpVerified({ visitorId: visitor.id })
        visitor = {
          ...visitor,
          otpVerified: verified.otpVerified,
          otpVerifiedAt: verified.otpVerifiedAt,
        }
        setSavedVisitorRecord(visitor)
      }

      const { visit } = await createVisit({
        societyId: userSocietyId,
        visitorId: visitor.id,
        visitorName: visitor.name,
        visitorPhone: visitor.phone,
        purpose: occupation.trim(),
        visitType: isGeneral ? 'general' : 'houses',
        houses: isGeneral ? [] : houses,
        rawTranscript: transcript.trim() || null,
        visitorPhotoPath: photoPath,
      })

      setVisits((prev) => [visit, ...prev.filter((item) => item.id !== visit.id)])
      if (!isGeneral) {
        sendVisitPush({ visitId: visit.id }).catch(() => {})
      }
      resetEntry()
      setVisitsNotice(isGeneral ? 'General visit created.' : 'Visit sent for approval.')
      setView('live')
    } catch (err) {
      setOtpError(err?.message || 'Could not save visit. Please try again.')
    } finally {
      if (mountedRef.current) setSaving(false)
    }
  }

  function handleVerifyOtpSubmit(e) {
    e?.preventDefault?.()
    const cleanOtp = otpInput.replace(/\D/g, '')
    if (cleanOtp !== SIMULATED_OTP) {
      setOtpError(`Incorrect OTP. Demo OTP is ${SIMULATED_OTP}.`)
      return
    }
    persistVisit({ verifyOtp: true })
  }

  async function handleMarkIn(visit) {
    if (!visit?.id) return
    setActionVisitId(visit.id)
    setVisitsError(null)
    setVisitsNotice(null)
    try {
      await markIn({ visitId: visit.id })
      await loadVisits({ silent: true })
      if (isReturnVisit(visit)) {
        sendVisitPush({ visitId: visit.id, event: 'return_in' }).catch(() => {})
      }
    } catch (err) {
      setVisitsError(err?.message || 'Could not mark visitor in.')
    } finally {
      if (mountedRef.current) setActionVisitId(null)
    }
  }

  async function handleMarkOut(visit) {
    if (!visit?.id) return
    setActionVisitId(visit.id)
    setVisitsError(null)
    setVisitsNotice(null)
    try {
      await markOut({ visitId: visit.id })
      await loadVisits({ silent: true })
      if (isReturnVisit(visit)) {
        sendVisitPush({ visitId: visit.id, event: 'return_out' }).catch(() => {})
      }
    } catch (err) {
      setVisitsError(err?.message || 'Could not mark visitor out.')
    } finally {
      if (mountedRef.current) setActionVisitId(null)
    }
  }

  async function handleLoadVisitResidents(visitId) {
    if (residentsByVisit[visitId]) return
    try {
      const { residents } = await listVisitTargetResidents({ visitId })
      if (mountedRef.current) {
        setResidentsByVisit((prev) => ({ ...prev, [visitId]: residents || [] }))
      }
    } catch {
      if (mountedRef.current) {
        setResidentsByVisit((prev) => ({ ...prev, [visitId]: [] }))
      }
    }
  }

  const tabsRow = (activeTab) => (
    <div className="shrink-0 flex gap-2.5">
      <button
        type="button"
        onClick={() => handleSelectNav('home')}
        className={`flex-1 rounded-[12px] border-2 py-2.5 px-3 text-[15px] font-semibold transition ${
          activeTab === 'home'
            ? 'bg-[#38BDF8] border-[#38BDF8] text-[#0B1F3A]'
            : 'bg-white border-[#93C5FD] text-[#0B1F3A]'
        }`}
      >
        New Visitor
      </button>
      <button
        type="button"
        onClick={() => handleSelectNav('saved')}
        className={`flex-1 rounded-[12px] border-2 py-2.5 px-3 text-[15px] font-semibold transition ${
          activeTab === 'saved'
            ? 'bg-[#38BDF8] border-[#38BDF8] text-[#0B1F3A]'
            : 'bg-white border-[#93C5FD] text-[#0B1F3A]'
        }`}
      >
        Saved Visitors
      </button>
    </div>
  )

  const capturedSummary = [
    name && { label: name, ok: true },
    sanitizePhoneDigits(phone).length === 10 && { label: sanitizePhoneDigits(phone), ok: true },
    occupation && { label: occupation, ok: true },
    formatDestinationShort(visitType, houses) && {
      label: formatDestinationShort(visitType, houses),
      ok: true,
    },
  ].filter(Boolean)

  const isGeneral = visitType === 'general'

  const activeNav =
    view === 'saved'
      ? 'saved'
      : view === 'live'
        ? 'live'
        : view === 'shifts'
          ? 'shifts'
          : view === 'swap'
            ? 'swap'
            : 'home'

  return (
    <GuardShell
      user={user}
      shifts={shifts}
      onRefreshShift={handleRefreshAll}
      activeNav={activeNav}
      onSelectNav={handleSelectNav}
    >
      {/* VIEW: HOME (New Visitor — Speak) */}
      {view === 'home' && (
        <main className="flex-1 min-h-0 flex flex-col gap-3.5 p-4 overflow-hidden">
          {tabsRow('home')}

          {!userIsOnShift && (
            <div className="shrink-0 rounded-[12px] bg-[#DCEEFF] border-2 border-[#93C5FD] px-3 py-2 flex items-center justify-between gap-2 text-xs font-semibold text-[#0B1F3A]">
              <span>You are off shift. New entries require an active shift.</span>
              <button
                type="button"
                onClick={() => handleSelectNav('shifts')}
                className="shrink-0 rounded-[8px] bg-[#38BDF8] text-[#0B1F3A] px-2.5 py-1 font-bold"
              >
                Set Shift
              </button>
            </div>
          )}

          <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleMicPress}
              disabled={!userIsOnShift || parsing}
              aria-label={listening ? 'Stop Listening' : 'Tap Mic and Speak'}
              className={`relative w-[170px] h-[170px] rounded-full flex flex-col items-center justify-center gap-2 text-[14px] leading-tight font-semibold text-white border-[8px] border-white transition active:scale-95 disabled:opacity-50 ${
                listening
                  ? 'bg-[#0284C7] shadow-[0_0_0_4px_#38BDF8,0_10px_22px_rgba(2,132,199,0.4)]'
                  : 'bg-[#0B1F3A] shadow-[0_0_0_2px_#93C5FD,0_8px_18px_rgba(11,31,58,0.3)]'
              }`}
            >
              {listening && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-2 rounded-full border-4 border-[#38BDF8] animate-ping opacity-45"
                />
              )}
              {listening ? <StopGlyph /> : <MicGlyph />}
              <span className="whitespace-nowrap px-2">
                {parsing
                  ? 'Understanding…'
                  : listening
                    ? 'Tap to Stop'
                    : 'Tap Mic & Speak'}
              </span>
            </button>

            {userIsOnShift && (
              <button
                type="button"
                onClick={() => {
                  setMatchedVisitor(null)
                  setReusingMatchedPhoto(false)
                  setView('camera')
                }}
                className="text-xs font-semibold text-[#0B1F3A]/80 underline underline-offset-2 hover:text-[#0B1F3A]"
              >
                Skip Voice & Enter Manually
              </button>
            )}
          </div>

          <div className="shrink-0 flex items-center gap-2.5">
            <div
              aria-live="polite"
              aria-label="Transcript"
              className="flex-1 min-h-[82px] max-h-[130px] overflow-y-auto rounded-[14px] bg-[#DCEEFF] p-3 text-sm font-medium text-[#0B1F3A] flex flex-col gap-1.5"
            >
              {voiceError ? (
                <p role="alert" className="text-[#c62828] font-semibold">
                  {voiceError}
                </p>
              ) : statusMessage ? (
                <p className="font-semibold">{statusMessage}</p>
              ) : transcript ? (
                <p>{transcript}</p>
              ) : (
                <p className="text-[#0B1F3A]/60">
                  Say visitor name, 10-digit phone, occupation, and flat or General.
                </p>
              )}

              {capturedSummary.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {capturedSummary.map((item, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center rounded-full bg-white border border-[#93C5FD] px-2 py-0.5 text-[11px] font-bold text-[#0B1F3A]"
                    >
                      ✓ {item.label}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => checkAndAdvance()}
              disabled={!userIsOnShift || parsing}
              className="shrink-0 w-[72px] h-[72px] rounded-full bg-[#15803d] text-white font-bold text-base shadow-md hover:brightness-95 active:scale-95 transition disabled:opacity-45"
            >
              OK
            </button>
          </div>
        </main>
      )}

      {/* VIEW: SAVED VISITORS */}
      {view === 'saved' && (
        <main className="flex-1 min-h-0 flex flex-col gap-3 p-4 overflow-hidden">
          {tabsRow('saved')}

          <div className="shrink-0 flex gap-2">
            <input
              type="search"
              placeholder="Search by Phone or Name"
              value={savedSearch}
              onChange={(e) => setSavedSearch(e.target.value)}
              className="flex-1 min-w-0 rounded-[12px] border-2 border-[#93C5FD] bg-white px-3 py-2 text-sm font-medium text-[#0B1F3A] placeholder:text-[#0B1F3A]/50 focus:border-[#0B1F3A] focus:outline-none"
            />
            {savedSearch && (
              <button
                type="button"
                onClick={() => setSavedSearch('')}
                className="shrink-0 rounded-[12px] border-2 border-[#93C5FD] bg-white px-3 py-2 text-sm font-semibold text-[#0B1F3A]"
              >
                Clear
              </button>
            )}
          </div>

          {savedError && (
            <p role="alert" className="shrink-0 rounded-[12px] bg-red-50 border border-red-400 px-3 py-2 text-xs font-semibold text-[#c62828]">
              {savedError}
            </p>
          )}

          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2 pr-0.5">
            {savedLoading ? (
              <p className="text-sm font-medium text-[#0B1F3A]/70 py-6 text-center">
                Loading saved visitors…
              </p>
            ) : savedVisitors.length === 0 ? (
              <p className="text-sm font-medium text-[#0B1F3A]/70 py-6 text-center">
                No matching saved visitors found.
              </p>
            ) : (
              savedVisitors.map((visitor) => {
                const shield = getVisitorShieldVariant(visitor)
                return (
                  <button
                    key={visitor.id}
                    type="button"
                    onClick={() => navigate(`/guard/visitor/${visitor.id}`)}
                    className="w-full text-left rounded-[14px] border-2 border-[#93C5FD] bg-white p-2.5 flex items-center gap-2.5 hover:bg-[#DCEEFF]/40 active:scale-[0.99] transition"
                  >
                    <VisitorPhoto
                      path={visitor.photoUrl}
                      alt={visitor.name}
                      className="w-11 h-11 rounded-[10px] object-cover border border-[#93C5FD] bg-[#DCEEFF] shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-sm text-[#0B1F3A] truncate">
                          {visitor.name}
                        </span>
                        {shield && <GuardShieldIcon variant={shield} className="w-4 h-[18px] shrink-0" />}
                      </div>
                      <p className="text-xs text-[#0B1F3A]/75 truncate">
                        {visitor.occupation || visitor.purpose || 'Visitor'} ·{' '}
                        <span className="tabular-nums">{visitor.phone || 'No Phone'}</span>
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        visitor.activeVisit
                          ? 'bg-[#16a34a] text-white'
                          : 'bg-[#DCEEFF] text-[#0B1F3A]'
                      }`}
                    >
                      {visitor.activeVisit ? 'Inside' : 'Outside'}
                    </span>
                  </button>
                )
              })
            )}
          </div>

          <button
            type="button"
            onClick={handleSpeakSavedPhone}
            className={`shrink-0 w-full rounded-[12px] border-2 py-2.5 px-4 text-[15px] font-semibold transition ${
              savedListening
                ? 'bg-[#0284C7] border-[#0284C7] text-white'
                : 'bg-[#DCEEFF] border-[#93C5FD] text-[#0B1F3A]'
            }`}
          >
            {savedListening ? 'Listening… Tap to Stop' : '🎤 Speak Phone Number'}
          </button>
        </main>
      )}

      {/* VIEW: MATCHED SAVED VISITOR (matched by phone number) */}
      {view === 'match' && matchedVisitor && (
        <main className="flex-1 min-h-0 flex flex-col gap-3.5 p-4 overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col items-center justify-center gap-3 text-center">
            <span className="rounded-full bg-[#DCEEFF] border border-[#93C5FD] px-3 py-1 text-xs font-bold text-[#0B1F3A]">
              Saved Visitor Matched by Phone
            </span>
            <VisitorPhoto
              path={matchedVisitor.photoUrl}
              alt={matchedVisitor.name}
              className="w-40 h-40 rounded-[16px] object-cover border-2 border-[#93C5FD] bg-[#DCEEFF]"
            />
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-[#0B1F3A]">{matchedVisitor.name}</h2>
              {getVisitorShieldVariant(matchedVisitor) && (
                <GuardShieldIcon
                  variant={getVisitorShieldVariant(matchedVisitor)}
                  className="w-5 h-6"
                />
              )}
            </div>
            <p className="text-sm font-medium text-[#0B1F3A]/80">
              {matchedVisitor.occupation || matchedVisitor.purpose || 'Visitor'} ·{' '}
              <span className="tabular-nums font-semibold">{matchedVisitor.phone}</span>
            </p>
            {matchedVisitor.verifiedHouses?.length > 0 && (
              <p className="text-xs font-semibold text-[#15803d]">
                Previously Approved:{' '}
                {matchedVisitor.verifiedHouses.map((h) => `${h.block}-${h.flat}`).join(', ')}
              </p>
            )}
          </div>

          <div className="shrink-0 flex gap-2.5">
            <button
              type="button"
              onClick={handleConfirmMatchedVisitor}
              className="flex-1 rounded-[12px] border-2 border-[#38BDF8] bg-[#38BDF8] text-[#0B1F3A] py-3 px-3 text-[15px] font-bold"
            >
              Yes, Same Person
            </button>
            <button
              type="button"
              onClick={handleRejectMatchedVisitor}
              className="flex-1 rounded-[12px] border-2 border-[#93C5FD] bg-white text-[#0B1F3A] py-3 px-3 text-[15px] font-semibold"
            >
              No
            </button>
          </div>
        </main>
      )}

      {/* VIEW: LIVE CAMERA (Step 3 upgrades this into dedicated GuardCameraStep) */}
      {view === 'camera' && (
        <main className="flex-1 min-h-0 flex flex-col gap-3 p-4 overflow-hidden">
          <h2 className="shrink-0 text-lg font-bold text-[#0B1F3A]">Visitor Live Photo</h2>
          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3">
            <LiveCamera
              key={cameraResetKey}
              label="Capture Live Photo"
              facingMode="environment"
              alt="Captured visitor photo"
              onCapture={handlePhotoCapture}
              previewUrl={photoPreviewUrl}
            />
          </div>
          <div className="shrink-0 flex gap-2.5">
            <button
              type="button"
              onClick={() => setView('home')}
              className="rounded-[12px] border-2 border-[#93C5FD] bg-white text-[#0B1F3A] py-3 px-4 text-sm font-semibold"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => setView('profile')}
              disabled={!photoBlob && !reusingMatchedPhoto && !uploadedPhotoPath}
              className="flex-1 rounded-[12px] border-2 border-[#38BDF8] bg-[#38BDF8] text-[#0B1F3A] py-3 px-4 text-sm font-bold disabled:opacity-45"
            >
              Continue to Profile
            </button>
          </div>
        </main>
      )}

      {/* VIEW: FULL VISITOR PROFILE (Step 4 upgrades this into dedicated GuardProfileStep) */}
      {view === 'profile' && (
        <form onSubmit={handleProceedToOtp} className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-3">
            <div className="flex items-center gap-3">
              {photoPreviewUrl ? (
                <img
                  src={photoPreviewUrl}
                  alt="Visitor"
                  className="w-14 h-14 rounded-[12px] object-cover border-2 border-[#93C5FD] shrink-0"
                />
              ) : uploadedPhotoPath ? (
                <VisitorPhoto
                  path={uploadedPhotoPath}
                  alt={name || 'Visitor'}
                  className="w-14 h-14 rounded-[12px] object-cover border-2 border-[#93C5FD] shrink-0"
                />
              ) : null}
              <div className="flex-1 min-w-0">
                <h2 className="text-lg font-bold text-[#0B1F3A]">Visitor Profile</h2>
                <button
                  type="button"
                  onClick={() => setView('camera')}
                  className="text-xs font-semibold text-[#0284C7] underline"
                >
                  Retake Photo
                </button>
              </div>
            </div>

            <label className="flex flex-col gap-1 text-xs font-bold text-[#0B1F3A]">
              Visitor Name
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value)
                  setNameHi(null)
                }}
                placeholder="Full Name"
                className="rounded-[12px] border-2 border-[#93C5FD] bg-white px-3 py-2 text-sm font-medium text-[#0B1F3A]"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-bold text-[#0B1F3A]">
              Phone Number
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(sanitizePhoneDigits(e.target.value))}
                placeholder="10-Digit Mobile Number"
                className="rounded-[12px] border-2 border-[#93C5FD] bg-white px-3 py-2 text-sm font-medium tabular-nums text-[#0B1F3A]"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-bold text-[#0B1F3A]">
              Occupation / Purpose
              <div className="flex gap-2">
                <select
                  value={OCCUPATION_OPTIONS.includes(occupation) ? occupation : 'Other'}
                  onChange={(e) => {
                    const val = e.target.value
                    setOccupation(val === 'Other' ? '' : val)
                    setOccupationHi(null)
                  }}
                  className="w-[44%] rounded-[12px] border-2 border-[#93C5FD] bg-white px-2.5 py-2 text-sm font-medium text-[#0B1F3A]"
                >
                  {OCCUPATION_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={occupation}
                  onChange={(e) => {
                    setOccupation(e.target.value)
                    setOccupationHi(null)
                  }}
                  placeholder="Purpose"
                  className="flex-1 min-w-0 rounded-[12px] border-2 border-[#93C5FD] bg-white px-3 py-2 text-sm font-medium text-[#0B1F3A]"
                />
              </div>
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setVisitType('houses')}
                className={`flex-1 rounded-[12px] border-2 py-2 px-3 text-sm font-semibold ${
                  visitType !== 'general'
                    ? 'bg-[#38BDF8] border-[#38BDF8] text-[#0B1F3A]'
                    : 'bg-white border-[#93C5FD] text-[#0B1F3A]'
                }`}
              >
                Specific Flat(s)
              </button>
              <button
                type="button"
                onClick={() => setVisitType('general')}
                className={`flex-1 rounded-[12px] border-2 py-2 px-3 text-sm font-semibold ${
                  visitType === 'general'
                    ? 'bg-[#38BDF8] border-[#38BDF8] text-[#0B1F3A]'
                    : 'bg-white border-[#93C5FD] text-[#0B1F3A]'
                }`}
              >
                General
              </button>
            </div>

            {visitType !== 'general' && (
              <div className="flex flex-col gap-2">
                {houses.map((h, idx) => (
                  <div key={idx} className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Block (e.g. B)"
                      value={h.block}
                      onChange={(e) => handleHouseChange(idx, 'block', e.target.value)}
                      className="w-1/3 rounded-[12px] border-2 border-[#93C5FD] bg-white px-2.5 py-2 text-sm font-medium"
                    />
                    <input
                      type="text"
                      placeholder="Flat (e.g. 204)"
                      value={h.flat}
                      onChange={(e) => handleHouseChange(idx, 'flat', e.target.value)}
                      className="flex-1 min-w-0 rounded-[12px] border-2 border-[#93C5FD] bg-white px-2.5 py-2 text-sm font-medium"
                    />
                    {houses.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setHouses((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded-[12px] border-2 border-[#93C5FD] px-2.5 text-sm font-bold"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setHouses((prev) => [...prev, { block: '', flat: '' }])}
                  className="self-start text-xs font-bold text-[#0284C7] underline"
                >
                  + Add Another Flat
                </button>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={handleReadAloud}
                className="flex-1 rounded-[12px] border-2 border-[#93C5FD] bg-[#DCEEFF] py-2 px-3 text-xs font-bold text-[#0B1F3A]"
              >
                {speaking ? 'Speaking…' : 'Review & Read Aloud'}
              </button>
              <button
                type="button"
                onClick={() => {
                  resetEntry()
                  setView('home')
                }}
                className="flex-1 rounded-[12px] border-2 border-[#93C5FD] bg-white py-2 px-3 text-xs font-bold text-[#0B1F3A]"
              >
                Clear & Re-enter
              </button>
            </div>

            {formError && (
              <p role="alert" className="rounded-[12px] bg-red-50 border border-red-400 px-3 py-2 text-xs font-semibold text-[#c62828]">
                {formError}
              </p>
            )}
          </div>

          {/* Pinned bottom CTA so keyboard never hides it */}
          <div className="shrink-0 p-3 border-t border-[#DCEEFF] bg-white flex gap-2">
            <button
              type="button"
              onClick={() => setView('camera')}
              className="rounded-[12px] border-2 border-[#93C5FD] bg-white text-[#0B1F3A] py-2.5 px-3.5 text-sm font-semibold"
            >
              Back
            </button>
            <button
              type="submit"
              className="flex-1 rounded-[12px] border-2 border-[#38BDF8] bg-[#38BDF8] text-[#0B1F3A] py-2.5 px-4 text-[15px] font-bold"
            >
              Continue to OTP
            </button>
          </div>
        </form>
      )}

      {/* VIEW: OTP (Step 4 upgrades this into dedicated GuardOtpStep) */}
      {view === 'otp' && (
        <form onSubmit={handleVerifyOtpSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={handleStartOtpSpeech}
              disabled={saving}
              aria-label="Speak OTP"
              className={`w-[148px] h-[148px] rounded-full flex flex-col items-center justify-center gap-1.5 text-xs font-semibold text-white border-[8px] border-white transition active:scale-95 ${
                otpListening
                  ? 'bg-[#0284C7] shadow-[0_0_0_4px_#38BDF8]'
                  : 'bg-[#0B1F3A] shadow-[0_0_0_2px_#93C5FD,0_8px_18px_rgba(11,31,58,0.3)]'
              }`}
            >
              {otpListening ? <StopGlyph className="w-9 h-9" /> : <MicGlyph className="w-10 h-12" />}
              <span>{otpListening ? 'Listening…' : 'Speak OTP'}</span>
            </button>

            <h2 className="text-lg font-bold text-[#0B1F3A]">Please Tell the OTP</h2>
            <p className="text-xs text-[#0B1F3A]/70 text-center">
              Demo OTP: <strong className="tabular-nums">{SIMULATED_OTP}</strong>
              {isGeneral ? ' · Required for General visits' : ''}
            </p>
            {otpTranscript && (
              <p className="text-xs font-medium text-[#0B1F3A] bg-[#DCEEFF] rounded-lg px-2.5 py-1">
                Heard: {otpTranscript}
              </p>
            )}

            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={otpInput}
              onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Enter 6-Digit OTP"
              className="w-full max-w-[240px] rounded-[12px] border-2 border-[#93C5FD] bg-white px-3 py-2.5 text-center text-2xl font-bold tracking-[0.28em] tabular-nums text-[#0B1F3A]"
            />

            {otpError && (
              <p role="alert" className="w-full rounded-[12px] bg-red-50 border border-red-400 px-3 py-2 text-xs font-semibold text-[#c62828] text-center">
                {otpError}
              </p>
            )}
          </div>

          <div className="shrink-0 p-3 border-t border-[#DCEEFF] bg-white flex flex-col gap-2">
            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-[12px] border-2 border-[#38BDF8] bg-[#38BDF8] text-[#0B1F3A] py-2.5 px-4 text-[15px] font-bold disabled:opacity-50"
            >
              {saving ? 'Sending…' : 'Verify & Send for Approval'}
            </button>
            {!isGeneral && (
              <button
                type="button"
                onClick={() => persistVisit({ verifyOtp: false })}
                disabled={saving}
                className="w-full rounded-[12px] border-2 border-[#93C5FD] bg-white text-[#0B1F3A] py-2 px-3 text-sm font-semibold disabled:opacity-50"
              >
                Send Without OTP (Unverified)
              </button>
            )}
            <button
              type="button"
              onClick={() => setView('profile')}
              disabled={saving}
              className="text-xs font-semibold text-[#0B1F3A]/75 py-1 underline"
            >
              Back to Profile
            </button>
          </div>
        </form>
      )}

      {/* VIEW: LIVE GATE VISITS (Step 5 refines compact cards & shields) */}
      {view === 'live' && (
        <main className="flex-1 min-h-0 flex flex-col gap-2.5 p-4 overflow-hidden">
          <div className="shrink-0 flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-[#0B1F3A]">Live Gate Visits</h2>
            <button
              type="button"
              onClick={() => loadVisits()}
              className="rounded-[10px] border-2 border-[#93C5FD] bg-white px-2.5 py-1 text-xs font-bold text-[#0B1F3A]"
            >
              Refresh
            </button>
          </div>

          {visitsNotice && (
            <p className="shrink-0 rounded-[12px] bg-[#DCEEFF] border border-[#93C5FD] px-3 py-1.5 text-xs font-semibold text-[#0B1F3A]">
              {visitsNotice}
            </p>
          )}
          {visitsError && (
            <p role="alert" className="shrink-0 rounded-[12px] bg-red-50 border border-red-400 px-3 py-1.5 text-xs font-semibold text-[#c62828]">
              {visitsError}
            </p>
          )}

          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2 pr-0.5">
            {visitsLoading ? (
              <p className="text-sm text-[#0B1F3A]/70 py-6 text-center">Loading visits…</p>
            ) : visits.length === 0 ? (
              <p className="text-sm text-[#0B1F3A]/70 py-6 text-center">
                No visits yet. Add a new visitor.
              </p>
            ) : (
              visits.map((visit) => {
                const decision = getVisitDecision(visit)
                const busy = actionVisitId === visit.id
                const dest =
                  visit.visitType === 'general'
                    ? 'General'
                    : (visit.houses || []).map((h) => `${h.block}-${h.flat}`).join(', ')
                const isApproved =
                  visit.visitType === 'general'
                    ? Boolean(visit.visitorOtpVerified)
                    : (visit.houses || []).some((h) => h.status === 'approved')
                const shieldVariant =
                  visit.visitorOtpVerified && (visit.gateStatus === 'in' || isApproved)
                    ? 'green'
                    : isApproved
                      ? 'gold'
                      : null

                return (
                  <article
                    key={visit.id}
                    className="rounded-[14px] border-2 border-[#93C5FD] bg-white p-2.5 flex flex-col gap-2"
                  >
                    <div className="flex items-start gap-2.5">
                      <VisitorPhoto
                        path={visit.visitorPhotoPath}
                        alt={visit.visitorName}
                        className="w-11 h-11 rounded-[10px] object-cover border border-[#93C5FD] bg-[#DCEEFF] shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-sm text-[#0B1F3A] truncate">
                          {visit.visitorName}
                        </p>
                        <p className="text-xs text-[#0B1F3A]/80 truncate">
                          {visit.purpose} · {dest}
                        </p>
                        <p className="text-[11px] text-[#0B1F3A]/60">
                          {formatShortDateTime(visit.createdAt)}
                        </p>
                      </div>
                      {shieldVariant ? (
                        <GuardShieldIcon variant={shieldVariant} className="w-6 h-7 shrink-0" />
                      ) : (
                        <span className="shrink-0 rounded-full bg-[#DCEEFF] px-2 py-0.5 text-[10px] font-bold text-[#0B1F3A] capitalize">
                          {visit.gateStatus}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-[#0B1F3A]/75 font-medium truncate">
                        {decision.note}
                      </span>
                      {userIsOnShift && visit.gateStatus === 'waiting' && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {visit.visitType === 'houses' && !residentsByVisit[visit.id] && (
                            <button
                              type="button"
                              onClick={() => handleLoadVisitResidents(visit.id)}
                              className="rounded-[8px] border border-[#93C5FD] bg-[#DCEEFF] px-2 py-1 font-bold text-[#0B1F3A]"
                            >
                              Call
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleMarkIn(visit)}
                            disabled={busy || !decision.canMarkIn}
                            className="rounded-[8px] bg-[#38BDF8] px-2.5 py-1 font-bold text-[#0B1F3A] disabled:opacity-40"
                          >
                            {busy ? '…' : 'Mark In'}
                          </button>
                        </div>
                      )}
                      {userIsOnShift && visit.gateStatus === 'in' && (
                        <button
                          type="button"
                          onClick={() => handleMarkOut(visit)}
                          disabled={busy}
                          className="shrink-0 rounded-[8px] border border-[#0B1F3A] bg-[#DCEEFF] px-2.5 py-1 font-bold text-[#0B1F3A] disabled:opacity-40"
                        >
                          {busy ? '…' : 'Mark Out'}
                        </button>
                      )}
                    </div>

                    {residentsByVisit[visit.id]?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[#DCEEFF]">
                        {residentsByVisit[visit.id].map((r) =>
                          r.phone ? (
                            <a
                              key={`${r.houseId}-${r.userId}`}
                              href={`tel:${r.phone}`}
                              className="inline-flex items-center gap-1 rounded-[8px] bg-[#DCEEFF] border border-[#93C5FD] px-2 py-1 text-[11px] font-bold text-[#0B1F3A]"
                            >
                              📞 {r.block}-{r.flat} {r.name}
                            </a>
                          ) : null,
                        )}
                      </div>
                    )}
                  </article>
                )
              })
            )}
          </div>

          <button
            type="button"
            onClick={() => handleSelectNav('home')}
            className="shrink-0 w-full rounded-[12px] border-2 border-[#38BDF8] bg-[#38BDF8] text-[#0B1F3A] py-2.5 px-4 text-[15px] font-bold"
          >
            New Visitor
          </button>
        </main>
      )}

      {/* VIEW: SHIFTS / COVER-SWAP (Step 6 splits & styles GuardShiftControls) */}
      {(view === 'shifts' || view === 'swap') && (
        <main className="flex-1 min-h-0 flex flex-col gap-3 p-4 overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 pr-0.5">
            {shiftsError && (
              <p role="alert" className="rounded-[12px] bg-red-50 border border-red-400 px-3 py-2 text-xs font-semibold text-[#c62828]">
                {shiftsError}
              </p>
            )}
            <GuardShiftControls
              societyId={userSocietyId}
              userId={user?.id}
              shifts={shifts}
              shiftsLoading={shiftsLoading}
              onShiftChanged={handleRefreshAll}
            />
          </div>
          <button
            type="button"
            onClick={() => handleSelectNav('home')}
            className="shrink-0 w-full rounded-[12px] border-2 border-[#93C5FD] bg-white text-[#0B1F3A] py-2.5 px-4 text-sm font-semibold"
          >
            Back to Home
          </button>
        </main>
      )}
    </GuardShell>
  )
}
