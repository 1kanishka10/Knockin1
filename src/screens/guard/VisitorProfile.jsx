import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import SignOutButton from '../../components/SignOutButton.jsx'
import VisitorPhoto from '../../components/VisitorPhoto.jsx'
import { useAuth } from '../../context/authHelpers.js'
import {
  createVisit,
  findVisitor,
  getVisitorProfile,
  listVerifiedResidents,
  markIn,
  markOut,
  markVisitorOtpVerified,
  removeVisitor,
  sendVisitPush,
} from '../../services/index.js'
import { getVisitorBadge } from '../../utils/visitorStatus.js'

const SIMULATED_OTP = '123456'

function formatPushNotice(pushRes, directionLabel) {
  if (pushRes?.sent > 0) {
    return pushRes.failed > 0
      ? `Marked ${directionLabel}. Push alert sent to ${pushRes.sent} device(s), failed on ${pushRes.failed}.`
      : `Marked ${directionLabel}. Push alert sent to ${pushRes.sent} device(s).`
  }
  if (pushRes?.failed > 0) {
    return `Marked ${directionLabel}, but push alert failed on ${pushRes.failed} device(s).`
  }
  if (pushRes?.skipped === 'no_subscriptions') {
    return `Marked ${directionLabel}. No resident devices have notifications enabled yet.`
  }
  if (pushRes?.skipped === 'no_verified_houses' || pushRes?.skipped === 'general_visit') {
    return `Marked ${directionLabel}.`
  }
  return `Marked ${directionLabel}.`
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

export default function VisitorProfile() {
  const { visitorId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()

  const isOnShift = Boolean(user?.isOnShift)
  const societyId = user?.societyId || null

  // Search/browse state (/guard/visitor)
  const [searchQuery, setSearchQuery] = useState('')
  const [results, setResults] = useState([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchError, setSearchError] = useState(null)

  // Single profile state (/guard/visitor/:visitorId)
  const [visitor, setVisitor] = useState(null)
  const [residents, setResidents] = useState([])
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileError, setProfileError] = useState(null)
  const [actionBusy, setActionBusy] = useState(false)
  const [notice, setNotice] = useState(null)

  // Inline OTP verification state
  const [showOtpForm, setShowOtpForm] = useState(false)
  const [otpInput, setOtpInput] = useState('')
  const [otpError, setOtpError] = useState(null)

  // Inline remove confirmation state
  const [confirmRemove, setConfirmRemove] = useState(false)

  const loadSearch = useCallback(
    async (queryText) => {
      if (!isOnShift || !societyId) return
      setSearchLoading(true)
      setSearchError(null)
      try {
        const { visitors } = await findVisitor({ societyId, query: queryText })
        setResults(visitors)
      } catch (err) {
        setSearchError(err?.message || 'Could not search visitor profiles.')
      } finally {
        setSearchLoading(false)
      }
    },
    [isOnShift, societyId],
  )

  const loadProfile = useCallback(async () => {
    if (!isOnShift || !visitorId) return
    setProfileLoading(true)
    setProfileError(null)
    try {
      const { visitor: loaded } = await getVisitorProfile({ visitorId })
      setVisitor(loaded)
      if (!loaded) {
        setResidents([])
        setProfileError('Saved visitor profile not found.')
        return
      }
      if (loaded.verifiedHouses.length > 0) {
        const { residents: rows } = await listVerifiedResidents({ visitorId: loaded.id })
        setResidents(rows)
      } else {
        setResidents([])
      }
    } catch (err) {
      setProfileError(err?.message || 'Could not load visitor profile.')
    } finally {
      setProfileLoading(false)
    }
  }, [isOnShift, visitorId])

  useEffect(() => {
    if (!isOnShift || visitorId || !societyId) return undefined
    let cancelled = false

    const timer = setTimeout(() => {
      if (cancelled) return
      setSearchLoading(true)
      setSearchError(null)
      findVisitor({ societyId, query: searchQuery })
        .then(({ visitors }) => {
          if (!cancelled) setResults(visitors)
        })
        .catch((err) => {
          if (!cancelled) setSearchError(err?.message || 'Could not search visitor profiles.')
        })
        .finally(() => {
          if (!cancelled) setSearchLoading(false)
        })
    }, 150)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [isOnShift, visitorId, societyId, searchQuery])

  useEffect(() => {
    if (!isOnShift || !visitorId) return undefined
    let cancelled = false

    getVisitorProfile({ visitorId })
      .then(async ({ visitor: loaded }) => {
        if (cancelled) return
        setShowOtpForm(false)
        setOtpInput('')
        setOtpError(null)
        setConfirmRemove(false)
        setNotice(null)
        setVisitor(loaded)
        if (!loaded) {
          setResidents([])
          setProfileError('Saved visitor profile not found.')
          return
        }
        setProfileError(null)
        if (loaded.verifiedHouses.length > 0) {
          const { residents: rows } = await listVerifiedResidents({ visitorId: loaded.id })
          if (!cancelled) setResidents(rows)
        } else {
          setResidents([])
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setProfileError(err?.message || 'Could not load visitor profile.')
        }
      })
      .finally(() => {
        if (!cancelled) setProfileLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [isOnShift, visitorId])

  async function handleReturnIn() {
    if (!visitor || !societyId) return
    setActionBusy(true)
    setProfileError(null)
    setNotice(null)
    try {
      const hasVerifiedHouses = visitor.verifiedHouses.length > 0
      const canGeneralReturn = !hasVerifiedHouses && visitor.isGeneralVisitor && visitor.otpVerified

      if (!hasVerifiedHouses && !canGeneralReturn) {
        setProfileError(
          'No flat has accepted this visitor yet. Start a new visit request from Guard Home.',
        )
        return
      }

      const { visit } = await createVisit({
        societyId,
        visitorId: visitor.id,
        visitorName: visitor.name,
        visitorPhone: visitor.phone,
        purpose: visitor.occupation || visitor.purpose || 'Visitor',
        visitType: hasVerifiedHouses ? 'houses' : 'general',
        houses: hasVerifiedHouses
          ? visitor.verifiedHouses.map((h) => ({ block: h.block, flat: h.flat }))
          : [],
        visitorPhotoPath: visitor.photoUrl,
      })

      await markIn({ visitId: visit.id })
      await loadProfile()

      if (hasVerifiedHouses) {
        try {
          const pushRes = await sendVisitPush({ visitId: visit.id, event: 'return_in' })
          setNotice(formatPushNotice(pushRes, 'IN'))
        } catch (pushErr) {
          setNotice(
            `Marked IN, but push alert could not be sent: ${pushErr?.message || 'Unknown error.'}`,
          )
        }
      } else {
        setNotice('Marked IN (general visit — no resident push sent).')
      }
    } catch (err) {
      setProfileError(err?.message || 'Could not mark visitor IN.')
      await loadProfile()
    } finally {
      setActionBusy(false)
    }
  }

  async function handleMarkOut() {
    if (!visitor?.activeVisit) return
    const active = visitor.activeVisit
    setActionBusy(true)
    setProfileError(null)
    setNotice(null)
    try {
      await markOut({ visitId: active.id })
      await loadProfile()

      if (active.visitType === 'houses' && visitor.verifiedHouses.length > 0) {
        try {
          const pushRes = await sendVisitPush({ visitId: active.id, event: 'return_out' })
          setNotice(formatPushNotice(pushRes, 'OUT'))
        } catch (pushErr) {
          setNotice(
            `Marked OUT, but push alert could not be sent: ${pushErr?.message || 'Unknown error.'}`,
          )
        }
      } else {
        setNotice('Marked OUT.')
      }
    } catch (err) {
      setProfileError(err?.message || 'Could not mark visitor OUT.')
    } finally {
      setActionBusy(false)
    }
  }

  async function handleVerifyOtpSubmit(event) {
    event.preventDefault()
    if (!visitor) return
    const cleanOtp = otpInput.replace(/\D/g, '')
    if (cleanOtp !== SIMULATED_OTP) {
      setOtpError(`Incorrect OTP. Simulated OTP for testing is ${SIMULATED_OTP}.`)
      return
    }
    setActionBusy(true)
    setOtpError(null)
    setNotice(null)
    try {
      await markVisitorOtpVerified({ visitorId: visitor.id })
      setShowOtpForm(false)
      setOtpInput('')
      await loadProfile()
      setNotice('Visitor phone OTP verified.')
    } catch (err) {
      setOtpError(err?.message || 'Could not verify visitor OTP.')
    } finally {
      setActionBusy(false)
    }
  }

  async function handleConfirmRemove() {
    if (!visitor) return
    setActionBusy(true)
    setProfileError(null)
    try {
      await removeVisitor({ visitorId: visitor.id })
      navigate('/guard/visitor', { replace: true })
    } catch (err) {
      setProfileError(err?.message || 'Could not remove visitor profile.')
      setActionBusy(false)
    }
  }

  const badge = visitor ? getVisitorBadge(visitor) : null
  const isInside = Boolean(visitor?.activeVisit)
  const canReturnInHouses = Boolean(visitor && visitor.verifiedHouses.length > 0)
  const canReturnInGeneral = Boolean(
    visitor && !canReturnInHouses && visitor.isGeneralVisitor && visitor.otpVerified,
  )

  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>guard/VisitorProfile</h1>

      {!isOnShift ? (
        <p>You are off shift</p>
      ) : !visitorId ? (
        <section className="flex flex-col gap-3">
          <h2>Saved Visitor Profiles</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              loadSearch(searchQuery)
            }}
            className="flex gap-2"
          >
            <input
              type="search"
              placeholder="Search by name or phone (e.g. Maid Sunita)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 border p-2"
            />
            {searchQuery && (
              <button type="button" onClick={() => setSearchQuery('')}>
                Clear
              </button>
            )}
          </form>

          {searchError && <p role="alert">{searchError}</p>}

          {searchLoading ? (
            <p>Searching profiles...</p>
          ) : results.length === 0 ? (
            <p>No saved visitor profiles matched.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {results.map((item) => {
                const itemBadge = getVisitorBadge(item)
                return (
                  <li key={item.id} className="border p-2 flex gap-3 items-center">
                    <VisitorPhoto
                      path={item.photoUrl}
                      alt={item.name}
                      className="w-16 h-16 object-cover border shrink-0"
                    />
                    <div className="flex-1 flex flex-col gap-1">
                      <p>
                        <strong>{item.name}</strong>
                        {item.occupation ? ` — ${item.occupation}` : ''}
                      </p>
                      <p>Phone: {item.phone || 'Not provided'}</p>
                      <div className="flex gap-2 items-center flex-wrap">
                        {itemBadge && <span className={itemBadge.className}>{itemBadge.label}</span>}
                        <span>{item.activeVisit ? 'Status: Inside' : 'Status: Outside'}</span>
                        {item.isGeneralVisitor && <span>General visitor</span>}
                      </div>
                      <Link to={`/guard/visitor/${item.id}`}>Open profile</Link>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      ) : (
        <section className="flex flex-col gap-3">
          {profileLoading && <p>Loading visitor profile...</p>}
          {profileError && <p role="alert">{profileError}</p>}
          {notice && <p>{notice}</p>}

          {!profileLoading && visitor && (
            <>
              <div className="border p-3 flex flex-col gap-2">
                <VisitorPhoto
                  path={visitor.photoUrl}
                  alt={visitor.name}
                  className="w-40 h-40 object-cover border"
                />
                <div className="flex gap-2 items-center flex-wrap">
                  <h2>{visitor.name}</h2>
                  {badge && <span className={badge.className}>{badge.label}</span>}
                </div>
                <p>
                  <strong>Occupation:</strong> {visitor.occupation || visitor.purpose || 'Not specified'}
                </p>
                <p>
                  <strong>Phone:</strong> {visitor.phone || 'Not provided'}
                </p>
                <p>
                  <strong>OTP:</strong> {visitor.otpVerified ? 'Verified' : 'Pending'}
                </p>
                <p>
                  <strong>Current status:</strong>{' '}
                  {isInside
                    ? `Inside (since ${formatDateTime(visitor.activeVisit.inAt || visitor.activeVisit.createdAt)})`
                    : 'Outside'}
                </p>
                {visitor.verifiedHouses.length > 0 ? (
                  <p>
                    <strong>Accepted flats:</strong>{' '}
                    {visitor.verifiedHouses.map((h) => `${h.block}-${h.flat}`).join(', ')}
                  </p>
                ) : visitor.isGeneralVisitor ? (
                  <p>
                    <strong>Type:</strong> General visitor (no approving flat; OTP required for IN)
                  </p>
                ) : (
                  <p>
                    <strong>Accepted flats:</strong> None yet
                  </p>
                )}

                {isInside ? (
                  <button type="button" onClick={handleMarkOut} disabled={actionBusy}>
                    {actionBusy ? 'Updating...' : 'OUT'}
                  </button>
                ) : canReturnInHouses || canReturnInGeneral ? (
                  <button type="button" onClick={handleReturnIn} disabled={actionBusy}>
                    {actionBusy ? 'Updating...' : 'IN'}
                  </button>
                ) : visitor.isGeneralVisitor && !visitor.otpVerified ? (
                  <p>Verify OTP below before marking this general visitor IN.</p>
                ) : (
                  <p>
                    No flat has accepted this visitor yet. Create a first-time visit request from{' '}
                    <Link to="/guard">Guard Home</Link>.
                  </p>
                )}
              </div>

              {!visitor.otpVerified && (
                <div className="border p-2 flex flex-col gap-2">
                  {!showOtpForm ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowOtpForm(true)
                        setOtpError(null)
                      }}
                      disabled={actionBusy}
                    >
                      Verify OTP
                    </button>
                  ) : (
                    <form onSubmit={handleVerifyOtpSubmit} className="flex flex-col gap-2">
                      <p>Simulated OTP: {SIMULATED_OTP}</p>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="Enter 6-digit OTP"
                        value={otpInput}
                        onChange={(e) => setOtpInput(e.target.value)}
                        disabled={actionBusy}
                        required
                      />
                      {otpError && <p role="alert">{otpError}</p>}
                      <div className="flex gap-2">
                        <button type="submit" disabled={actionBusy}>
                          {actionBusy ? 'Verifying...' : 'Confirm OTP'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowOtpForm(false)
                            setOtpInput('')
                            setOtpError(null)
                          }}
                          disabled={actionBusy}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {residents.length > 0 && (
                <div className="border p-2 flex flex-col gap-2">
                  <h3>Call resident</h3>
                  <ul className="flex flex-col gap-1">
                    {residents.map((resident) => (
                      <li key={`${resident.houseId}-${resident.userId}`}>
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
              )}

              <div className="border p-2 flex flex-col gap-2">
                {!confirmRemove ? (
                  <button
                    type="button"
                    onClick={() => setConfirmRemove(true)}
                    disabled={actionBusy}
                  >
                    Remove profile
                  </button>
                ) : (
                  <div className="flex flex-col gap-2">
                    <p>Remove {visitor.name}&apos;s saved profile? Past visit logs are kept.</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleConfirmRemove}
                        disabled={actionBusy}
                      >
                        {actionBusy ? 'Removing...' : 'Confirm remove'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRemove(false)}
                        disabled={actionBusy}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      )}

      <nav className="flex flex-col gap-2">
        {visitorId && <Link to="/guard/visitor">All Saved Visitors</Link>}
        <Link to="/guard">Back to Guard Home</Link>
      </nav>
      <SignOutButton />
    </main>
  )
}
