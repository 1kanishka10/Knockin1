import { Link } from 'react-router-dom'

export default function PendingApproval() {
  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>PendingApproval</h1>
      <nav className="flex flex-col gap-2">
        <Link to="/resident">Resident Home</Link>
        <Link to="/guard">Guard Home</Link>
        <Link to="/create-or-join">Back to Create or Join</Link>
      </nav>
    </main>
  )
}
