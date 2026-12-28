import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import SignOutButton from '../components/SignOutButton.jsx'
import { useAuth } from '../context/authHelpers.js'
import { createSociety } from '../services/index.js'

export default function CreateSociety() {
  const navigate = useNavigate()
  const { user, refreshUser } = useAuth()

  const [userName, setUserName] = useState(user?.name || '')
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [totalFlats, setTotalFlats] = useState('')
  const [secretaryFlat, setSecretaryFlat] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  async function handleSubmit(event) {
    event.preventDefault()
    setLoading(true)
    setError(null)
    try {
      await createSociety({
        userName,
        name,
        address,
        totalFlats: totalFlats === '' ? 0 : Number(totalFlats),
        secretaryFlat: secretaryFlat || null,
      })
      await refreshUser()
      navigate('/secretary/join-requests', { replace: true })
    } catch (err) {
      setError(err?.message || 'Could not create society.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>CreateSociety</h1>
      {user?.phone && <p>Verified phone (OTP): {user.phone}</p>}
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span>Your name</span>
          <input
            type="text"
            value={userName}
            onChange={(e) => setUserName(e.target.value)}
            disabled={loading}
            required
          />
        </label>
        <label className="flex flex-col gap-1">
          <span>Society name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={loading}
            required
          />
        </label>
        <label className="flex flex-col gap-1">
          <span>Society address</span>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            disabled={loading}
            required
          />
        </label>
        <label className="flex flex-col gap-1">
          <span>Total flats (optional)</span>
          <input
            type="number"
            min="0"
            value={totalFlats}
            onChange={(e) => setTotalFlats(e.target.value)}
            disabled={loading}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span>Your flat, e.g. A-101 (optional)</span>
          <input
            type="text"
            value={secretaryFlat}
            onChange={(e) => setSecretaryFlat(e.target.value)}
            disabled={loading}
          />
        </label>
        <button type="submit" disabled={loading}>
          {loading ? 'Creating society...' : 'Create Society'}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      <nav>
        <Link to="/create-or-join">Back to Create or Join</Link>
      </nav>
      <SignOutButton />
    </main>
  )
}
