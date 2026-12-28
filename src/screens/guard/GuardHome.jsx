import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import LiveCamera from '../../components/LiveCamera.jsx'
import SignOutButton from '../../components/SignOutButton.jsx'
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
import { getVisitorBadge, isReturnVisit } from '../../utils/visitorStatus.js'
import {
  extractDigitsFromSpeech,
  getSpeechErrorMessage,
  getSpeechRecognitionConstructor,
  speakText,
  stopSpeaking,
} from '../../utils/speech.js'

const SIMULATED_OTP = '123456'

function formatShiftTime(shift) {
  if (shift.shiftStartTime && shift.shiftEndTime) {
    return `${shift.shiftStartTime} - ${shift.shiftEndTime} IST (daily)`
  }
  if (shift.shiftStart && shift.shiftEnd) {
    return `${shift.shiftStart} to ${shift.shiftEnd}`
  }
  return 'Not set'
}

function formatDestination(visitType, houses) {
  if (visitType === 'general') {
    return 'General (society / common area)'
  }
  if (visitType === 'houses') {
    const valid = houses
      .map((h) => ({
        block: h.block.trim().toUpperCase(),
        flat: h.flat.trim(),
      }))
      .filter((h) => h.block && h.flat)
    if (valid.length > 0) {
      return valid.map((h) => `${h.block}-${h.flat}`).join(', ')
    }
  }
  return ''
}

function formatHouseStatusLabel(status) {
  switch (status) {
    case 'approved':
      return 'Accepted'
    case 'rejected':
      return 'Declined'
    case 'unexpected':
      return "ALERT: Wasn't expecting this"
    default:
      return 'Waiting'
  }
}

function getVisitDecisionSummary(visit) {
  if (visit.visitType === 'general') {
    return visit.visitorOtpVerified
      ? { canMarkIn: true, note: 'OTP verified — ready for entry.' }
      : { canMarkIn: false, note: 'OTP verification required before entry.' }
  }

  const houses = visit.houses || []
  const anyApproved = houses.some((h) => h.status === 'approved')
  const anyUnexpected = houses.some((h) => h.status === 'unexpected')
  const allRespondedNo =
    houses.length > 0 &&
    houses.every((h) => h.status === 'rejected' || h.status === 'unexpected')

  if (anyApproved) {
    const acceptedFlats = houses
      .filter((h) => h.status === 'approved')
      .map((h) => `${h.block}-${h.flat}`)
      .join(', ')
    return {
      canMarkIn: true,
      note: anyUnexpected
        ? `Accepted by ${acceptedFlats}. Note: another flat reported "Wasn't expecting this".`
        : `Accepted by ${acceptedFlats} — ready for entry.`,
    }
  }

  if (allRespondedNo) {
    return {
      canMarkIn: false,
      note: anyUnexpected
        ? 'No entry — flat(s) declined / reported "Wasn\'t expecting this".'
        : 'All flats declined — no entry allowed.',
    }
  }

  return {
    canMarkIn: false,
    note: anyUnexpected
      ? 'Waiting for remaining flat(s). Alert: a flat reported "Wasn\'t expecting this".'
      : 'Waiting for a resident to accept before marking IN.',
  }
}

function buildReadbackMessage({ name, phone, occupation, destination, isGeneral }) {
  const spacedPhone = phone.replace(/\s+/g, '').split('').join(' ')
  const otpPrompt = isGeneral
    ? 'This is a general visit. Phone verification by OTP is required.'
    : 'Do you want to verify the phone number by OTP?'
  return [
    'Please confirm these visitor details.',
    `Name: ${name}.`,
    `Phone: ${spacedPhone}.`,
    `Occupation: ${occupation}.`,
    `Destination: ${destination}.`,
    otpPrompt,
  ].join(' ')
}

function formatDateTime(value) {
  if (!value) return ''
  try {
    return new Date(value).toLocaleString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: 'short',
    })
  } catch {
    return value
  }
}

function WaitingVisitCallResidents({ visitId }) {
  const [residents, setResidents] = useState([])
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!visitId) return undefined
    let cancelled = false
    listVisitTargetResidents({ visitId })
      .then(({ residents: rows }) => {
        if (!cancelled) {
          setResidents(rows || [])
          setLoaded(true)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResidents([])
          setLoaded(true)
        }
      })
    return () => {
      cancelled = true
    }
  }, [visitId])

  if (!loaded || residents.length === 0) return null

  return (
    <div className="flex flex-col gap-1 border-t pt-1">
      <p className="text-xs font-medium">Call resident:</p>
      <ul className="flex flex-col gap-1">
        {residents.map((resident) => (
          <li key={`${resident.houseId}-${resident.userId}`} className="text-sm">
            {resident.phone ? (
              <a href={`tel:${resident.phone}`}>
                Call {resident.name} ({resident.block}-{resident.flat}: {resident.phone})
              </a>
            ) : (
              <span>
                {resident.name} ({resident.block}-{resident.flat}) — phone not available
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function GuardHome() {
  const navigate = useNavigate()
  const { user, refreshUser } = useAuth()
  const [shifts, setShifts] = useState([])
  const [shiftsLoading, setShiftsLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [shiftsError, setShiftsError] = useState(null)

  // Live visits list
  const [visits, setVisits] = useState([])
  const [visitsLoading, setVisitsLoading] = useState(false)
  const [visitsError, setVisitsError] = useState(null)
  const [visitsNotice, setVisitsNotice] = useState(null)
  const [actionVisitId, setActionVisitId] = useState(null)

  // Saved visitor profile search & voice match suggestions
  const [profileSearch, setProfileSearch] = useState('')
  const [profileSearchBusy, setProfileSearchBusy] = useState(false)
  const [profileSearchError, setProfileSearchError] = useState(null)
  const [profileMatches, setProfileMatches] = useState([])
  const [profileMatchContext, setProfileMatchContext] = useState(null) // 'search' | 'voice_multiple' | 'voice_new_details' | null

  // Entry workflow step: 'entry' | 'confirm' | 'otp' | 'saved'
  const [step, setStep] = useState('entry')

  // Voice capture & parsing
  const [language, setLanguage] = useState('hi-IN')
  const [listening, setListening] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [parsing, setParsing] = useState(false)
  const [voiceError, setVoiceError] = useState(null)

  // Editable visitor details (never pre-filled with invented values)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [occupation, setOccupation] = useState('')
  const [visitType, setVisitType] = useState('') // '' | 'houses' | 'general'
  const [houses, setHouses] = useState([{ block: '', flat: '' }])

  // Compulsory live photo
  const [photoBlob, setPhotoBlob] = useState(null)
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState(null)
  const [cameraResetKey, setCameraResetKey] = useState(0)

  // Confirm / OTP / Save state
  const [speaking, setSpeaking] = useState(false)
  const [otpInput, setOtpInput] = useState('')
  const [otpTranscript, setOtpTranscript] = useState('')
  const [otpListening, setOtpListening] = useState(false)
  const [otpError, setOtpError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState(null)

  // Saved references so retries after a partial error never duplicate uploads or rows
  const [uploadedPhotoPath, setUploadedPhotoPath] = useState(null)
  const [savedVisitor, setSavedVisitor] = useState(null)
  const [savedVisitId, setSavedVisitId] = useState(null)
  const [pushNotice, setPushNotice] = useState(null)

  const recognitionRef = useRef(null)
  const otpRecognitionRef = useRef(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort()
        } catch {
          // Ignore teardown errors.
        }
        recognitionRef.current = null
      }
      if (otpRecognitionRef.current) {
        try {
          otpRecognitionRef.current.abort()
        } catch {
          // Ignore teardown errors.
        }
        otpRecognitionRef.current = null
      }
      stopSpeaking()
    }
  }, [])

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
      setShifts(result.shifts)
    } catch (err) {
      setShiftsError(err?.message || 'Could not load your shifts.')
    } finally {
      setShiftsLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    getMyGuardShifts()
      .then((result) => {
        if (!cancelled) {
          setShifts(result.shifts)
          setShiftsError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setShiftsError(err?.message || 'Could not load your shifts.')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setShiftsLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [])

  const userIsOnShift = Boolean(user?.isOnShift)
  const userSocietyId = user?.societyId || null

  const loadVisits = useCallback(
    async ({ silent = false } = {}) => {
      if (!userIsOnShift || !userSocietyId) return
      if (!silent) setVisitsLoading(true)
      try {
        const { visits: rows } = await listVisits({ societyId: userSocietyId })
        if (mountedRef.current) {
          setVisits(rows)
          setVisitsError(null)
        }
      } catch (err) {
        if (mountedRef.current) {
          setVisitsError(err?.message || 'Could not load visits.')
        }
      } finally {
        if (mountedRef.current && !silent) {
          setVisitsLoading(false)
        }
      }
    },
    [userIsOnShift, userSocietyId],
  )

  useEffect(() => {
    if (!userIsOnShift || !userSocietyId) return undefined

    let cancelled = false
    listVisits({ societyId: userSocietyId })
      .then(({ visits: rows }) => {
        if (!cancelled) {
          setVisits(rows)
          setVisitsError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setVisitsError(err?.message || 'Could not load visits.')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setVisitsLoading(false)
        }
      })

    const subscription = subscribeToVisits({
      societyId: userSocietyId,
      onChange: () => {
        if (!cancelled) {
          loadVisits({ silent: true })
        }
      },
    })

    return () => {
      cancelled = true
      subscription.unsubscribe()
    }
  }, [userIsOnShift, userSocietyId, loadVisits])

  async function handleRefresh() {
    setRefreshing(true)
    setShiftsError(null)
    try {
      await refreshUser()
      await loadShifts()
      await loadVisits({ silent: true })
    } catch (err) {
      setShiftsError(err?.message || 'Could not refresh status.')
    } finally {
      setRefreshing(false)
    }
  }

  function stopVoiceListening() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {
        // Ignore stop errors.
      }
    }
    setListening(false)
  }

  function stopOtpListening() {
    if (otpRecognitionRef.current) {
      try {
        otpRecognitionRef.current.stop()
      } catch {
        // Ignore stop errors.
      }
    }
    setOtpListening(false)
  }

  async function handleProfileSearchSubmit(event) {
    event.preventDefault()
    const clean = profileSearch.trim()
    if (!clean) {
      navigate('/guard/visitor')
      return
    }
    if (!user?.societyId) return
    setProfileSearchBusy(true)
    setProfileSearchError(null)
    setProfileMatches([])
    setProfileMatchContext(null)
    try {
      const { visitors } = await findVisitor({ societyId: user.societyId, query: clean })
      if (!mountedRef.current) return
      if (visitors.length === 1) {
        navigate(`/guard/visitor/${visitors[0].id}`)
        return
      }
      if (visitors.length > 1) {
        setProfileMatches(visitors)
        setProfileMatchContext('search')
      } else {
        setProfileSearchError('No saved visitor profile matched.')
      }
    } catch (err) {
      if (!mountedRef.current) return
      setProfileSearchError(err?.message || 'Could not search saved visitor profiles.')
    } finally {
      if (mountedRef.current) setProfileSearchBusy(false)
    }
  }

  async function runParseTranscript(textToParse) {
    const clean = String(textToParse || '').trim()
    if (!clean) {
      setVoiceError('No speech was detected. Tap the mic and speak clearly, or enter details by hand.')
      return
    }

    setParsing(true)
    setVoiceError(null)
    setFormError(null)
    setProfileMatches([])
    setProfileMatchContext(null)
    setProfileSearchError(null)
    try {
      const result = await parseVoice({
        transcript: clean,
        language,
        societyId: user?.societyId || null,
      })
      if (!mountedRef.current) return

      setName(result.name || '')
      setPhone(result.phone || '')
      setOccupation(result.occupation || '')
      if (result.visitType === 'general') {
        setVisitType('general')
        setHouses([{ block: '', flat: '' }])
      } else if (result.visitType === 'houses' && result.houses.length > 0) {
        setVisitType('houses')
        setHouses(result.houses.map((h) => ({ block: h.block || '', flat: h.flat || '' })))
      } else {
        setVisitType('')
        setHouses([{ block: '', flat: '' }])
      }

      const hasDestinationDetails =
        Boolean(result.visitType) || (Array.isArray(result.houses) && result.houses.length > 0)
      const lookupQuery = (result.name || result.phone || clean).trim()
      if (user?.societyId && lookupQuery) {
        try {
          const { visitors: matches } = await findVisitor({
            societyId: user.societyId,
            query: lookupQuery,
          })
          if (!mountedRef.current) return
          if (matches.length === 1 && !hasDestinationDetails) {
            navigate(`/guard/visitor/${matches[0].id}`)
            return
          }
          if (matches.length > 0) {
            setProfileMatches(matches)
            setProfileMatchContext(hasDestinationDetails ? 'voice_new_details' : 'voice_multiple')
          }
        } catch {
          // Ignore lookup errors so manual/new visit entry still works.
        }
      }
    } catch (err) {
      if (!mountedRef.current) return
      setVoiceError(
        err?.message || 'Could not parse voice details. Please enter them by hand.',
      )
    } finally {
      if (mountedRef.current) {
        setParsing(false)
      }
    }
  }

  function handleStartVoice() {
    setVoiceError(null)
    setFormError(null)

    const SpeechRecognition = getSpeechRecognitionConstructor()
    if (!SpeechRecognition) {
      setVoiceError(
        'Voice recognition is not supported in this browser. Open GateVaani in Android Chrome, or enter the details by hand.',
      )
      return
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort()
      } catch {
        // Ignore abort errors.
      }
      recognitionRef.current = null
    }

    const recognition = new SpeechRecognition()
    recognition.lang = language
    recognition.continuous = false
    recognition.interimResults = true
    recognition.maxAlternatives = 1

    let finalText = ''
    let latestInterim = ''
    let hadError = false

    recognition.onstart = () => {
      if (mountedRef.current) setListening(true)
    }

    recognition.onresult = (event) => {
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const chunk = event.results[i][0]?.transcript || ''
        if (event.results[i].isFinal) {
          finalText += `${chunk} `
        } else {
          interim += chunk
        }
      }
      latestInterim = interim.trim()
      if (mountedRef.current) {
        setTranscript(`${finalText}${interim}`.trim())
      }
    }

    recognition.onerror = (event) => {
      hadError = true
      if (!mountedRef.current) return
      setListening(false)
      setVoiceError(getSpeechErrorMessage(event.error))
    }

    recognition.onend = () => {
      recognitionRef.current = null
      if (!mountedRef.current) return
      setListening(false)

      const captured = `${finalText} ${latestInterim}`.trim()
      if (captured) {
        setTranscript(captured)
        runParseTranscript(captured)
      } else if (!hadError) {
        setVoiceError(
          'No speech was detected. Please tap the mic and speak clearly, or enter the details by hand.',
        )
      }
    }

    recognitionRef.current = recognition
    try {
      recognition.start()
    } catch (err) {
      recognitionRef.current = null
      setListening(false)
      setVoiceError(err?.message || 'Could not start the microphone. Please try again.')
    }
  }

  function handlePhotoCapture(blob) {
    setPhotoBlob(blob)
    setUploadedPhotoPath(null)
    setPhotoPreviewUrl(URL.createObjectURL(blob))
    setFormError(null)
  }

  function handleHouseChange(index, field, value) {
    setHouses((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item)),
    )
  }

  function handleAddHouse() {
    setHouses((prev) => [...prev, { block: '', flat: '' }])
  }

  function handleRemoveHouse(index) {
    setHouses((prev) => {
      const next = prev.filter((_, idx) => idx !== index)
      return next.length > 0 ? next : [{ block: '', flat: '' }]
    })
  }

  async function speakConfirmation() {
    const destinationLabel = formatDestination(visitType, houses)
    const message = buildReadbackMessage({
      name: name.trim(),
      phone: phone.trim(),
      occupation: occupation.trim(),
      destination: destinationLabel,
      isGeneral: visitType === 'general',
    })
    setSpeaking(true)
    await speakText(message, 'en-IN')
    if (mountedRef.current) setSpeaking(false)
  }

  function handleProceedToConfirm(event) {
    event.preventDefault()
    setFormError(null)
    setOtpError(null)

    if (!name.trim()) {
      setFormError('Enter the visitor name before continuing.')
      return
    }
    if (!phone.trim()) {
      setFormError('Enter the visitor phone number before continuing.')
      return
    }
    if (!occupation.trim()) {
      setFormError('Enter the visitor occupation before continuing.')
      return
    }
    const destinationLabel = formatDestination(visitType, houses)
    if (!destinationLabel) {
      setFormError('Select a destination (at least one block and flat, or General).')
      return
    }
    if (!photoBlob) {
      setFormError('Capture a live photo of the visitor before continuing.')
      return
    }

    stopVoiceListening()
    setStep('confirm')
    speakConfirmation()
  }

  function handleStartOtpSpeech() {
    setOtpError(null)
    const SpeechRecognition = getSpeechRecognitionConstructor()
    if (!SpeechRecognition) {
      setOtpError(
        'Voice recognition is not supported in this browser. Type the 6-digit OTP instead.',
      )
      return
    }

    if (otpRecognitionRef.current) {
      try {
        otpRecognitionRef.current.abort()
      } catch {
        // Ignore abort errors.
      }
      otpRecognitionRef.current = null
    }

    const recognition = new SpeechRecognition()
    recognition.lang = language
    recognition.continuous = false
    recognition.interimResults = false
    recognition.maxAlternatives = 1

    let gotResult = false
    let hadError = false

    recognition.onstart = () => {
      if (mountedRef.current) setOtpListening(true)
    }

    recognition.onresult = (event) => {
      gotResult = true
      const raw = event.results?.[0]?.[0]?.transcript || ''
      const digits = extractDigitsFromSpeech(raw)
      if (!mountedRef.current) return
      setOtpTranscript(raw)
      if (digits) {
        setOtpInput(digits.slice(0, 6))
      } else {
        setOtpError('Could not hear digits clearly. Speak the 6 digits or type them.')
      }
    }

    recognition.onerror = (event) => {
      hadError = true
      if (!mountedRef.current) return
      setOtpListening(false)
      setOtpError(getSpeechErrorMessage(event.error))
    }

    recognition.onend = () => {
      otpRecognitionRef.current = null
      if (!mountedRef.current) return
      setOtpListening(false)
      if (!gotResult && !hadError) {
        setOtpError('No speech was detected. Speak the 6-digit OTP or type it.')
      }
    }

    otpRecognitionRef.current = recognition
    try {
      recognition.start()
    } catch (err) {
      otpRecognitionRef.current = null
      setOtpListening(false)
      setOtpError(err?.message || 'Could not start the microphone. Please type the OTP.')
    }
  }

  async function persistVisitorAndVisit({ verifyOtp }) {
    const isGeneral = visitType === 'general'
    if (isGeneral && !verifyOtp) {
      setOtpError('OTP verification is compulsory for general visits.')
      return
    }

    setSaving(true)
    setFormError(null)
    setOtpError(null)
    stopSpeaking()
    stopOtpListening()

    try {
      const societyId = user?.societyId
      if (!societyId) {
        throw new Error('Could not find your active society. Refresh shift status and try again.')
      }

      let photoPath = uploadedPhotoPath
      if (!photoPath) {
        const uploaded = await uploadVisitorPhoto({ societyId, file: photoBlob })
        photoPath = uploaded.path
        setUploadedPhotoPath(photoPath)
      }

      let visitor = savedVisitor
      if (!visitor) {
        const saved = await saveVisitor({
          societyId,
          name: name.trim(),
          phone: phone.trim(),
          occupation: occupation.trim(),
          purpose: occupation.trim(),
          photoUrl: photoPath,
        })
        visitor = saved.visitor
        setSavedVisitor(visitor)
      }

      if (verifyOtp && !visitor.otpVerified) {
        const verified = await markVisitorOtpVerified({ visitorId: visitor.id })
        visitor = {
          ...visitor,
          otpVerified: verified.otpVerified,
          otpVerifiedAt: verified.otpVerifiedAt,
        }
        setSavedVisitor(visitor)
      }

      const { visit } = await createVisit({
        societyId,
        visitorId: visitor.id,
        visitorName: visitor.name,
        visitorPhone: visitor.phone,
        purpose: occupation.trim(),
        visitType: isGeneral ? 'general' : 'houses',
        houses: isGeneral ? [] : houses,
        rawTranscript: transcript.trim() || null,
        visitorPhotoPath: photoPath,
      })

      setSavedVisitId(visit.id)
      setVisits((prev) => [visit, ...prev.filter((item) => item.id !== visit.id)])
      setPushNotice(null)
      setStep('saved')

      if (!isGeneral) {
        sendVisitPush({ visitId: visit.id })
          .then((pushRes) => {
            if (!mountedRef.current) return
            if (pushRes?.sent > 0) {
              setPushNotice(
                pushRes.failed > 0
                  ? `Push alert sent to ${pushRes.sent} device(s), failed on ${pushRes.failed}.`
                  : `Push alert sent to ${pushRes.sent} device(s).`,
              )
            } else if (pushRes?.failed > 0) {
              setPushNotice(`Push alert failed for ${pushRes.failed} device(s). Check server logs.`)
            } else if (pushRes?.skipped === 'no_subscriptions') {
              setPushNotice('No resident devices have notifications enabled yet.')
            } else if (pushRes?.skipped === 'no_residents') {
              setPushNotice('No approved residents are linked to the selected flat(s).')
            } else if (pushRes?.skipped === 'no_pending_houses') {
              setPushNotice('No pending flat requests needed a push alert.')
            } else if (pushRes?.removed > 0) {
              setPushNotice(
                'Saved resident device subscriptions expired and were removed. Ask the resident to re-enable notifications.',
              )
            }
          })
          .catch((pushErr) => {
            if (!mountedRef.current) return
            setPushNotice(
              `Visit saved, but push alert could not be sent: ${pushErr?.message || 'Unknown error.'}`,
            )
          })
      }
    } catch (err) {
      const message = err?.message || 'Could not save visitor or create visit. Please try again.'
      if (verifyOtp) {
        setOtpError(message)
      } else {
        setFormError(message)
      }
    } finally {
      if (mountedRef.current) {
        setSaving(false)
      }
    }
  }

  function handleVerifyOtpSubmit(event) {
    event.preventDefault()
    const cleanOtp = otpInput.replace(/\D/g, '')
    if (cleanOtp !== SIMULATED_OTP) {
      setOtpError(
        `Incorrect OTP. Simulated OTP for testing is ${SIMULATED_OTP}. Try again${
          visitType === 'general' ? '.' : ' or save as unverified.'
        }`,
      )
      return
    }
    persistVisitorAndVisit({ verifyOtp: true })
  }

  async function handleMarkIn(visit) {
    const visitId = visit?.id
    if (!visitId) return
    setActionVisitId(visitId)
    setVisitsError(null)
    setVisitsNotice(null)
    try {
      await markIn({ visitId })
      await loadVisits({ silent: true })
      if (isReturnVisit(visit)) {
        try {
          const pushRes = await sendVisitPush({ visitId, event: 'return_in' })
          if (!mountedRef.current) return
          if (pushRes?.sent > 0) {
            setVisitsNotice(
              pushRes.failed > 0
                ? `Marked IN. Push alert sent to ${pushRes.sent} device(s), failed on ${pushRes.failed}.`
                : `Marked IN. Push alert sent to ${pushRes.sent} device(s).`,
            )
          } else if (pushRes?.failed > 0) {
            setVisitsNotice(`Marked IN, but push alert failed on ${pushRes.failed} device(s).`)
          } else if (pushRes?.skipped === 'no_subscriptions') {
            setVisitsNotice('Marked IN. No resident devices have notifications enabled yet.')
          }
        } catch (pushErr) {
          if (mountedRef.current) {
            setVisitsNotice(
              `Marked IN, but push alert could not be sent: ${pushErr?.message || 'Unknown error.'}`,
            )
          }
        }
      }
    } catch (err) {
      setVisitsError(err?.message || 'Could not mark visitor IN.')
    } finally {
      if (mountedRef.current) setActionVisitId(null)
    }
  }

  async function handleMarkOut(visit) {
    const visitId = visit?.id
    if (!visitId) return
    setActionVisitId(visitId)
    setVisitsError(null)
    setVisitsNotice(null)
    try {
      await markOut({ visitId })
      await loadVisits({ silent: true })
      if (isReturnVisit(visit)) {
        try {
          const pushRes = await sendVisitPush({ visitId, event: 'return_out' })
          if (!mountedRef.current) return
          if (pushRes?.sent > 0) {
            setVisitsNotice(
              pushRes.failed > 0
                ? `Marked OUT. Push alert sent to ${pushRes.sent} device(s), failed on ${pushRes.failed}.`
                : `Marked OUT. Push alert sent to ${pushRes.sent} device(s).`,
            )
          } else if (pushRes?.failed > 0) {
            setVisitsNotice(`Marked OUT, but push alert failed on ${pushRes.failed} device(s).`)
          } else if (pushRes?.skipped === 'no_subscriptions') {
            setVisitsNotice('Marked OUT. No resident devices have notifications enabled yet.')
          }
        } catch (pushErr) {
          if (mountedRef.current) {
            setVisitsNotice(
              `Marked OUT, but push alert could not be sent: ${pushErr?.message || 'Unknown error.'}`,
            )
          }
        }
      }
    } catch (err) {
      setVisitsError(err?.message || 'Could not mark visitor OUT.')
    } finally {
      if (mountedRef.current) setActionVisitId(null)
    }
  }

  function handleResetEntry() {
    stopSpeaking()
    stopVoiceListening()
    stopOtpListening()
    setStep('entry')
    setTranscript('')
    setVoiceError(null)
    setName('')
    setPhone('')
    setOccupation('')
    setVisitType('')
    setHouses([{ block: '', flat: '' }])
    setPhotoBlob(null)
    setPhotoPreviewUrl(null)
    setCameraResetKey((k) => k + 1)
    setOtpInput('')
    setOtpTranscript('')
    setOtpError(null)
    setFormError(null)
    setUploadedPhotoPath(null)
    setSavedVisitor(null)
    setSavedVisitId(null)
    setPushNotice(null)
    setProfileMatches([])
    setProfileMatchContext(null)
  }

  const isGeneralVisit = visitType === 'general'
  const destinationLabel = formatDestination(visitType, houses)
  const latestCreatedVisit = savedVisitId
    ? visits.find((v) => v.id === savedVisitId) || null
    : null

  function renderVisitControls(visit) {
    const decision = getVisitDecisionSummary(visit)
    const busy = actionVisitId === visit.id

    return (
      <div className="flex flex-col gap-1">
        <p>
          <strong>Gate status:</strong> {visit.gateStatus}
          {visit.inAt ? ` (IN: ${formatDateTime(visit.inAt)})` : ''}
          {visit.outAt ? ` (OUT: ${formatDateTime(visit.outAt)})` : ''}
        </p>

        {visit.visitType === 'houses' ? (
          <ul className="flex flex-col gap-1">
            {(visit.houses || []).map((house) => (
              <li key={house.houseId}>
                {house.block}-{house.flat}:{' '}
                <strong>{formatHouseStatusLabel(house.status)}</strong>
                {house.note ? ` — ${house.note}` : ''}
              </li>
            ))}
          </ul>
        ) : (
          <p>
            <strong>Type:</strong> General visit (OTP:{' '}
            {visit.visitorOtpVerified ? 'Verified' : 'Not verified'})
          </p>
        )}

        {visit.gateStatus === 'waiting' && (
          <>
            <p>{decision.note}</p>
            <button
              type="button"
              onClick={() => handleMarkIn(visit)}
              disabled={busy || !decision.canMarkIn}
            >
              {busy ? 'Updating...' : 'Mark IN'}
            </button>
            {visit.visitType === 'houses' && <WaitingVisitCallResidents visitId={visit.id} />}
          </>
        )}

        {visit.gateStatus === 'in' && (
          <button type="button" onClick={() => handleMarkOut(visit)} disabled={busy}>
            {busy ? 'Updating...' : 'Mark OUT'}
          </button>
        )}
      </div>
    )
  }

  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>guard/GuardHome</h1>

      {user?.isOnShift ? (
        <>
          <p>You are on shift.</p>
          {user?.societyName && <p>Society: {user.societyName}</p>}

          <section className="border p-2 flex flex-col gap-2">
            <h2>Saved Visitors</h2>
            <form onSubmit={handleProfileSearchSubmit} className="flex gap-2">
              <input
                type="search"
                placeholder="Search name or phone (e.g. Maid Sunita)"
                value={profileSearch}
                onChange={(e) => setProfileSearch(e.target.value)}
                disabled={profileSearchBusy}
                className="flex-1 border p-1"
              />
              <button type="submit" disabled={profileSearchBusy}>
                {profileSearchBusy ? 'Searching...' : 'Search'}
              </button>
            </form>
            <Link to="/guard/visitor">Browse all saved profiles</Link>
            {profileSearchError && <p role="alert">{profileSearchError}</p>}
          </section>

          {profileMatches.length > 0 && (
            <section className="border p-2 flex flex-col gap-2">
              <h3>
                {profileMatchContext === 'voice_new_details'
                  ? 'Saved profile found'
                  : 'Matching saved profiles — pick one'}
              </h3>
              {profileMatchContext === 'voice_new_details' && (
                <p>Open a saved profile below, or continue with the new visit form.</p>
              )}
              <ul className="flex flex-col gap-2">
                {profileMatches.map((match) => {
                  const badge = getVisitorBadge(match)
                  return (
                    <li key={match.id} className="border p-2 flex gap-3 items-center">
                      <VisitorPhoto
                        path={match.photoUrl}
                        alt={match.name}
                        className="w-16 h-16 object-cover border shrink-0"
                      />
                      <div className="flex-1 flex flex-col gap-1">
                        <p>
                          <strong>{match.name}</strong>
                          {match.occupation ? ` — ${match.occupation}` : ''}
                        </p>
                        <p>Phone: {match.phone || 'Not provided'}</p>
                        <div className="flex gap-2 items-center flex-wrap">
                          {badge && <span className={badge.className}>{badge.label}</span>}
                          <span>{match.activeVisit ? 'Inside' : 'Outside'}</span>
                        </div>
                        <Link to={`/guard/visitor/${match.id}`}>Open profile</Link>
                      </div>
                    </li>
                  )
                })}
              </ul>
              <button
                type="button"
                onClick={() => {
                  setProfileMatches([])
                  setProfileMatchContext(null)
                }}
              >
                Dismiss matches
              </button>
            </section>
          )}

          {step === 'entry' && (
            <section className="flex flex-col gap-3">
              <h2>New Visitor Entry</h2>

              <div className="border p-2 flex flex-col gap-2">
                <label className="flex flex-col gap-1">
                  <span>Speech language</span>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    disabled={listening || parsing}
                  >
                    <option value="hi-IN">Hindi / Hinglish (hi-IN)</option>
                    <option value="en-IN">English (en-IN)</option>
                  </select>
                </label>

                <div className="flex gap-2">
                  {listening ? (
                    <button type="button" onClick={stopVoiceListening}>
                      Stop listening
                    </button>
                  ) : (
                    <button type="button" onClick={handleStartVoice} disabled={parsing}>
                      {parsing ? 'Parsing...' : 'Tap mic & speak'}
                    </button>
                  )}
                  {transcript && !listening && (
                    <button
                      type="button"
                      onClick={() => runParseTranscript(transcript)}
                      disabled={parsing}
                    >
                      Parse transcript
                    </button>
                  )}
                </div>

                {listening && (
                  <p>Listening... Speak name, phone, occupation, and flat(s) or general.</p>
                )}

                <label className="flex flex-col gap-1">
                  <span>Transcript</span>
                  <textarea
                    rows={2}
                    value={transcript}
                    onChange={(e) => setTranscript(e.target.value)}
                    disabled={listening || parsing}
                  />
                </label>

                {voiceError && <p role="alert">{voiceError}</p>}
              </div>

              <form onSubmit={handleProceedToConfirm} className="flex flex-col gap-3">
                <label className="flex flex-col gap-1">
                  <span>Visitor name (Roman script)</span>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={parsing || saving}
                    required
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span>Phone number</span>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    disabled={parsing || saving}
                    required
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span>Occupation / purpose (Roman script)</span>
                  <input
                    type="text"
                    value={occupation}
                    onChange={(e) => setOccupation(e.target.value)}
                    disabled={parsing || saving}
                    required
                  />
                </label>

                <fieldset className="border p-2 flex flex-col gap-2">
                  <legend>Destination</legend>
                  <label className="flex gap-2">
                    <input
                      type="radio"
                      name="visitType"
                      value="houses"
                      checked={visitType === 'houses'}
                      onChange={() => setVisitType('houses')}
                    />
                    <span>Specific flat(s)</span>
                  </label>
                  <label className="flex gap-2">
                    <input
                      type="radio"
                      name="visitType"
                      value="general"
                      checked={visitType === 'general'}
                      onChange={() => setVisitType('general')}
                    />
                    <span>General (society / common area — OTP compulsory)</span>
                  </label>

                  {visitType === 'houses' && (
                    <div className="flex flex-col gap-2">
                      {houses.map((house, idx) => (
                        <div key={idx} className="flex gap-2">
                          <input
                            type="text"
                            aria-label={`Block ${idx + 1}`}
                            placeholder="Block (e.g. A)"
                            value={house.block}
                            onChange={(e) => handleHouseChange(idx, 'block', e.target.value)}
                          />
                          <input
                            type="text"
                            aria-label={`Flat ${idx + 1}`}
                            placeholder="Flat (e.g. 302)"
                            value={house.flat}
                            onChange={(e) => handleHouseChange(idx, 'flat', e.target.value)}
                          />
                          {houses.length > 1 && (
                            <button type="button" onClick={() => handleRemoveHouse(idx)}>
                              Remove
                            </button>
                          )}
                        </div>
                      ))}
                      <button type="button" onClick={handleAddHouse}>
                        Add another flat
                      </button>
                    </div>
                  )}
                </fieldset>

                <LiveCamera
                  key={cameraResetKey}
                  label="Visitor live photo (required)"
                  facingMode="environment"
                  alt="Captured visitor preview"
                  disabled={saving}
                  onCapture={handlePhotoCapture}
                  previewUrl={photoPreviewUrl}
                />

                {formError && <p role="alert">{formError}</p>}

                <button type="submit" disabled={parsing || saving}>
                  Review &amp; read aloud
                </button>
              </form>
            </section>
          )}

          {step === 'confirm' && (
            <section className="border p-2 flex flex-col gap-2">
              <h2>Confirm Visitor Details</h2>
              {photoPreviewUrl && (
                <img src={photoPreviewUrl} alt="Captured visitor preview" className="w-40" />
              )}
              <p>
                <strong>Name:</strong> {name.trim()}
              </p>
              <p>
                <strong>Phone:</strong> {phone.trim()}
              </p>
              <p>
                <strong>Occupation:</strong> {occupation.trim()}
              </p>
              <p>
                <strong>Destination:</strong> {destinationLabel}
              </p>

              {isGeneralVisit ? (
                <p>General visit: no resident request is sent. OTP verification is compulsory.</p>
              ) : (
                <p>Do you want to verify this phone number by OTP?</p>
              )}

              <div className="flex gap-2">
                <button type="button" onClick={speakConfirmation} disabled={saving}>
                  {speaking ? 'Speaking...' : 'Read aloud again'}
                </button>
                {speaking && (
                  <button
                    type="button"
                    onClick={() => {
                      stopSpeaking()
                      setSpeaking(false)
                    }}
                  >
                    Stop speaking
                  </button>
                )}
              </div>

              {formError && <p role="alert">{formError}</p>}

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    stopSpeaking()
                    setSpeaking(false)
                    setOtpError(null)
                    setStep('otp')
                  }}
                  disabled={saving}
                >
                  {isGeneralVisit ? 'Verify OTP (required)' : 'Yes, verify OTP'}
                </button>
                {!isGeneralVisit && (
                  <button
                    type="button"
                    onClick={() => persistVisitorAndVisit({ verifyOtp: false })}
                    disabled={saving}
                  >
                    {saving ? 'Saving & sending request...' : 'No, send request as unverified'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    stopSpeaking()
                    setSpeaking(false)
                    setSavedVisitor(null)
                    setStep('entry')
                  }}
                  disabled={saving}
                >
                  Back to edit
                </button>
              </div>
            </section>
          )}

          {step === 'otp' && (
            <section className="border p-2 flex flex-col gap-2">
              <h2>Verify Phone OTP</h2>
              <p>
                Phone: <strong>{phone.trim()}</strong>
              </p>
              <p>Simulated OTP: {SIMULATED_OTP}</p>
              {isGeneralVisit && <p>OTP is compulsory for general visits.</p>}

              <div className="flex gap-2">
                {otpListening ? (
                  <button type="button" onClick={stopOtpListening}>
                    Stop listening
                  </button>
                ) : (
                  <button type="button" onClick={handleStartOtpSpeech} disabled={saving}>
                    Speak OTP
                  </button>
                )}
              </div>

              {otpTranscript && <p>Heard: {otpTranscript}</p>}

              <form onSubmit={handleVerifyOtpSubmit} className="flex flex-col gap-2">
                <label className="flex flex-col gap-1">
                  <span>Enter 6-digit OTP</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value)}
                    disabled={saving}
                    required
                  />
                </label>

                {otpError && <p role="alert">{otpError}</p>}

                <button type="submit" disabled={saving}>
                  {saving ? 'Verifying & saving...' : 'Verify OTP & create visit'}
                </button>
              </form>

              {!isGeneralVisit && (
                <button
                  type="button"
                  onClick={() => persistVisitorAndVisit({ verifyOtp: false })}
                  disabled={saving}
                >
                  Save as unverified instead
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  stopOtpListening()
                  setStep('confirm')
                }}
                disabled={saving}
              >
                Back
              </button>
            </section>
          )}

          {step === 'saved' && latestCreatedVisit && (
            <section className="border p-2 flex flex-col gap-2">
              <h2>{latestCreatedVisit.visitType === 'general' ? 'General Visit Ready' : 'Visit Request Sent'}</h2>
              {photoPreviewUrl && (
                <img src={photoPreviewUrl} alt="Saved visitor preview" className="w-40" />
              )}
              <p>
                <strong>Name:</strong> {latestCreatedVisit.visitorName}
              </p>
              <p>
                <strong>Phone:</strong> {latestCreatedVisit.visitorPhone}
              </p>
              <p>
                <strong>Occupation:</strong> {latestCreatedVisit.purpose}
              </p>
              {renderVisitControls(latestCreatedVisit)}
              {pushNotice && <p>{pushNotice}</p>}
              <button type="button" onClick={handleResetEntry}>
                New visitor entry
              </button>
            </section>
          )}

          <section className="flex flex-col gap-2">
            <h2>Live Gate Visits</h2>
            {visitsNotice && <p>{visitsNotice}</p>}
            {visitsError && <p role="alert">{visitsError}</p>}
            {visitsLoading ? (
              <p>Loading visits...</p>
            ) : visits.length === 0 ? (
              <p>No visits recorded yet.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {visits.map((visit) => (
                  <li key={visit.id} className="border p-2 flex flex-col gap-1">
                    <p>
                      <strong>{visit.visitorName}</strong> — {visit.purpose}
                    </p>
                    <p>
                      Phone: {visit.visitorPhone} | {formatDateTime(visit.createdAt)}
                    </p>
                    {renderVisitControls(visit)}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <nav className="flex flex-col gap-2">
            <Link to="/guard/visitor">Saved Visitor Profiles</Link>
          </nav>
        </>
      ) : (
        <p>You are off shift</p>
      )}

      <section className="flex flex-col gap-2">
        <h2>Your shifts</h2>
        {shiftsLoading ? (
          <p>Loading your shifts...</p>
        ) : shifts.length === 0 ? (
          <p>No shifts assigned yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {shifts.map((shift) => (
              <li key={shift.id} className="border p-2">
                <p>
                  <strong>{shift.gateName}</strong>
                </p>
                <p>{formatShiftTime(shift)}</p>
                <p>Active: {shift.isActive ? 'Yes' : 'No'}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {shiftsError && <p role="alert">{shiftsError}</p>}

      <button type="button" onClick={handleRefresh} disabled={refreshing}>
        {refreshing ? 'Refreshing...' : 'Refresh shift status'}
      </button>
      <SignOutButton />
    </main>
  )
}
