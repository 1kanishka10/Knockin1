import { Link } from 'react-router-dom'

export default function GuardHome() {
  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>guard/GuardHome</h1>
      <nav className="flex flex-col gap-2">
        <Link to="/guard/visitor/vis_001">Visitor Profile</Link>
        <Link to="/">Back to Splash</Link>
      </nav>
    </main>
  )
}
