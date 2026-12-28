import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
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

  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraError, setCameraError] = useState(null)
  const [photoBlob, setPhotoBlob] = useState(null)
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState(null)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const videoRef = useRef(null)
  const streamRef = useRef(null)

  const isReapply = user?.membershipStatus === 'rejected'

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    setCameraOpen(false)
  }

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
      }
      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl)
      }
    }
  }, [photoPreviewUrl])

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current
    }
  }, [cameraOpen])

  async function handleOpenCamera() {
    setCameraError(null)
    setError(null)
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Live camera is not supported in this browser.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' },
        audio: false,
      })
      streamRef.current = stream
      setCameraOpen(true)
    } catch (err) {
      setCameraError(err?.message || 'Camera permission denied. Allow camera access to continue.')
    }
  }

  function handleCapturePhoto() {
    const video = videoRef.current
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError('Camera is not ready yet. Please try again.')
      return
    }

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setCameraError('Could not capture photo. Please try again.')
          return
        }
        if (photoPreviewUrl) {
          URL.revokeObjectURL(photoPreviewUrl)
        }
        setPhotoBlob(blob)
        setPhotoPreviewUrl(URL.createObjectURL(blob))
        stopCamera()
      },
      'image/jpeg',
      0.85,
    )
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

        <section className="border p-2 flex flex-col gap-2">
          <span>Live camera photo (required)</span>
          {cameraOpen && (
            <div className="flex flex-col gap-2">
              <video ref={videoRef} autoPlay playsInline muted className="w-full max-w-xs" />
              <div className="flex gap-2">
                <button type="button" onClick={handleCapturePhoto} disabled={loading}>
                  Capture photo
                </button>
                <button type="button" onClick={stopCamera} disabled={loading}>
                  Cancel camera
                </button>
              </div>
            </div>
          )}

          {!cameraOpen && photoPreviewUrl && (
            <div className="flex flex-col gap-2">
              <img src={photoPreviewUrl} alt="Captured selfie preview" className="w-40" />
              <button type="button" onClick={handleOpenCamera} disabled={loading}>
                Retake photo
              </button>
            </div>
          )}

          {!cameraOpen && !photoPreviewUrl && (
            <button type="button" onClick={handleOpenCamera} disabled={loading}>
              Open live camera
            </button>
          )}

          {cameraError && <p role="alert">{cameraError}</p>}
        </section>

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
