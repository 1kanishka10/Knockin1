import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import GuardCameraStep from '../../components/guard/GuardCameraStep.jsx'
import GuardLiveVisitsStep from '../../components/guard/GuardLiveVisitsStep.jsx'
import GuardOtpStep from '../../components/guard/GuardOtpStep.jsx'
import GuardProfileStep from '../../components/guard/GuardProfileStep.jsx'
import GuardShell from '../../components/guard/GuardShell.jsx'
import { GuardShieldIcon, MicGlyph, StopGlyph } from '../../components/guard/GuardIcons.jsx'
import {
  buildMissingPrompt,
  detectSpeakerLanguage,
  formatDestinationShort,
  getMissingVisitorFields,
  matchVisitorByPhone,
} from '../../components/guard/guardHelpers.js'
import VisitorPhoto from '../../components/VisitorPhoto.jsx'
import { useAuth } from '../../context/authHelpers.js'
import { useLanguage } from '../../context/languageHelpers.js'
import {
  createVisit,
  findVisitor,
  getMyGuardShifts,
  listVisits,
  listVisitTargetResidents,
  markIn,
  markOut,
  parseVoice,
  saveVisitor,
  sendVisitorOtp,
  sendVisitPush,
  subscribeToVisits,
  uploadVisitorPhoto,
  verifyVisitorOtp,
} from '../../services/index.js'
import { sanitizePhoneDigits } from '../../utils/phone.js'
import {
  blobToBase64,
  buildReadbackSpeech,
  extractDigitsFromSpeech,
  getSpeechErrorMessage,
  getSpeechRecognitionConstructor,
  isAudioRecordingSupported,
  isIosChrome,
  pickRecorderMimeType,
  speakText,
  stopSpeaking,
} from '../../utils/speech.js'
import { isReturnVisit } from '../../utils/visitorStatus.js'

const SILENCE_AUTO_STOP_MS = 5000
const MAX_AUDIO_RECORD_MS = 120000

function getVisitorShieldVariant(visitor) {
  const hasVerifiedHouse = (visitor?.verifiedHouses?.length || 0) > 0
  if (hasVerifiedHouse && visitor?.otpVerified) return 'green'
  if (hasVerifiedHouse) return 'gold'
  return 'pending'
}

export default function GuardHome() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, refreshUser } = useAuth()
  const { lang, t, trErr } = useLanguage()

  const userIsApprovedGuard = user?.role === 'guard' && user?.membershipStatus === 'approved'
  const userIsOnShift = Boolean(user?.isOnShift)
  const userSocietyId = user?.societyId || null

  const [view, setView] = useState(() => {
    const initial = location.state?.view
    if (!initial || initial === 'shifts' || initial === 'swap') return 'home'
    return initial
  })

  // Shifts
  const [shifts, setShifts] = useState([])

  // Live visits
  const [visits, setVisits] = useState([])
  const [visitsLoading, setVisitsLoading] = useState(false)
  const [visitsError, setVisitsError] = useState(null)
  const [visitsNotice, setVisitsNotice] = useState(null)
  const [actionVisitId, setActionVisitId] = useState(null)
  const [residentsByVisit, setResidentsByVisit] = useState({})

  // Saved visitors list
  const [savedVisitors, setSavedVisitors] = useState([])
  const [savedSearch, setSavedSearch] = useState('')
  const [savedLoading, setSavedLoading] = useState(false)
  const [savedError, setSavedError] = useState(null)
  const [savedListening, setSavedListening] = useState(false)

  // Voice capture state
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
  const [visitType, setVisitType] = useState('')
  const [houses, setHouses] = useState([{ block: '', flat: '' }])

  // Matched saved visitor
  const [matchedVisitor, setMatchedVisitor] = useState(null)
  const [reusingMatchedPhoto, setReusingMatchedPhoto] = useState(false)

  // Photo capture
  const [photoBlob, setPhotoBlob] = useState(null)
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState(null)

  // Profile / OTP / Saving
  const [formError, setFormError] = useState(null)
  const [otpInput, setOtpInput] = useState('')
  const [otpTranscript, setOtpTranscript] = useState('')
  const [otpListening, setOtpListening] = useState(false)
  const [otpError, setOtpError] = useState(null)
  const [otpSentTo, setOtpSentTo] = useState('')
  const [otpSending, setOtpSending] = useState(false)
  const [otpResendCooldown, setOtpResendCooldown] = useState(0)
  const [speaking, setSpeaking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploadedPhotoPath, setUploadedPhotoPath] = useState(null)
  const [savedVisitorRecord, setSavedVisitorRecord] = useState(null)

  const mountedRef = useRef(true)
  const recognitionRef = useRef(null)
  const savedRecognitionRef = useRef(null)
  const otpRecognitionRef = useRef(null)
  const silenceTimerRef = useRef(null)
  const mediaRecorderRef = useRef(null)
  const mediaStreamRef = useRef(null)
  const audioChunksRef = useRef([])
  const abortAudioRef = useRef(false)
  const maxRecordTimerRef = useRef(null)
  const sessionTextRef = useRef('')
  const autoMarkedInRef = useRef(new Set())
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
      if (maxRecordTimerRef.current) clearTimeout(maxRecordTimerRef.current)
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        abortAudioRef.current = true
        try {
          mediaRecorderRef.current.stop()
        } catch {
          // Ignore stop errors.
        }
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop())
        mediaStreamRef.current = null
      }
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
    const nextView = location.state?.view
    if (!nextView || nextView === 'shifts' || nextView === 'swap') return undefined
    const timer = setTimeout(() => setView(nextView), 0)
    return () => clearTimeout(timer)
  }, [location.state])

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl)
      }
    }
  }, [photoPreviewUrl])

  useEffect(() => {
    if (otpResendCooldown <= 0) return undefined
    const timer = setTimeout(() => {
      setOtpResendCooldown((prev) => Math.max(0, prev - 1))
    }, 1000)
    return () => clearTimeout(timer)
  }, [otpResendCooldown])

  const loadShifts = useCallback(async () => {
    try {
      const result = await getMyGuardShifts()
      if (mountedRef.current) setShifts(result.shifts || [])
    } catch {
      // Shift loading error is non-blocking; off-shift banner reflects server state.
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    getMyGuardShifts()
      .then((result) => {
        if (!cancelled) {
          setShifts(result.shifts || [])
        }
      })
      .catch(() => {
        // Ignore non-blocking shift fetch error.
      })
    return () => {
      cancelled = true
    }
  }, [])

  const autoMarkEligibleVisits = useCallback(
    async (rows) => {
      if (!userIsOnShift || !Array.isArray(rows) || rows.length === 0) return
      for (const visit of rows) {
        if (!visit?.id || visit.gateStatus !== 'waiting') continue
        if (autoMarkedInRef.current.has(visit.id)) continue

        const isGeneral = visit.visitType === 'general'
        const houseApproved =
          !isGeneral && (visit.houses || []).some((h) => h.status === 'approved')
        const generalOtpReady = isGeneral && visit.visitorOtpVerified === true
        if (!houseApproved && !generalOtpReady) continue

        autoMarkedInRef.current.add(visit.id)
        try {
          await markIn({ visitId: visit.id })
          if (mountedRef.current) {
            setVisits((prev) =>
              prev.map((item) =>
                item.id === visit.id
                  ? { ...item, gateStatus: 'in', inAt: item.inAt || new Date().toISOString() }
                  : item,
              ),
            )
          }
          if (isReturnVisit(visit)) {
            sendVisitPush({ visitId: visit.id, event: 'return_in' }).catch(() => {})
          }
        } catch {
          // Leave in set so we don't spam retries on DB-blocked transitions.
        }
      }
    },
    [userIsOnShift],
  )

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
        await autoMarkEligibleVisits(rows || [])
      } catch (err) {
        if (mountedRef.current) {
          setVisitsError({ raw: err?.message, fallback: 'gl.errLoadVisits' })
        }
      } finally {
        if (mountedRef.current && !silent) setVisitsLoading(false)
      }
    },
    [userIsApprovedGuard, userSocietyId, autoMarkEligibleVisits],
  )

  useEffect(() => {
    if (!userIsApprovedGuard || !userSocietyId) return undefined
    let cancelled = false
    listVisits({ societyId: userSocietyId })
      .then(({ visits: rows }) => {
        if (!cancelled) {
          setVisits(rows || [])
          setVisitsError(null)
          autoMarkEligibleVisits(rows || [])
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setVisitsError({ raw: err?.message, fallback: 'gl.errLoadVisits' })
        }
      })
      .finally(() => {
        if (!cancelled) setVisitsLoading(false)
      })
    const subscription = subscribeToVisits({
      societyId: userSocietyId,
      onChange: () => {
        if (!cancelled) loadVisits({ silent: true })
      },
    })
    const handleVisibilityOrFocus = () => {
      if (!cancelled && document.visibilityState === 'visible') {
        loadVisits({ silent: true })
      }
    }
    window.addEventListener('focus', handleVisibilityOrFocus)
    document.addEventListener('visibilitychange', handleVisibilityOrFocus)
    const pollTimer = setInterval(() => {
      if (!cancelled && document.visibilityState === 'visible') {
        loadVisits({ silent: true })
      }
    }, 4000)

    return () => {
      cancelled = true
      clearInterval(pollTimer)
      window.removeEventListener('focus', handleVisibilityOrFocus)
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus)
      subscription.unsubscribe()
    }
  }, [userIsApprovedGuard, userSocietyId, loadVisits, autoMarkEligibleVisits])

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
          setSavedError({ raw: err?.message, fallback: 'gl.errLoadSaved' })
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
    await refreshUser()
    await loadShifts()
    await loadVisits({ silent: true })
  }, [refreshUser, loadShifts, loadVisits])

  function stopHomeRecognition({ abort = false } = {}) {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current)
      silenceTimerRef.current = null
    }
    if (maxRecordTimerRef.current) {
      clearTimeout(maxRecordTimerRef.current)
      maxRecordTimerRef.current = null
    }
    if (mediaRecorderRef.current) {
      const recorder = mediaRecorderRef.current
      abortAudioRef.current = Boolean(abort)
      const isActive = recorder.state !== 'inactive'
      if (isActive) {
        try {
          recorder.stop()
        } catch {
          // Ignore stop/abort errors.
        }
      }
      if (abort || !isActive) {
        mediaRecorderRef.current = null
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((track) => track.stop())
          mediaStreamRef.current = null
        }
        setListening(false)
      }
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
    setUploadedPhotoPath(null)
    setSavedVisitorRecord(null)
    setOtpInput('')
    setOtpTranscript('')
    setOtpError(null)
    setOtpSentTo('')
    setOtpResendCooldown(0)
    setSpeaking(false)
  }

  function handleSelectNav(target) {
    stopSpeaking()
    stopHomeRecognition({ abort: true })
    stopSavedRecognition()
    stopOtpRecognition()
    setView(target === 'home' ? 'home' : target)
  }

  async function checkAndAdvance(draftOverride = null, langOverride = null) {
    const draft = draftOverride || draftRef.current
    const activeLang = langOverride || speakerLang || 'hi-IN'
    const missing = getMissingVisitorFields(draft, activeLang)

    if (missing.length > 0) {
      const prompt = buildMissingPrompt(missing, activeLang)
      setStatusMessage(prompt)
      setVoiceError(null)
      speakText(prompt, activeLang, 0.95)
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
        // Proceed to camera if lookup fails.
      }
    }

    setMatchedVisitor(null)
    setReusingMatchedPhoto(false)
    setView('camera')
    return true
  }

  async function applyParsedVoiceResult(result, fallbackLang = null) {
    if (!mountedRef.current) return
    const resolvedTranscript = String(result.rawTranscript || '').trim()
    const detectedLang = fallbackLang || detectSpeakerLanguage(resolvedTranscript)
    setSpeakerLang(detectedLang)
    if (resolvedTranscript) setTranscript(resolvedTranscript)

    const current = draftRef.current
    const parsedPhone = result.phone ? sanitizePhoneDigits(result.phone) : ''
    const currentPhone = sanitizePhoneDigits(current.phone)
    const nextPhone =
      parsedPhone.length === 10
        ? parsedPhone
        : currentPhone.length === 10
          ? currentPhone
          : parsedPhone || currentPhone
    const nextDraft = {
      name: result.name || current.name,
      nameHi: result.name ? result.nameHi || null : current.nameHi,
      phone: nextPhone,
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

    await checkAndAdvance(nextDraft, detectedLang)
  }

  async function handleParseCapturedSpeech(textToParse) {
    const clean = String(textToParse || '').trim()
    if (!clean) {
      setVoiceError({ fallback: 'gl.errNoSpeech' })
      return
    }

    const detectedLang = detectSpeakerLanguage(clean)
    setSpeakerLang(detectedLang)
    setTranscript(clean)
    setParsing(true)
    setVoiceError(null)
    setStatusMessage(t('gh.understanding'))

    try {
      const result = await parseVoice({
        transcript: clean,
        language: 'hi-IN',
        societyId: userSocietyId,
      })
      await applyParsedVoiceResult(result, detectedLang)
    } catch (err) {
      if (!mountedRef.current) return
      setStatusMessage('')
      setVoiceError({ raw: err?.message, fallback: 'gl.errParse' })
    } finally {
      if (mountedRef.current) setParsing(false)
    }
  }

  async function handleParseRecordedAudio(blob, mimeType) {
    if (!blob || blob.size < 256) {
      setVoiceError({ fallback: 'gl.errNoSpeech' })
      return
    }
    setParsing(true)
    setVoiceError(null)
    setStatusMessage(t('gh.understanding'))
    try {
      const audioBase64 = await blobToBase64(blob)
      const result = await parseVoice({
        audioBase64,
        audioMimeType: mimeType || blob.type || 'audio/mp4',
        language: 'hi-IN',
        societyId: userSocietyId,
      })
      await applyParsedVoiceResult(result)
    } catch (err) {
      if (!mountedRef.current) return
      setStatusMessage('')
      setVoiceError({ raw: err?.message, fallback: 'gl.errParse' })
    } finally {
      if (mountedRef.current) setParsing(false)
    }
  }

  async function startAudioRecordingFallback() {
    if (!isAudioRecordingSupported()) {
      setVoiceError({ fallback: 'gl.errSpeechUnsupported' })
      return
    }
    abortAudioRef.current = false
    audioChunksRef.current = []

    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (err) {
      if (!mountedRef.current) return
      const errName = err?.name || ''
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setVoiceError({ raw: getSpeechErrorMessage('not-allowed'), fallback: 'gl.errMicStart' })
      } else {
        setVoiceError({ raw: err?.message, fallback: 'gl.errMicStart' })
      }
      return
    }

    if (!mountedRef.current) {
      stream.getTracks().forEach((track) => track.stop())
      return
    }

    mediaStreamRef.current = stream
    const mimeType = pickRecorderMimeType()
    let recorder
    try {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
    } catch {
      try {
        recorder = new MediaRecorder(stream)
      } catch (err) {
        stream.getTracks().forEach((track) => track.stop())
        mediaStreamRef.current = null
        setVoiceError({ raw: err?.message, fallback: 'gl.errMicStart' })
        return
      }
    }

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        audioChunksRef.current.push(event.data)
      }
    }

    recorder.onerror = () => {
      if (maxRecordTimerRef.current) {
        clearTimeout(maxRecordTimerRef.current)
        maxRecordTimerRef.current = null
      }
      mediaRecorderRef.current = null
      audioChunksRef.current = []
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop())
        mediaStreamRef.current = null
      }
      if (!mountedRef.current) return
      setListening(false)
      setStatusMessage('')
      setVoiceError({ fallback: 'gl.errMicStart' })
    }

    recorder.onstop = () => {
      const resolvedMime = recorder.mimeType || mimeType || 'audio/mp4'
      const chunks = audioChunksRef.current
      audioChunksRef.current = []
      mediaRecorderRef.current = null
      if (maxRecordTimerRef.current) {
        clearTimeout(maxRecordTimerRef.current)
        maxRecordTimerRef.current = null
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop())
        mediaStreamRef.current = null
      }
      if (!mountedRef.current) return
      setListening(false)
      if (abortAudioRef.current) {
        abortAudioRef.current = false
        return
      }
      const blob = new Blob(chunks, { type: resolvedMime })
      handleParseRecordedAudio(blob, resolvedMime)
    }

    mediaRecorderRef.current = recorder
    try {
      recorder.start(250)
      setListening(true)
      setStatusMessage(t('gh.listeningTapStop'))
      maxRecordTimerRef.current = setTimeout(() => {
        maxRecordTimerRef.current = null
        if (mediaRecorderRef.current === recorder && recorder.state !== 'inactive') {
          try {
            recorder.stop()
          } catch {
            // Ignore stop error.
          }
        }
      }, MAX_AUDIO_RECORD_MS)
    } catch (err) {
      stream.getTracks().forEach((track) => track.stop())
      mediaStreamRef.current = null
      mediaRecorderRef.current = null
      setListening(false)
      setVoiceError({ raw: err?.message, fallback: 'gl.errMicStart' })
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
    if (!SpeechRecognition || isIosChrome()) {
      startAudioRecordingFallback()
      return
    }

    sessionTextRef.current = ''
    const recognition = new SpeechRecognition()
    recognition.lang = 'hi-IN'
    recognition.continuous = true
    recognition.interimResults = true
    recognition.maxAlternatives = 1

    let hadError = false
    let latestInterim = ''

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
        setStatusMessage(t('gh.listening'))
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
      latestInterim = nextInterim.trim()
      const combined = [nextFinal.trim(), latestInterim].filter(Boolean).join(' ').trim()
      if (!combined) return
      // Only update sessionTextRef with the fullest transcript so earlier words are never dropped.
      if (combined.length >= sessionTextRef.current.length || nextFinal.trim()) {
        sessionTextRef.current = combined
      }
      if (mountedRef.current) {
        setTranscript(sessionTextRef.current)
        setStatusMessage(sessionTextRef.current)
      }
      scheduleAutoStop()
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
      setVoiceError({ raw: getSpeechErrorMessage(event.error), fallback: 'gl.errNoSpeech' })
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
        setVoiceError({ fallback: 'gl.errNoSpeech' })
      }
    }

    recognitionRef.current = recognition
    try {
      recognition.start()
    } catch (err) {
      recognitionRef.current = null
      setListening(false)
      setVoiceError({ raw: err?.message, fallback: 'gl.errMicStart' })
    }
  }

  function handleSpeakSavedPhone() {
    if (savedListening) {
      stopSavedRecognition()
      return
    }
    const SpeechRecognition = getSpeechRecognitionConstructor()
    if (!SpeechRecognition) {
      setSavedError({ fallback: 'gl.errSpeechUnsupported' })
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
      const raw = (event.results?.[0]?.[0]?.transcript || '')
        .trim()
        .replace(/[.,!?।]+$/g, '')
        .trim()
      if (!mountedRef.current) return
      const digits = sanitizePhoneDigits(extractDigitsFromSpeech(raw))
      const looksLikePhone = digits.length >= 6 && !/\p{L}{3,}/u.test(raw)
      if (looksLikePhone) {
        setSavedSearch(digits)
        if (digits.length === 10 && userSocietyId) {
          try {
            const { visitors } = await findVisitor({ societyId: userSocietyId, query: digits })
            const exact = matchVisitorByPhone(visitors, digits)
            if (exact && mountedRef.current) {
              navigate(`/guard/visitor/${exact.id}`)
            }
          } catch {
            // Keep query visible.
          }
        }
      } else {
        setSavedSearch(raw)
      }
    }
    recognition.onerror = (event) => {
      if (mountedRef.current) {
        setSavedListening(false)
        setSavedError({ raw: getSpeechErrorMessage(event.error), fallback: 'gl.errNoSpeech' })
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
    setHouses((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item)),
    )
  }

  function handleReadAloud() {
    const readLang = lang === 'hi' ? 'hi-IN' : 'en-IN'
    const { text, lang: speechLang } = buildReadbackSpeech({
      language: readLang,
      name: name.trim(),
      nameHi,
      phone: phone.trim(),
      occupation: occupation.trim(),
      occupationHi,
      visitType,
      houses,
    })
    setSpeaking(true)
    speakText(text, speechLang, 0.98).finally(() => {
      if (mountedRef.current) setSpeaking(false)
    })
  }

  async function handleSendVisitorOtp(targetPhone = null) {
    const cleanPhone = sanitizePhoneDigits(targetPhone ?? phone)
    if (!userSocietyId) {
      setOtpError(t('gl.errNoSociety'))
      return
    }
    if (cleanPhone.length !== 10) {
      setOtpError(t('gp.errPhone'))
      return
    }
    setOtpSending(true)
    setOtpError(null)
    try {
      const result = await sendVisitorOtp({
        societyId: userSocietyId,
        phone: cleanPhone,
      })
      if (!mountedRef.current) return
      setOtpSentTo(result.maskedPhone || cleanPhone)
      setOtpResendCooldown(result.cooldownSeconds || 30)
    } catch (err) {
      if (!mountedRef.current) return
      if (err?.retryAfterSeconds) {
        setOtpResendCooldown(Number(err.retryAfterSeconds))
      }
      setOtpError(trErr(err?.message, 'go.errSendOtp'))
    } finally {
      if (mountedRef.current) setOtpSending(false)
    }
  }

  function handleProceedToOtp(e) {
    e?.preventDefault?.()
    setFormError(null)
    const cleanPhone = sanitizePhoneDigits(phone)
    if (!name.trim()) {
      setFormError(t('gp.errName'))
      return
    }
    if (cleanPhone.length !== 10) {
      setFormError(t('gp.errPhone'))
      return
    }
    if (!occupation.trim()) {
      setFormError(t('gp.errOcc'))
      return
    }
    const dest = formatDestinationShort(visitType, houses, t('gh.generalVisit'))
    if (!dest) {
      setFormError(t('gp.errDest'))
      return
    }
    if (!photoBlob && !reusingMatchedPhoto && !uploadedPhotoPath) {
      setFormError(t('gp.errPhoto'))
      return
    }
    stopSpeaking()
    setOtpInput('')
    setOtpError(null)
    setOtpSentTo('')
    setView('otp')
    const otpPrompt = speakerLang === 'hi-IN' ? 'कृपया OTP बताइए' : 'Please enter the OTP sent by SMS'
    speakText(otpPrompt, speakerLang, 1.05)
    handleSendVisitorOtp(cleanPhone)
  }

  function handleStartOtpSpeech() {
    if (otpListening) {
      stopOtpRecognition()
      return
    }
    setOtpError(null)
    const SpeechRecognition = getSpeechRecognitionConstructor()
    if (!SpeechRecognition) {
      setOtpError(t('go.errSpeechUnsupported'))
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
      else setOtpError(t('go.errNoDigits'))
    }
    recognition.onerror = (event) => {
      if (mountedRef.current) {
        setOtpListening(false)
        setOtpError(trErr(getSpeechErrorMessage(event.error), 'gl.errNoSpeech'))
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
      setOtpError(t('go.errGeneralRequired'))
      return
    }
    setSaving(true)
    setOtpError(null)
    setFormError(null)
    stopSpeaking()
    stopOtpRecognition()

    try {
      if (!userSocietyId) {
        throw new Error('NO_SOCIETY')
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
        const cleanOtp = otpInput.replace(/\D/g, '')
        const verified = await verifyVisitorOtp({
          visitorId: visitor.id,
          societyId: userSocietyId,
          phone: sanitizePhoneDigits(phone),
          code: cleanOtp,
        })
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

      let finalVisit = visit
      // Auto mark-in immediately on submit for OTP-verified general visits
      // (unverified general visits are blocked by DB trigger enforce_visit_gate_transition).
      if (isGeneral && visitor.otpVerified && visit.gateStatus === 'waiting') {
        autoMarkedInRef.current.add(visit.id)
        try {
          const marked = await markIn({ visitId: visit.id })
          finalVisit = { ...visit, gateStatus: marked.gateStatus, inAt: marked.inAt }
        } catch {
          // Keep visit in waiting state if DB rejects transition.
        }
      }

      setVisits((prev) => [finalVisit, ...prev.filter((item) => item.id !== finalVisit.id)])
      if (!isGeneral) {
        sendVisitPush({ visitId: visit.id }).catch(() => {})
      }
      resetEntry()
      setVisitsNotice(isGeneral ? t('gh.generalVisitCreated') : t('gh.visitSent'))
      setView('live')
    } catch (err) {
      setOtpError(
        err?.message === 'NO_SOCIETY'
          ? t('gl.errNoSociety')
          : trErr(err?.message, 'gl.errSaveVisit'),
      )
    } finally {
      if (mountedRef.current) setSaving(false)
    }
  }

  function handleVerifyOtpSubmit(e) {
    e?.preventDefault?.()
    const cleanOtp = otpInput.replace(/\D/g, '')
    if (!/^\d{6}$/.test(cleanOtp)) {
      setOtpError(t('go.errEnterSixDigits'))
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
      setVisitsError({ raw: err?.message, fallback: 'gl.errMarkIn' })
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
      setVisitsError({ raw: err?.message, fallback: 'gl.errMarkOut' })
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
    <div className="shrink-0 grid grid-cols-2 gap-1 rounded-xl bg-[#EBF3FA] p-1 border border-[#CFE0F0]">
      <button
        type="button"
        onClick={() => handleSelectNav('home')}
        className={`rounded-lg py-2 px-3 text-xs font-semibold transition focus-ring ${
          activeTab === 'home'
            ? 'bg-[#0B1F3A] text-white shadow-xs'
            : 'text-[#475E7B] hover:text-[#0B1F3A]'
        }`}
      >
        {t('gh.newVisitor')}
      </button>
      <button
        type="button"
        onClick={() => handleSelectNav('saved')}
        className={`rounded-lg py-2 px-3 text-xs font-semibold transition focus-ring ${
          activeTab === 'saved'
            ? 'bg-[#0B1F3A] text-white shadow-xs'
            : 'text-[#475E7B] hover:text-[#0B1F3A]'
        }`}
      >
        {t('gh.savedVisitors')}
      </button>
    </div>
  )

  const capturedSummary = [
    name && { label: name },
    sanitizePhoneDigits(phone).length === 10 && { label: sanitizePhoneDigits(phone) },
    occupation && { label: occupation },
    formatDestinationShort(visitType, houses, t('gh.generalVisit')) && {
      label: formatDestinationShort(visitType, houses, t('gh.generalVisit')),
    },
  ].filter(Boolean)

  const isGeneral = visitType === 'general'

  const activeNav = view === 'saved' ? 'saved' : view === 'live' ? 'live' : 'home'

  return (
    <GuardShell
      user={user}
      shifts={shifts}
      onRefreshShift={handleRefreshAll}
      activeNav={activeNav}
      onSelectNav={handleSelectNav}
    >
      {/* VIEW: HOME (Voice Entry) */}
      {view === 'home' && (
        <main className="flex-1 min-h-0 flex flex-col gap-3.5 p-4 overflow-hidden bg-[#F3F7FB]">
          {tabsRow('home')}

          {!userIsOnShift && (
            <div className="shrink-0 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2.5 text-xs font-medium text-[#92400E]">
              {t('gh.offShiftBanner')}
            </div>
          )}

          <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3.5">
            <button
              type="button"
              onClick={handleMicPress}
              disabled={!userIsOnShift || parsing}
              aria-label={listening ? t('gh.tapToStop') : t('gh.tapMic')}
              className={`relative w-[166px] h-[166px] rounded-full flex flex-col items-center justify-center gap-2 text-xs font-semibold text-white border-[7px] border-white transition active:scale-95 focus-ring disabled:opacity-50 ${
                listening
                  ? 'bg-[#0C6BA3] shadow-[0_0_0_3px_#7BBCE4,0_10px_22px_rgba(12,107,163,0.3)]'
                  : 'bg-[#0B1F3A] shadow-[0_0_0_1px_#CFE0F0,0_10px_20px_rgba(11,31,58,0.18)]'
              }`}
            >
              {listening && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-2 rounded-full border-3 border-[#7BBCE4] animate-ping opacity-45"
                />
              )}
              {listening ? <StopGlyph /> : <MicGlyph />}
              <span className="whitespace-nowrap px-2">
                {parsing
                  ? t('gh.understanding')
                  : listening
                    ? t('gh.tapToStop')
                    : t('gh.tapMic')}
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
                className="text-xs font-semibold text-[#0C6BA3] hover:underline underline-offset-2 focus-ring rounded px-2 py-1"
              >
                {t('gh.skipVoice')}
              </button>
            )}
          </div>

          <div className="shrink-0 flex items-end gap-2.5">
            <div
              aria-live="polite"
              aria-label={t('gh.transcriptLabel')}
              className="flex-1 min-h-[84px] max-h-[132px] overflow-y-auto app-scroll rounded-2xl bg-white border border-[#CFE0F0] p-3 text-xs font-medium text-[#0B1F3A] flex flex-col gap-1.5 shadow-xs"
            >
              {voiceError ? (
                <p role="alert" className="text-[#991B1B] font-semibold">
                  {trErr(voiceError.raw, voiceError.fallback)}
                </p>
              ) : statusMessage ? (
                <p className="font-semibold leading-relaxed">{statusMessage}</p>
              ) : transcript ? (
                <p className="leading-relaxed">{transcript}</p>
              ) : (
                <p className="text-[#475E7B] leading-relaxed">{t('gh.transcriptHint')}</p>
              )}

              {capturedSummary.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {capturedSummary.map((item, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center rounded-full bg-[#EBF3FA] border border-[#CFE0F0] px-2 py-0.5 text-[10px] font-semibold text-[#0B1F3A]"
                    >
                      ✓ {item.label}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                if (listening) {
                  stopHomeRecognition({ abort: false })
                  return
                }
                checkAndAdvance()
              }}
              disabled={!userIsOnShift || parsing}
              className="shrink-0 w-[64px] h-[64px] rounded-full bg-[#065F46] text-white font-bold text-sm shadow-sm hover:bg-[#047857] active:scale-95 transition focus-ring disabled:opacity-45"
            >
              {t('common.ok')}
            </button>
          </div>
        </main>
      )}

      {/* VIEW: SAVED VISITORS */}
      {view === 'saved' && (
        <main className="flex-1 min-h-0 flex flex-col gap-3 p-4 overflow-hidden bg-[#F3F7FB]">
          {tabsRow('saved')}

          <div className="shrink-0 flex gap-2">
            <input
              type="search"
              placeholder={t('gh.savedSearchPlaceholder')}
              value={savedSearch}
              onChange={(e) => setSavedSearch(e.target.value)}
              className="flex-1 min-w-0 min-h-10 rounded-xl border border-[#CFE0F0] bg-white px-3 py-2 text-xs font-medium text-[#0B1F3A] placeholder:text-[#475E7B]/55 focus:border-[#0C6BA3] focus:outline-none focus:ring-2 focus:ring-[#0C6BA3]/15"
            />
            {savedSearch && (
              <button
                type="button"
                onClick={() => setSavedSearch('')}
                className="shrink-0 rounded-xl border border-[#CFE0F0] bg-white px-3 py-2 text-xs font-semibold text-[#0B1F3A]"
              >
                {t('common.clear')}
              </button>
            )}
          </div>

          {savedError && (
            <p
              role="alert"
              className="shrink-0 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-medium text-[#991B1B]"
            >
              {trErr(savedError.raw, savedError.fallback)}
            </p>
          )}

          <div className="flex-1 min-h-0 overflow-y-auto app-scroll flex flex-col gap-2 pr-0.5">
            {savedLoading ? (
              <p className="text-xs font-medium text-[#475E7B] py-8 text-center">
                {t('gh.savedLoading')}
              </p>
            ) : savedVisitors.length === 0 ? (
              <p className="text-xs font-medium text-[#475E7B] py-8 text-center">
                {t('gh.savedEmpty')}
              </p>
            ) : (
              savedVisitors.map((visitor) => {
                const shield = getVisitorShieldVariant(visitor)
                return (
                  <button
                    key={visitor.id}
                    type="button"
                    onClick={() => navigate(`/guard/visitor/${visitor.id}`)}
                    className="w-full text-left rounded-2xl border border-[#CFE0F0] bg-white p-3 flex items-center gap-3 hover:bg-[#EBF3FA]/60 active:scale-[0.99] transition shadow-xs"
                  >
                    <VisitorPhoto
                      path={visitor.photoUrl}
                      alt={visitor.name}
                      className="w-11 h-11 rounded-xl object-cover border border-[#CFE0F0] bg-[#EBF3FA] shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-sm text-[#0B1F3A] truncate">
                          {visitor.name}
                        </span>
                        {shield && (
                          <GuardShieldIcon variant={shield} className="w-4 h-[18px] shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-[#475E7B] truncate">
                        {visitor.occupation || visitor.purpose || t('common.visitor')} ·{' '}
                        <span className="tabular-nums">{visitor.phone || t('gh.noPhone')}</span>
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        visitor.activeVisit
                          ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                          : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                      }`}
                    >
                      {visitor.activeVisit ? t('status.inside') : t('status.outside')}
                    </span>
                  </button>
                )
              })
            )}
          </div>

          <button
            type="button"
            onClick={handleSpeakSavedPhone}
            className={`shrink-0 min-h-11 w-full rounded-xl border py-2.5 px-4 text-sm font-semibold transition focus-ring ${
              savedListening
                ? 'bg-[#0C6BA3] border-[#0C6BA3] text-white'
                : 'bg-[#EBF3FA] border-[#CFE0F0] text-[#0B1F3A] hover:bg-[#DCEBFA]'
            }`}
          >
            {savedListening ? t('gh.listeningTapStop') : t('gh.speakPhone')}
          </button>
        </main>
      )}

      {/* VIEW: MATCHED SAVED VISITOR */}
      {view === 'match' && matchedVisitor && (
        <main className="flex-1 min-h-0 flex flex-col gap-4 p-4 overflow-hidden bg-[#F3F7FB]">
          <div className="flex-1 min-h-0 overflow-y-auto app-scroll flex flex-col items-center justify-center gap-3 text-center">
            <span className="rounded-full bg-[#DCEBFA] border border-[#CFE0F0] px-3 py-1 text-xs font-semibold text-[#0B1F3A]">
              {t('gh.matchedBadge')}
            </span>
            <VisitorPhoto
              path={matchedVisitor.photoUrl}
              alt={matchedVisitor.name}
              className="w-36 h-36 rounded-2xl object-cover border border-[#CFE0F0] bg-[#EBF3FA] shadow-xs"
            />
            <div className="flex items-center gap-1.5">
              <h2 className="text-lg font-bold text-[#0B1F3A]">{matchedVisitor.name}</h2>
              {getVisitorShieldVariant(matchedVisitor) && (
                <GuardShieldIcon
                  variant={getVisitorShieldVariant(matchedVisitor)}
                  className="w-5 h-6"
                />
              )}
            </div>
            <p className="text-xs font-medium text-[#475E7B]">
              {matchedVisitor.occupation || matchedVisitor.purpose || t('common.visitor')} ·{' '}
              <span className="tabular-nums font-semibold text-[#0B1F3A]">
                {matchedVisitor.phone}
              </span>
            </p>
            {matchedVisitor.verifiedHouses?.length > 0 && (
              <p className="text-xs font-semibold text-[#065F46]">
                {t('gh.previouslyApproved', {
                  flats: matchedVisitor.verifiedHouses.map((h) => `${h.block}-${h.flat}`).join(', '),
                })}
              </p>
            )}
          </div>

          <div className="shrink-0 flex gap-2.5">
            <button
              type="button"
              onClick={handleRejectMatchedVisitor}
              className="flex-1 min-h-11 rounded-xl border border-[#CFE0F0] bg-white text-[#0B1F3A] py-2.5 px-3 text-sm font-semibold hover:bg-[#EBF3FA]"
            >
              {t('gh.noNewVisitor')}
            </button>
            <button
              type="button"
              onClick={handleConfirmMatchedVisitor}
              className="flex-1 min-h-11 rounded-xl bg-[#0B1F3A] text-white py-2.5 px-3 text-sm font-semibold hover:bg-[#153055]"
            >
              {t('gh.yesSamePerson')}
            </button>
          </div>
        </main>
      )}

      {/* VIEW: LIVE CAMERA */}
      {view === 'camera' && (
        <GuardCameraStep
          previewUrl={photoPreviewUrl}
          hasExistingPhoto={Boolean(reusingMatchedPhoto || uploadedPhotoPath)}
          onCapture={handlePhotoCapture}
          onBack={() => setView('home')}
          onContinue={() => setView('profile')}
        />
      )}

      {/* VIEW: VISITOR DETAILS */}
      {view === 'profile' && (
        <GuardProfileStep
          name={name}
          phone={phone}
          occupation={occupation}
          visitType={visitType}
          houses={houses}
          photoPreviewUrl={photoPreviewUrl}
          uploadedPhotoPath={uploadedPhotoPath}
          speaking={speaking}
          formError={formError}
          onNameChange={(val) => {
            setName(val)
            setNameHi(null)
          }}
          onPhoneChange={setPhone}
          onOccupationSelect={(val) => {
            setOccupation(val === 'Other' ? '' : val)
            setOccupationHi(null)
          }}
          onOccupationChange={(val) => {
            setOccupation(val)
            setOccupationHi(null)
          }}
          onVisitTypeChange={setVisitType}
          onHouseChange={handleHouseChange}
          onAddHouse={() => setHouses((prev) => [...prev, { block: '', flat: '' }])}
          onRemoveHouse={(idx) => setHouses((prev) => prev.filter((_, i) => i !== idx))}
          onRetakePhoto={() => setView('camera')}
          onReadAloud={handleReadAloud}
          onClearAndReenter={() => {
            resetEntry()
            setView('home')
          }}
          onBack={() => setView('camera')}
          onSubmit={handleProceedToOtp}
        />
      )}

      {/* VIEW: OTP VERIFICATION */}
      {view === 'otp' && (
        <GuardOtpStep
          phone={sanitizePhoneDigits(phone)}
          visitorName={name.trim()}
          isGeneral={isGeneral}
          otpInput={otpInput}
          otpTranscript={otpTranscript}
          otpListening={otpListening}
          otpError={otpError}
          otpSentTo={otpSentTo}
          otpSending={otpSending}
          resendCooldown={otpResendCooldown}
          saving={saving}
          onOtpChange={setOtpInput}
          onSpeakOtp={handleStartOtpSpeech}
          onSendOtp={() => handleSendVisitorOtp()}
          onSubmit={handleVerifyOtpSubmit}
          onSendUnverified={() => persistVisit({ verifyOtp: false })}
          onBack={() => setView('profile')}
        />
      )}

      {/* VIEW: LIVE GATE VISITS */}
      {view === 'live' && (
        <GuardLiveVisitsStep
          visits={visits}
          loading={visitsLoading}
          error={visitsError ? trErr(visitsError.raw, visitsError.fallback) : null}
          notice={visitsNotice}
          userIsOnShift={userIsOnShift}
          actionVisitId={actionVisitId}
          residentsByVisit={residentsByVisit}
          onRefresh={() => loadVisits()}
          onMarkIn={handleMarkIn}
          onMarkOut={handleMarkOut}
          onLoadResidents={handleLoadVisitResidents}
          onNewVisitor={() => handleSelectNav('home')}
          onOpenVisit={(visit) =>
            navigate(`/guard/visitor/${visit.visitorId}`, { state: { from: 'live' } })
          }
        />
      )}
    </GuardShell>
  )
}
