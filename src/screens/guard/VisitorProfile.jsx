import { Link } from 'react-router-dom'

export default function VisitorProfile() {
  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>guard/VisitorProfile</h1>
      <nav className="flex flex-col gap-2">
        <Link to="/guard">Back to Guard Home</Link>
      </nav>
    </main>
  )
}
