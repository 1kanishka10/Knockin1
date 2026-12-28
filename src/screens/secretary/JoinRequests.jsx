import { Link } from 'react-router-dom'

export default function JoinRequests() {
  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>secretary/JoinRequests</h1>
      <nav className="flex flex-col gap-2">
        <Link to="/secretary/guard-shifts">Guard Shifts</Link>
        <Link to="/">Back to Splash</Link>
      </nav>
    </main>
  )
}
