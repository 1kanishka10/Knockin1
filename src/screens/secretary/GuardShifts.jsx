import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import ShareSocietyCode from '../../components/ShareSocietyCode.jsx'
import SignOutButton from '../../components/SignOutButton.jsx'
import { useAuth } from '../../context/authHelpers.js'
import {
  appointGuard,
  listApprovedMembers,
  listGuardShifts,
  removeGuardShift,
} from '../../services/index.js'

const SHIFT_OPTIONS = [
  { value: 'morning', label: 'Morning (06:00 - 14:00 IST)' },
  { value: 'evening', label: 'Evening (14:00 - 22:00 IST)' },
  { value: 'night', label: 'Night (22:00 - 06:00 IST)' },
]

function formatShiftTime(shift) {
  if (shift.shiftStartTime && shift.shiftEndTime) {
    return `${shift.shiftStartTime} - ${shift.shiftEndTime} IST (daily)`
  }
  if (shift.shiftStart && shift.shiftEnd) {
    return `${shift.shiftStart} to ${shift.shiftEnd}`
  }
  return 'Not set'
}

export default function GuardShifts() {
  const { user } = useAuth()
  const societyId = user?.societyId
  const [members, setMembers] = useState([])
  const [shifts, setShifts] = useState([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [removingId, setRemovingId] = useState(null)
  const [error, setError] = useState(null)
  const [feedback, setFeedback] = useState(null)

  const [selectedUserId, setSelectedUserId] = useState('')
  const [shiftSlot, setShiftSlot] = useState('morning')
  const [gateName, setGateName] = useState('Main Gate')

  const loadData = useCallback(async () => {
    if (!societyId) return
    setLoading(true)
    setError(null)
    try {
      const [membersRes, shiftsRes] = await Promise.all([
        listApprovedMembers({ societyId }),
        listGuardShifts({ societyId }),
      ])
      setMembers(membersRes.members)
      setShifts(shiftsRes.shifts)
      setSelectedUserId((current) => current || membersRes.members[0]?.userId || '')
    } catch (err) {
      setError(err?.message || 'Could not load members and shifts.')
    } finally {
      setLoading(false)
    }
  }, [societyId])

  useEffect(() => {
    if (!societyId) return
    let cancelled = false
    Promise.all([
      listApprovedMembers({ societyId }),
      listGuardShifts({ societyId }),
    ])
      .then(([membersRes, shiftsRes]) => {
        if (!cancelled) {
          setMembers(membersRes.members)
          setShifts(shiftsRes.shifts)
          setSelectedUserId((current) => current || membersRes.members[0]?.userId || '')
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err?.message || 'Could not load members and shifts.')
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
  }, [societyId])

  async function handleAppoint(event) {
    event.preventDefault()
    if (!societyId) return
    setSubmitting(true)
    setError(null)
    setFeedback(null)
    try {
      await appointGuard({
        societyId,
        userId: selectedUserId,
        shift: shiftSlot,
        gateName,
      })
      setFeedback('Member appointed as guard and shift assigned.')
      await loadData()
    } catch (err) {
      setError(err?.message || 'Could not appoint guard.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleRemove(shiftId) {
    setRemovingId(shiftId)
    setError(null)
    setFeedback(null)
    try {
      await removeGuardShift({ shiftId })
      setFeedback('Guard shift removed.')
      await loadData()
    } catch (err) {
      setError(err?.message || 'Could not remove guard shift.')
    } finally {
      setRemovingId(null)
    }
  }

  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>secretary/GuardShifts</h1>
      {user?.societyName && <p>Society: {user.societyName}</p>}
      <ShareSocietyCode societyName={user?.societyName} societyCode={user?.societyCode} />

      <nav className="flex gap-3">
        <Link to="/secretary/join-requests">Join Requests</Link>
        <SignOutButton />
      </nav>

      {feedback && <p>{feedback}</p>}
      {error && <p role="alert">{error}</p>}

      {loading ? (
        <p>Loading members and shifts...</p>
      ) : (
        <>
          <section className="flex flex-col gap-2 border p-2">
            <h2>Appoint member as guard</h2>
            {members.length === 0 ? (
              <p>No approved members yet. Approve members on Join Requests first.</p>
            ) : (
              <form onSubmit={handleAppoint} className="flex flex-col gap-2">
                <label className="flex flex-col gap-1">
                  <span>Approved member</span>
                  <select
                    value={selectedUserId}
                    onChange={(e) => setSelectedUserId(e.target.value)}
                    disabled={submitting}
                    required
                  >
                    {members.map((member) => (
                      <option key={member.userId} value={member.userId}>
                        {member.name} ({member.role}
                        {member.block && member.flat ? `, ${member.block}-${member.flat}` : ''})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span>Shift (Asia/Kolkata)</span>
                  <select
                    value={shiftSlot}
                    onChange={(e) => setShiftSlot(e.target.value)}
                    disabled={submitting}
                    required
                  >
                    {SHIFT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span>Gate name</span>
                  <input
                    type="text"
                    value={gateName}
                    onChange={(e) => setGateName(e.target.value)}
                    disabled={submitting}
                    required
                  />
                </label>
                <button type="submit" disabled={submitting}>
                  {submitting ? 'Appointing...' : 'Appoint Guard'}
                </button>
              </form>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <h2>Assigned shifts</h2>
            {shifts.length === 0 ? (
              <p>No guard shifts assigned yet.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {shifts.map((shift) => (
                  <li key={shift.id} className="border p-2 flex flex-col gap-1">
                    <p>
                      <strong>{shift.guardName}</strong> — {shift.gateName}
                    </p>
                    {shift.guardPhone && <p>Phone: {shift.guardPhone}</p>}
                    <p>{formatShiftTime(shift)}</p>
                    <p>Active: {shift.isActive ? 'Yes' : 'No'}</p>
                    <button
                      type="button"
                      onClick={() => handleRemove(shift.id)}
                      disabled={removingId === shift.id}
                    >
                      {removingId === shift.id ? 'Removing...' : 'Remove'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  )
}
