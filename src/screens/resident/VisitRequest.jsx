import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import SignOutButton from '../../components/SignOutButton.jsx'
import { useAuth } from '../../context/authHelpers.js'
import {
  getOnShiftGuards,
  getSignedPhotoUrl,
  getVisit,
  respondToVisit,
  subscribeToVisit,
} from '../../services/index.js'

function formatHouseStatus(status) {
  switch (status) {
    case 'approved':
      return 'Accepted'
    case 'rejected':
      return 'Declined'
    case 'unexpected':
      return "Wasn't expecting this"
    default:
      return 'Waiting for your response'
  }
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

export default function VisitRequest() {
  const { visitId } = useParams()
  const { user } = useAuth()

  const [visit, setVisit] = useState(null)
  const [photoUrl, setPhotoUrl] = useState(null)
  const [photoError, setPhotoError] = useState(null)
  const [guards, setGuards] = useState([])
  const [loading, setLoading] = useState(Boolean(visitId))
  const [responding, setResponding] = useState(false)
  const [error, setError] = useState(null)
  const [feedback, setFeedback] = useState(null)

  useEffect(() => {
    if (!visitId) return undefined

    let cancelled = false
    getVisit({ visitId })
      .then(({ visit: loaded }) => {
        if (!cancelled) {
          setVisit(loaded)
          setError(loaded ? null : 'Visit request not found or older than 7 days.')
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err?.message || 'Could not load visit request.')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })

    const subscription = subscribeToVisit({
      visitId,
      onUpdate: (updated) => {
        if (!cancelled) setVisit(updated)
      },
    })

    return () => {
      cancelled = true
      subscription.unsubscribe()
    }
  }, [visitId])

  useEffect(() => {
    const photoPath = visit?.visitorPhotoPath
    if (!photoPath) return undefined

    let cancelled = false
    getSignedPhotoUrl({ path: photoPath })
      .then(({ url }) => {
        if (!cancelled) {
          setPhotoUrl(url)
          setPhotoError(null)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPhotoUrl(null)
          setPhotoError('Could not load visitor photo.')
        }
      })

    return () => {
      cancelled = true
    }
  }, [visit?.visitorPhotoPath])

  useEffect(() => {
    if (!user?.societyId) return undefined
    let cancelled = false
    getOnShiftGuards({ societyId: user.societyId })
      .then(({ guards: rows }) => {
        if (!cancelled) setGuards(rows || [])
      })
      .catch(() => {
        if (!cancelled) setGuards([])
      })

    return () => {
      cancelled = true
    }
  }, [user?.societyId])

  async function handleRespond(status, note = null) {
    if (!visit || !user?.houseId) return
    setResponding(true)
    setError(null)
    setFeedback(null)

    try {
      await respondToVisit({
        visitId: visit.id,
        houseId: user.houseId,
        status,
        note,
      })
      const { visit: refreshed } = await getVisit({ visitId: visit.id })
      if (refreshed) setVisit(refreshed)
      setFeedback(`Response saved: ${formatHouseStatus(status)}.`)
    } catch (err) {
      setError(err?.message || 'Could not save your response.')
    } finally {
      setResponding(false)
    }
  }

  const myHouse = (visit?.houses || []).find((h) => h.houseId === user?.houseId) || null
  const canRespond = Boolean(
    myHouse && (myHouse.status === 'pending' || visit?.gateStatus === 'waiting'),
  )

  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>resident/VisitRequest</h1>

      {loading && <p>Loading visit request...</p>}
      {error && <p role="alert">{error}</p>}
      {feedback && <p>{feedback}</p>}

      {!loading && visit && (
        <section className="border p-2 flex flex-col gap-2">
          {visit.visitorPhotoPath && photoUrl ? (
            <img src={photoUrl} alt={visit.visitorName} className="w-48" />
          ) : (
            <p>{photoError || 'No visitor photo available.'}</p>
          )}

          <p>
            <strong>Name:</strong> {visit.visitorName}
          </p>
          <p>
            <strong>Phone:</strong> {visit.visitorPhone || 'Not provided'}
          </p>
          <p>
            <strong>Occupation / Purpose:</strong> {visit.purpose}
          </p>
          {user?.flatLabel && (
            <p>
              <strong>Your Flat:</strong> {user.flatLabel}
            </p>
          )}
          <p>
            <strong>Requested At:</strong> {formatDateTime(visit.createdAt)}
          </p>
          <p>
            <strong>Your Status:</strong>{' '}
            {myHouse ? formatHouseStatus(myHouse.status) : 'Not linked to your flat'}
          </p>
          <p>
            <strong>Gate Status:</strong> {visit.gateStatus}
          </p>

          {canRespond && (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => handleRespond('approved')}
                disabled={responding}
              >
                Accept
              </button>
              <button
                type="button"
                onClick={() => handleRespond('rejected')}
                disabled={responding}
              >
                Decline
              </button>
              <button
                type="button"
                onClick={() => handleRespond('unexpected', "Wasn't expecting this")}
                disabled={responding}
              >
                Wasn&apos;t expecting this
              </button>
            </div>
          )}
        </section>
      )}

      <section className="border p-2 flex flex-col gap-2">
        <h2>Call Guard</h2>
        {guards.length === 0 ? (
          <p>No guard on shift phone available right now.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {guards.map((guard) => (
              <li key={guard.guardUserId}>
                {guard.phone ? (
                  <a href={`tel:${guard.phone}`}>
                    Call {guard.name} ({guard.gateName}: {guard.phone})
                  </a>
                ) : (
                  <span>
                    {guard.name} ({guard.gateName}) — phone not available
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <nav className="flex flex-col gap-2">
        <Link to="/resident">Back to Resident Home</Link>
      </nav>
      <SignOutButton />
    </main>
  )
}
