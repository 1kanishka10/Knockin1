import { Link } from 'react-router-dom'

export default function CreateSociety() {
  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>CreateSociety</h1>
      <nav className="flex flex-col gap-2">
        <Link to="/secretary/join-requests">Continue to Secretary Join Requests</Link>
        <Link to="/create-or-join">Back to Create or Join</Link>
      </nav>
    </main>
  )
}
