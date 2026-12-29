import { useCallback, useEffect, useRef, useState } from 'react'
import { useLanguage } from '../../context/languageHelpers.js'
import { CameraGlyph, PersonGlyph } from './GuardIcons.jsx'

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

function getCameraErrorKey(err) {
  const name = err?.name || ''
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'gc.errDenied'
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'gc.errNotFound'
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'gc.errBusy'
  }
  return 'gc.errCapture'
}

export default function GuardCameraStep({
  previewUrl,
  hasExistingPhoto = false,
  onCapture,
  onBack,
  onContinue,
  facingMode = 'environment',
}) {
  const { t, trErr } = useLanguage()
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

  const openCamera = useCallback(async () => {
    setCameraError(null)
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError({ fallback: 'gc.errUnsupported' })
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
        setCameraError({ raw: '', fallback: getCameraErrorKey(err) })
      }
    }
  }, [facingMode, stopCamera, t, trErr])

  useEffect(() => {
    mountedRef.current = true
    const handlePageHide = () => stopCamera(false)
    window.addEventListener('pagehide', handlePageHide)

    const timer = !previewUrl ? setTimeout(() => openCamera(), 0) : null

    return () => {
      if (timer) clearTimeout(timer)
      mountedRef.current = false
      window.removeEventListener('pagehide', handlePageHide)
      stopCamera(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current
      const playPromise = videoRef.current.play?.()
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {})
      }
    }
  }, [cameraOpen])

  function handleCapture() {
    const video = videoRef.current
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError({ fallback: 'gc.errStillStarting' })
      return
    }

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      stopCamera(true)
      setCameraError({ fallback: 'gc.errCapture' })
      return
    }

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    stopCamera(true)

    canvas.toBlob(
      (blob) => {
        if (!mountedRef.current) return
        if (!blob) {
          setCameraError({ fallback: 'gc.errSavePhoto' })
          return
        }
        setCameraError(null)
        onCapture?.(blob)
      },
      'image/jpeg',
      0.85,
    )
  }

  function handleBackClick() {
    stopCamera(false)
    onBack?.()
  }

  const canContinue = Boolean(previewUrl || hasExistingPhoto)

  return (
    <main className="flex-1 min-h-0 flex flex-col gap-3.5 p-4 overflow-hidden bg-[#F3F7FB]">
      <div className="shrink-0">
        <h2 className="text-lg font-bold tracking-tight text-[#0B1F3A]">{t('gc.title')}</h2>
      </div>

      <div className="flex-1 min-h-0 flex flex-col items-center justify-center">
        <div className="relative w-full h-full max-h-[340px] rounded-2xl bg-[#0B1F3A] overflow-hidden flex items-center justify-center border border-[#CFE0F0] shadow-xs">
          {cameraOpen ? (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center p-6"
              >
                <div className="w-[62%] max-w-[200px] aspect-[3/4] rounded-full border-2 border-dashed border-[#DCEBFA]/85" />
              </div>
            </>
          ) : previewUrl ? (
            <img
              src={previewUrl}
              alt={t('gc.capturedAlt')}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 px-6 text-center text-white">
              <PersonGlyph className="w-16 h-16 text-white/70" />
              <p className="text-xs font-medium text-[#CBE0F5] leading-relaxed">
                {opening
                  ? t('gc.requesting')
                  : cameraError
                    ? t('gc.permissionNeeded')
                    : t('gc.tapOpenHint')}
              </p>
            </div>
          )}
        </div>
      </div>

      {cameraError && (
        <p
          role="alert"
          className="shrink-0 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-medium text-[#991B1B]"
        >
          {trErr(cameraError.raw, cameraError.fallback)}
        </p>
      )}

      <div className="shrink-0 flex gap-2.5">
        {cameraOpen ? (
          <>
            <button
              type="button"
              onClick={handleBackClick}
              className="min-h-11 rounded-xl border border-[#CFE0F0] bg-white text-[#0B1F3A] py-2.5 px-4 text-sm font-semibold hover:bg-[#EBF3FA] transition focus-ring"
            >
              {t('common.back')}
            </button>
            <button
              type="button"
              onClick={handleCapture}
              className="flex-1 min-h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#0B1F3A] text-white py-2.5 px-4 text-sm font-semibold hover:bg-[#153055] active:scale-[0.99] transition focus-ring"
            >
              <CameraGlyph className="w-4 h-4" />
              <span>{t('gc.clickPhoto')}</span>
            </button>
          </>
        ) : previewUrl ? (
          <>
            <button
              type="button"
              onClick={openCamera}
              disabled={opening}
              className="flex-1 min-h-11 rounded-xl border border-[#CFE0F0] bg-white text-[#0B1F3A] py-2.5 px-3 text-sm font-semibold hover:bg-[#EBF3FA] transition focus-ring"
            >
              {t('gc.retakePhoto')}
            </button>
            <button
              type="button"
              onClick={onContinue}
              disabled={!canContinue}
              className="flex-1 min-h-11 rounded-xl bg-[#0B1F3A] text-white py-2.5 px-3 text-sm font-semibold hover:bg-[#153055] active:scale-[0.99] transition focus-ring disabled:opacity-45"
            >
              {t('gc.continueProfile')}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={handleBackClick}
              className="min-h-11 rounded-xl border border-[#CFE0F0] bg-white text-[#0B1F3A] py-2.5 px-4 text-sm font-semibold hover:bg-[#EBF3FA] transition focus-ring"
            >
              {t('common.back')}
            </button>
            <button
              type="button"
              onClick={openCamera}
              disabled={opening}
              className="flex-1 min-h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#0B1F3A] text-white py-2.5 px-4 text-sm font-semibold hover:bg-[#153055] transition focus-ring disabled:opacity-50"
            >
              <CameraGlyph className="w-4 h-4" />
              <span>
                {opening
                  ? t('gc.openingCamera')
                  : cameraError
                    ? t('gc.retryCamera')
                    : t('gc.openCamera')}
              </span>
            </button>
          </>
        )}
      </div>
    </main>
  )
}
