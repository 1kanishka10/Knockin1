import { Link } from 'react-router-dom'

export default function JoinSociety() {
  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>JoinSociety</h1>
      <nav className="flex flex-col gap-2">
        <Link to="/pending-approval">Submit & Go to Pending Approval</Link>
        <Link to="/create-or-join">Back to Create or Join</Link>
      </nav>
    </main>
  )
}
