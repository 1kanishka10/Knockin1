import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import ShareSocietyCode from '../../components/ShareSocietyCode.jsx'
import SignOutButton from '../../components/SignOutButton.jsx'
import { useAuth } from '../../context/authHelpers.js'
import { getSignedPhotoUrl, listJoinRequests, respondToJoin } from '../../services/index.js'

function MemberPhoto({ path, alt }) {
  const [url, setUrl] = useState(null)

  useEffect(() => {
    if (!path) return
    let cancelled = false
    getSignedPhotoUrl({ path })
      .then((res) => {
        if (!cancelled) setUrl(res.url)
      })
      .catch(() => {
        if (!cancelled) setUrl(null)
      })
    return () => {
      cancelled = true
    }
  }, [path])

  if (!url) return null
  return <img src={url} alt={alt} className="w-20" />
}

export default function JoinRequests() {
  const { user } = useAuth()
  const societyId = user?.societyId
  const [statusFilter, setStatusFilter] = useState('pending')
  const [requests, setRequests] = useState([])
  const [notes, setNotes] = useState({})
  const [loading, setLoading] = useState(true)
  const [actingId, setActingId] = useState(null)
  const [error, setError] = useState(null)
  const [feedback, setFeedback] = useState(null)

  const loadRequests = useCallback(async () => {
    if (!societyId) return
    setLoading(true)
    setError(null)
    try {
      const result = await listJoinRequests({
        societyId,
        status: statusFilter,
      })
      setRequests(result.requests)
    } catch (err) {
      setError(err?.message || 'Could not load join requests.')
    } finally {
      setLoading(false)
    }
  }, [societyId, statusFilter])

  useEffect(() => {
    if (!societyId) return
    let cancelled = false
    listJoinRequests({
      societyId,
      status: statusFilter,
    })
      .then((result) => {
        if (!cancelled) {
          setRequests(result.requests)
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err?.message || 'Could not load join requests.')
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
  }, [societyId, statusFilter])

  async function handleRespond(requestId, decision) {
    setActingId(requestId)
    setError(null)
    setFeedback(null)
    try {
      await respondToJoin({
        requestId,
        decision,
        note: notes[requestId] || null,
      })
      setFeedback(`Request ${decision === 'approve' ? 'approved' : 'rejected'}.`)
      setNotes((prev) => ({ ...prev, [requestId]: '' }))
      await loadRequests()
    } catch (err) {
      setError(err?.message || 'Could not update request.')
    } finally {
      setActingId(null)
    }
  }

  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>secretary/JoinRequests</h1>
      {user?.societyName && <p>Society: {user.societyName}</p>}
      <ShareSocietyCode societyName={user?.societyName} societyCode={user?.societyCode} />

      <nav className="flex gap-3">
        <Link to="/secretary/guard-shifts">Guard Shifts</Link>
        <SignOutButton />
      </nav>

      <label className="flex items-center gap-2">
        <span>Status:</span>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          disabled={loading}
        >
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="all">All</option>
        </select>
        <button type="button" onClick={loadRequests} disabled={loading}>
          Refresh
        </button>
      </label>

      {feedback && <p>{feedback}</p>}
      {error && <p role="alert">{error}</p>}

      {loading ? (
        <p>Loading join requests...</p>
      ) : requests.length === 0 ? (
        <p>No {statusFilter === 'all' ? '' : `${statusFilter} `}requests found.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {requests.map((req) => {
            const isSelf = req.userId === user?.id
            const isBusy = actingId === req.id
            return (
              <li key={req.id} className="border p-2 flex flex-col gap-2">
                {req.photoPath && <MemberPhoto path={req.photoPath} alt={req.name} />}
                <p>
                  <strong>{req.name}</strong> ({req.requestedRole}) — {req.status}
                </p>
                {req.phone && <p>Phone: {req.phone}</p>}
                {req.block && req.flat && (
                  <p>
                    Flat: {req.block}-{req.flat}
                  </p>
                )}
                {req.residentsCount != null && <p>Residents count: {req.residentsCount}</p>}
                {req.note && <p>Note: {req.note}</p>}

                {!isSelf && (
                  <div className="flex flex-col gap-2">
                    <input
                      type="text"
                      placeholder="Optional note"
                      value={notes[req.id] || ''}
                      onChange={(e) =>
                        setNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      disabled={isBusy}
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleRespond(req.id, 'approve')}
                        disabled={isBusy || req.status === 'approved'}
                      >
                        {isBusy ? 'Saving...' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRespond(req.id, 'reject')}
                        disabled={isBusy || req.status === 'rejected'}
                      >
                        {isBusy ? 'Saving...' : 'Reject'}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </main>
  )
}
