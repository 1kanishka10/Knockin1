import { useCallback, useEffect, useRef, useState } from 'react'
import { useLanguage } from '../context/languageHelpers.js'

function stopStreamTracks(stream) {
  if (!stream) return
  for (const track of stream.getTracks()) {
    try {
      track.stop()
    } catch {
      // Ignore already-stopped track errors.
    }
  }
}

function getCameraErrorMessage(err, t, trErr) {
  const name = err?.name || ''
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return t('cam.errDenied')
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return t('cam.errNotFound')
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return t('cam.errBusy')
  }
  return trErr(err?.message, 'cam.errOpen')
}

export default function LiveCamera({
  label,
  facingMode = 'user',
  alt,
  disabled = false,
  onCapture,
  previewUrl,
  showFaceGuide = false,
}) {
  const { t, trErr } = useLanguage()
  const resolvedLabel = label || t('cam.defaultLabel')
  const resolvedAlt = alt || t('cam.defaultAlt')
  const [cameraOpen, setCameraOpen] = useState(false)
  const [opening, setOpening] = useState(false)
  const [cameraError, setCameraError] = useState(null)

  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const mountedRef = useRef(true)
  const requestIdRef = useRef(0)

  const stopCamera = useCallback((updateState = true) => {
    requestIdRef.current += 1

    const videoEl = videoRef.current
    if (videoEl) {
      const videoStream = videoEl.srcObject
      if (videoStream && videoStream !== streamRef.current) {
        stopStreamTracks(videoStream)
      }
      try {
        videoEl.pause()
      } catch {
        // Ignore pause errors during teardown.
      }
      videoEl.srcObject = null
    }

    if (streamRef.current) {
      stopStreamTracks(streamRef.current)
      streamRef.current = null
    }

    if (updateState && mountedRef.current) {
      setOpening(false)
      setCameraOpen(false)
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    const handlePageHide = () => stopCamera(false)
    window.addEventListener('pagehide', handlePageHide)
    return () => {
      mountedRef.current = false
      window.removeEventListener('pagehide', handlePageHide)
      stopCamera(false)
    }
  }, [stopCamera])

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current
      const playPromise = videoRef.current.play?.()
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {})
      }
    }
  }, [cameraOpen])

  async function handleOpenCamera() {
    setCameraError(null)
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(t('cam.errUnsupported'))
      return
    }

    stopCamera(false)
    const requestId = requestIdRef.current + 1
    requestIdRef.current = requestId
    setOpening(true)

    let stream = null
    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode } },
          audio: false,
        })
      } catch (primaryErr) {
        if (
          primaryErr?.name === 'OverconstrainedError' ||
          primaryErr?.name === 'NotFoundError'
        ) {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          })
        } else {
          throw primaryErr
        }
      }

      if (!mountedRef.current || requestIdRef.current !== requestId) {
        stopStreamTracks(stream)
        return
      }

      streamRef.current = stream
      setOpening(false)
      setCameraOpen(true)
    } catch (err) {
      stopStreamTracks(stream)
      if (mountedRef.current && requestIdRef.current === requestId) {
        setOpening(false)
        setCameraOpen(false)
        setCameraError(getCameraErrorMessage(err, t, trErr))
      }
    }
  }

  function handleCapturePhoto() {
    const video = videoRef.current
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError(t('cam.errNotReady'))
      return
    }

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      stopCamera(true)
      setCameraError(t('cam.errCapture'))
      return
    }

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    stopCamera(true)

    canvas.toBlob(
      (blob) => {
        if (!mountedRef.current) return
        if (!blob) {
          setCameraError(t('cam.errCapture'))
          return
        }
        setCameraError(null)
        onCapture?.(blob)
      },
      'image/jpeg',
      0.85,
    )
  }

  return (
    <section className="rounded-xl border border-[#CFE0F0] bg-[#F8FBFE] p-3.5 flex flex-col gap-3">
      <span className="text-xs font-semibold text-[#0B1F3A]">{resolvedLabel}</span>

      {cameraOpen && (
        <div className="flex flex-col gap-3">
          {showFaceGuide ? (
            <div className="relative mx-auto w-full max-w-[260px] aspect-[3/4] overflow-hidden rounded-2xl border border-[#CFE0F0] bg-[#0B1F3A]">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-5"
              >
                <div className="h-[66%] w-[68%] rounded-full border-2 border-dashed border-[#DCEBFA] shadow-[0_0_0_9999px_rgba(11,31,58,0.35)]" />
                <p className="relative mt-3 rounded-full bg-[#0B1F3A]/80 px-3 py-1 text-center text-[11px] font-medium text-white">
                  {t('cam.faceGuideHint')}
                </p>
              </div>
            </div>
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full rounded-xl border border-[#CFE0F0] bg-[#0B1F3A]"
            />
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCapturePhoto}
              disabled={disabled}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#0B1F3A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#153055] transition focus-ring disabled:opacity-50"
            >
              <span>{t('cam.capture')}</span>
            </button>
            <button
              type="button"
              onClick={() => stopCamera(true)}
              disabled={disabled}
              className="min-h-11 rounded-xl bg-white border border-[#CFE0F0] px-4 py-2 text-sm font-semibold text-[#0B1F3A] hover:bg-[#EBF3FA] transition focus-ring disabled:opacity-50"
            >
              {t('cam.cancel')}
            </button>
          </div>
        </div>
      )}

      {!cameraOpen && previewUrl && (
        <div className="flex flex-col gap-3 items-center">
          <img
            src={previewUrl}
            alt={resolvedAlt}
            className="w-36 h-36 object-cover rounded-2xl border border-[#CFE0F0] shadow-xs"
          />
          <button
            type="button"
            onClick={handleOpenCamera}
            disabled={disabled || opening}
            className="min-h-10 w-full rounded-xl bg-[#EBF3FA] border border-[#CFE0F0] px-4 py-2 text-xs font-semibold text-[#0B1F3A] hover:bg-[#DCEBFA] transition focus-ring disabled:opacity-50"
          >
            {opening ? t('cam.opening') : t('cam.retake')}
          </button>
        </div>
      )}

      {!cameraOpen && !previewUrl && (
        <button
          type="button"
          onClick={handleOpenCamera}
          disabled={disabled || opening}
          className="min-h-11 w-full rounded-xl bg-[#EBF3FA] border border-[#CFE0F0] px-4 py-2 text-xs font-semibold text-[#0B1F3A] hover:bg-[#DCEBFA] transition focus-ring disabled:opacity-50"
        >
          {opening ? t('cam.opening') : t('cam.open')}
        </button>
      )}

      {cameraError && (
        <p
          role="alert"
          className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-medium text-[#991B1B]"
        >
          {cameraError}
        </p>
      )}
    </section>
  )
}
