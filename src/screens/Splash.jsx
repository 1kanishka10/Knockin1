import { Link } from 'react-router-dom'

export default function Splash() {
  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>Splash</h1>
      <nav className="flex flex-col gap-2">
        <Link to="/create-or-join">Create or Join Society</Link>
        <Link to="/secretary/join-requests">Secretary Home (Join Requests)</Link>
        <Link to="/guard">Guard Home</Link>
        <Link to="/resident">Resident Home</Link>
      </nav>
    </main>
  )
}
