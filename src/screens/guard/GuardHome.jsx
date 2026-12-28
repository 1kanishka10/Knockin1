import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import SignOutButton from '../../components/SignOutButton.jsx'
import { useAuth } from '../../context/authHelpers.js'
import { getMyGuardShifts } from '../../services/index.js'

function formatShiftTime(shift) {
  if (shift.shiftStartTime && shift.shiftEndTime) {
    return `${shift.shiftStartTime} - ${shift.shiftEndTime} IST (daily)`
  }
  if (shift.shiftStart && shift.shiftEnd) {
    return `${shift.shiftStart} to ${shift.shiftEnd}`
  }
  return 'Not set'
}

export default function GuardHome() {
  const { user, refreshUser } = useAuth()
  const [shifts, setShifts] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(null)

  const loadShifts = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await getMyGuardShifts()
      setShifts(result.shifts)
    } catch (err) {
      setError(err?.message || 'Could not load your shifts.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    getMyGuardShifts()
      .then((result) => {
        if (!cancelled) {
          setShifts(result.shifts)
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err?.message || 'Could not load your shifts.')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [])

  async function handleRefresh() {
    setRefreshing(true)
    setError(null)
    try {
      await refreshUser()
      await loadShifts()
    } catch (err) {
      setError(err?.message || 'Could not refresh status.')
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>guard/GuardHome</h1>

      {user?.isOnShift ? (
        <>
          <p>You are on shift.</p>
          {user?.societyName && <p>Society: {user.societyName}</p>}
          <nav className="flex flex-col gap-2">
            <Link to="/guard/visitor/vis_001">Visitor Profile</Link>
          </nav>
        </>
      ) : (
        <p>You are off shift</p>
      )}

      <section className="flex flex-col gap-2">
        <h2>Your shifts</h2>
        {loading ? (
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

      {error && <p role="alert">{error}</p>}

      <button type="button" onClick={handleRefresh} disabled={refreshing}>
        {refreshing ? 'Refreshing...' : 'Refresh shift status'}
      </button>
      <SignOutButton />
    </main>
  )
}
