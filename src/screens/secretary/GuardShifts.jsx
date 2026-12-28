import { Link } from 'react-router-dom'

export default function GuardShifts() {
  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>secretary/GuardShifts</h1>
      <nav className="flex flex-col gap-2">
        <Link to="/secretary/join-requests">Join Requests</Link>
        <Link to="/">Back to Splash</Link>
      </nav>
    </main>
  )
}
