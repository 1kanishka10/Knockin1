import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import LiveCamera from '../../components/LiveCamera.jsx'
import SignOutButton from '../../components/SignOutButton.jsx'
import { useAuth } from '../../context/authHelpers.js'
import {
  getMyGuardShifts,
  markVisitorOtpVerified,
  parseVoice,
  saveVisitor,
  uploadVisitorPhoto,
} from '../../services/index.js'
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

function buildReadbackMessage({ name, phone, occupation, destination }) {
  const spacedPhone = phone.replace(/\s+/g, '').split('').join(' ')
  return [
    'Please confirm these visitor details.',
    `Name: ${name}.`,
    `Phone: ${spacedPhone}.`,
    `Occupation: ${occupation}.`,
    `Destination: ${destination}.`,
    'Do you want to verify the phone number by OTP?',
  ].join(' ')
}

export default function GuardHome() {
  const { user, refreshUser } = useAuth()
  const [shifts, setShifts] = useState([])
  const [shiftsLoading, setShiftsLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [shiftsError, setShiftsError] = useState(null)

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
  const [savedDestination, setSavedDestination] = useState('')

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

  async function handleRefresh() {
    setRefreshing(true)
    setShiftsError(null)
    try {
      await refreshUser()
      await loadShifts()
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

  async function runParseTranscript(textToParse) {
    const clean = String(textToParse || '').trim()
    if (!clean) {
      setVoiceError('No speech was detected. Tap the mic and speak clearly, or enter details by hand.')
      return
    }

    setParsing(true)
    setVoiceError(null)
    setFormError(null)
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

  async function persistVisitor({ verifyOtp }) {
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

      if (verifyOtp) {
        const verified = await markVisitorOtpVerified({ visitorId: visitor.id })
        visitor = {
          ...visitor,
          otpVerified: verified.otpVerified,
          otpVerifiedAt: verified.otpVerifiedAt,
        }
        setSavedVisitor(visitor)
      }

      setSavedDestination(formatDestination(visitType, houses))
      setStep('saved')
    } catch (err) {
      const message = err?.message || 'Could not save visitor. Please try again.'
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
        `Incorrect OTP. Simulated OTP for testing is ${SIMULATED_OTP}. Try again or save as unverified.`,
      )
      return
    }
    persistVisitor({ verifyOtp: true })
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
    setSavedDestination('')
  }

  const destinationLabel = formatDestination(visitType, houses)

  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>guard/GuardHome</h1>

      {user?.isOnShift ? (
        <>
          <p>You are on shift.</p>
          {user?.societyName && <p>Society: {user.societyName}</p>}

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

                {listening && <p>Listening... Speak name, phone, occupation, and flat(s) or general.</p>}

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
                    <span>General (society / common area)</span>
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

              <p>Do you want to verify this phone number by OTP?</p>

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
                  Yes, verify OTP
                </button>
                <button
                  type="button"
                  onClick={() => persistVisitor({ verifyOtp: false })}
                  disabled={saving}
                >
                  {saving ? 'Saving...' : 'No, save as unverified'}
                </button>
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
                  {saving ? 'Verifying & saving...' : 'Verify OTP & save'}
                </button>
              </form>

              <button
                type="button"
                onClick={() => persistVisitor({ verifyOtp: false })}
                disabled={saving}
              >
                Save as unverified instead
              </button>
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

          {step === 'saved' && savedVisitor && (
            <section className="border p-2 flex flex-col gap-2">
              <h2>Visitor Saved</h2>
              {photoPreviewUrl && (
                <img src={photoPreviewUrl} alt="Saved visitor preview" className="w-40" />
              )}
              <p>
                <strong>Name:</strong> {savedVisitor.name}
              </p>
              <p>
                <strong>Phone:</strong> {savedVisitor.phone}
              </p>
              <p>
                <strong>Occupation:</strong> {savedVisitor.occupation || occupation.trim()}
              </p>
              <p>
                <strong>Destination:</strong> {savedDestination}
              </p>
              <p>
                <strong>OTP Verified:</strong> {savedVisitor.otpVerified ? 'Yes' : 'No (unverified)'}
              </p>
              <p>
                <strong>Photo Path:</strong> {savedVisitor.photoUrl}
              </p>
              <button type="button" onClick={handleResetEntry}>
                New visitor entry
              </button>
            </section>
          )}

          <nav className="flex flex-col gap-2">
            <Link to="/guard/visitor/vis_001">Visitor Profile</Link>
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
