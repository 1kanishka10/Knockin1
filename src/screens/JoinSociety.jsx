import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import LiveCamera from '../components/LiveCamera.jsx'
import SignOutButton from '../components/SignOutButton.jsx'
import { useAuth } from '../context/authHelpers.js'
import { joinSociety, uploadMemberPhoto } from '../services/index.js'

export default function JoinSociety() {
  const navigate = useNavigate()
  const { user, refreshUser } = useAuth()

  const [societyName, setSocietyName] = useState('')
  const [societyCode, setSocietyCode] = useState('')
  const [name, setName] = useState(user?.name || '')
  const [block, setBlock] = useState('')
  const [flat, setFlat] = useState('')
  const [residentsCount, setResidentsCount] = useState('')

  const [photoBlob, setPhotoBlob] = useState(null)
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState(null)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const isReapply = user?.membershipStatus === 'rejected'

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl)
      }
    }
  }, [photoPreviewUrl])

  function handlePhotoCapture(blob) {
    setPhotoBlob(blob)
    setPhotoPreviewUrl(URL.createObjectURL(blob))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError(null)

    if (!photoBlob) {
      setError('Please capture a live camera photo first.')
      return
    }

    setLoading(true)
    try {
      const { path } = await uploadMemberPhoto({ file: photoBlob })
      await joinSociety({
        societyName,
        societyCode,
        name,
        photoPath: path,
        block,
        flat,
        residentsCount: residentsCount === '' ? null : Number(residentsCount),
      })
      await refreshUser()
      navigate('/pending-approval', { replace: true })
    } catch (err) {
      setError(err?.message || 'Could not submit join request.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>{isReapply ? 'Re-apply to Society' : 'JoinSociety'}</h1>
      <p>All members join as residents. Secretary can appoint guards after approval.</p>
      {isReapply && (
        <p>Your previous request was rejected. You can submit a new request below.</p>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span>Society name</span>
          <input
            type="text"
            value={societyName}
            onChange={(e) => setSocietyName(e.target.value)}
            disabled={loading}
            required
          />
        </label>
        <label className="flex flex-col gap-1">
          <span>Society join code</span>
          <input
            type="text"
            value={societyCode}
            onChange={(e) => setSocietyCode(e.target.value)}
            disabled={loading}
            required
          />
        </label>
        <label className="flex flex-col gap-1">
          <span>Your name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={loading}
            required
          />
        </label>
        <label className="flex flex-col gap-1">
          <span>Block / Wing</span>
          <input
            type="text"
            value={block}
            onChange={(e) => setBlock(e.target.value)}
            disabled={loading}
            required
          />
        </label>
        <label className="flex flex-col gap-1">
          <span>Flat number</span>
          <input
            type="text"
            value={flat}
            onChange={(e) => setFlat(e.target.value)}
            disabled={loading}
            required
          />
        </label>
        <label className="flex flex-col gap-1">
          <span>Number of residents (optional)</span>
          <input
            type="number"
            min="1"
            value={residentsCount}
            onChange={(e) => setResidentsCount(e.target.value)}
            disabled={loading}
          />
        </label>

        <LiveCamera
          label="Live camera photo (required)"
          facingMode="user"
          alt="Captured selfie preview"
          disabled={loading}
          onCapture={handlePhotoCapture}
          previewUrl={photoPreviewUrl}
        />

        <button type="submit" disabled={loading}>
          {loading ? 'Uploading & submitting...' : isReapply ? 'Apply Again' : 'Submit Join Request'}
        </button>
      </form>

      {error && <p role="alert">{error}</p>}
      <nav>
        {isReapply ? (
          <Link to="/pending-approval">Back to Pending Approval</Link>
        ) : (
          <Link to="/create-or-join">Back to Create or Join</Link>
        )}
      </nav>
      <SignOutButton />
    </main>
  )
}
