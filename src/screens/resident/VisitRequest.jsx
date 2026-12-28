import { Link } from 'react-router-dom'
import SignOutButton from '../../components/SignOutButton.jsx'

export default function VisitRequest() {
  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>resident/VisitRequest</h1>
      <nav className="flex flex-col gap-2">
        <Link to="/resident">Back to Resident Home</Link>
      </nav>
      <SignOutButton />
    </main>
  )
}
