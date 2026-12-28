import { Link } from 'react-router-dom'
import SignOutButton from '../../components/SignOutButton.jsx'
import { useAuth } from '../../context/authHelpers.js'

export default function ResidentHome() {
  const { user } = useAuth()

  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>resident/ResidentHome</h1>
      {user?.societyName && <p>Society: {user.societyName}</p>}
      {user?.flatLabel && <p>Flat: {user.flatLabel}</p>}
      <nav className="flex flex-col gap-2">
        <Link to="/resident/visit/visit_001">Visit Request</Link>
      </nav>
      <SignOutButton />
    </main>
  )
}
