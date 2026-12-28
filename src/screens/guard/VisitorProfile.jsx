import { Link } from 'react-router-dom'
import SignOutButton from '../../components/SignOutButton.jsx'
import { useAuth } from '../../context/authHelpers.js'

export default function VisitorProfile() {
  const { user } = useAuth()

  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>guard/VisitorProfile</h1>
      {!user?.isOnShift && <p>You are off shift</p>}
      <nav className="flex flex-col gap-2">
        <Link to="/guard">Back to Guard Home</Link>
      </nav>
      <SignOutButton />
    </main>
  )
}
