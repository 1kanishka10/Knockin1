import { Navigate } from 'react-router-dom'
import { getDefaultRouteForUser, useAuth } from '../context/authHelpers.js'

export default function Splash() {
  const { user, loading, error, refreshUser } = useAuth()

  if (loading) {
    return (
      <main className="p-4">
        <h1>GateVaani</h1>
        <p>Loading...</p>
      </main>
    )
  }

  if (error) {
    return (
      <main className="p-4 flex flex-col gap-3">
        <h1>GateVaani</h1>
        <p role="alert">{error}</p>
        <button type="button" onClick={refreshUser}>
          Retry
        </button>
      </main>
    )
  }

  return <Navigate to={getDefaultRouteForUser(user)} replace />
}
