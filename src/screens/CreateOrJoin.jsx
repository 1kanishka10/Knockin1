import { Link } from 'react-router-dom'

export default function CreateOrJoin() {
  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>CreateOrJoin</h1>
      <nav className="flex flex-col gap-2">
        <Link to="/create-society">Create Society</Link>
        <Link to="/join-society">Join Society</Link>
        <Link to="/">Back to Splash</Link>
      </nav>
    </main>
  )
}
