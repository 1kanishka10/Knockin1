import { Link } from 'react-router-dom'

export default function ResidentHome() {
  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>resident/ResidentHome</h1>
      <nav className="flex flex-col gap-2">
        <Link to="/resident/visit/visit_001">Visit Request</Link>
        <Link to="/">Back to Splash</Link>
      </nav>
    </main>
  )
}
