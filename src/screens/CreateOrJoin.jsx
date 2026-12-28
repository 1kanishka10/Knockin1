import { Link } from 'react-router-dom'
import SignOutButton from '../components/SignOutButton.jsx'
import { useAuth } from '../context/authHelpers.js'

export default function CreateOrJoin() {
  const { user } = useAuth()

  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>CreateOrJoin</h1>
      {user?.phone && <p>Signed in as {user.phone}</p>}
      <nav className="flex flex-col gap-2">
        <Link to="/create-society">Create Society</Link>
        <Link to="/join-society">Join Society</Link>
      </nav>
      <SignOutButton />
    </main>
  )
}
