import { useState } from 'react'
import { Link } from 'react-router-dom'
import SignOutButton from '../components/SignOutButton.jsx'
import { useAuth } from '../context/authHelpers.js'

export default function PendingApproval() {
  const { user, refreshUser } = useAuth()
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(null)

  const isRejected = user?.membershipStatus === 'rejected'

  async function handleRefresh() {
    setRefreshing(true)
    setError(null)
    try {
      await refreshUser()
    } catch (err) {
      setError(err?.message || 'Could not refresh status.')
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>PendingApproval</h1>
      {isRejected ? (
        <p>Your join request was rejected.</p>
      ) : (
        <p>Your join request is pending secretary approval.</p>
      )}
      {user?.role && <p>Requested role: {user.role}</p>}
      {user?.membershipNote && <p>Note from secretary: {user.membershipNote}</p>}
      {isRejected && (
        <nav>
          <Link to="/join-society">Apply Again</Link>
        </nav>
      )}
      <button type="button" onClick={handleRefresh} disabled={refreshing}>
        {refreshing ? 'Checking status...' : 'Refresh status'}
      </button>
      {error && <p role="alert">{error}</p>}
      <SignOutButton />
    </main>
  )
}
