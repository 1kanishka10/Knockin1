import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import SignOutButton from '../../components/SignOutButton.jsx'
import { useAuth } from '../../context/authHelpers.js'
import {
  isPushSupported,
  listVisits,
  subscribeDeviceToPush,
  subscribeToVisits,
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

export default function ResidentHome() {
  const { user } = useAuth()
  const [visits, setVisits] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [pushSupported] = useState(() => isPushSupported())
  const [pushPermission, setPushPermission] = useState(() =>
    isPushSupported() ? Notification.permission : 'unsupported',
  )
  const [pushBusy, setPushBusy] = useState(false)
  const [pushStatus, setPushStatus] = useState(null)
  const [pushError, setPushError] = useState(null)

  const userSocietyId = user?.societyId || null
  const userHouseId = user?.houseId || null

  const loadVisits = useCallback(
    async ({ silent = false } = {}) => {
      if (!userSocietyId || !userHouseId) {
        setLoading(false)
        return
      }
      if (!silent) setLoading(true)
      try {
        const { visits: rows } = await listVisits({
          societyId: userSocietyId,
          houseId: userHouseId,
        })
        setVisits(rows)
        setError(null)
      } catch (err) {
        setError(err?.message || 'Could not load visit requests.')
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [userSocietyId, userHouseId],
  )

  useEffect(() => {
    if (!userSocietyId || !userHouseId) return undefined

    let cancelled = false
    listVisits({
      societyId: userSocietyId,
      houseId: userHouseId,
    })
      .then(({ visits: rows }) => {
        if (!cancelled) {
          setVisits(rows)
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err?.message || 'Could not load visit requests.')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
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
  }, [userSocietyId, userHouseId, loadVisits])

  async function handleEnableNotifications() {
    if (!user?.id) return
    setPushBusy(true)
    setPushError(null)
    setPushStatus(null)
    try {
      await subscribeDeviceToPush({ userId: user.id })
      setPushPermission(Notification.permission)
      setPushStatus('Notifications enabled on this device.')
    } catch (err) {
      if (pushSupported) {
        setPushPermission(Notification.permission)
      }
      setPushError(err?.message || 'Could not enable notifications.')
    } finally {
      setPushBusy(false)
    }
  }

  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>resident/ResidentHome</h1>
      {user?.societyName && <p>Society: {user.societyName}</p>}
      {user?.flatLabel && <p>Flat: {user.flatLabel}</p>}

      <section className="border p-2 flex flex-col gap-2">
        <h2>Gate Alerts (Push Notifications)</h2>
        {!pushSupported ? (
          <p>Web Push notifications are not supported in this browser.</p>
        ) : (
          <>
            <p>
              Permission: <strong>{pushPermission}</strong>
            </p>
            <button
              type="button"
              onClick={handleEnableNotifications}
              disabled={pushBusy}
            >
              {pushBusy
                ? 'Enabling...'
                : pushPermission === 'granted'
                  ? 'Refresh notification subscription'
                  : 'Enable notifications'}
            </button>
          </>
        )}
        {pushStatus && <p>{pushStatus}</p>}
        {pushError && <p role="alert">{pushError}</p>}
      </section>

      <section className="flex flex-col gap-2">
        <h2>Visit Requests (Last 7 Days)</h2>
        {error && <p role="alert">{error}</p>}
        {loading ? (
          <p>Loading visit requests...</p>
        ) : visits.length === 0 ? (
          <p>No visit requests for your flat in the last 7 days.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {visits.map((visit) => {
              const myHouse = (visit.houses || []).find((h) => h.houseId === user?.houseId)
              return (
                <li key={visit.id} className="border p-2 flex flex-col gap-1">
                  <p>
                    <strong>{visit.visitorName}</strong> — {visit.purpose}
                  </p>
                  <p>Phone: {visit.visitorPhone || 'Not provided'}</p>
                  <p>Time: {formatDateTime(visit.createdAt)}</p>
                  <p>
                    Status: <strong>{formatHouseStatus(myHouse?.status)}</strong> | Gate:{' '}
                    {visit.gateStatus}
                  </p>
                  <Link to={`/resident/visit/${visit.id}`}>View details &amp; respond</Link>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <SignOutButton />
    </main>
  )
}
