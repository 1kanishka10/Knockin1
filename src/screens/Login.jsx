import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getDefaultRouteForUser, useAuth } from '../context/authHelpers.js'
import { sendOtp, verifyOtp } from '../services/index.js'

export default function Login() {
  const navigate = useNavigate()
  const { setUser } = useAuth()

  const [phone, setPhone] = useState('')
  const [normalizedPhone, setNormalizedPhone] = useState('')
  const [otp, setOtp] = useState('')
  const [step, setStep] = useState('phone')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [info, setInfo] = useState(null)

  async function handleSendOtp(event) {
    event.preventDefault()
    setLoading(true)
    setError(null)
    setInfo(null)
    try {
      const result = await sendOtp({ phone })
      setNormalizedPhone(result.phone)
      setStep('otp')
      setInfo(`OTP sent to ${result.phone}.`)
    } catch (err) {
      setError(err?.message || 'Could not send OTP.')
    } finally {
      setLoading(false)
    }
  }

  async function handleVerifyOtp(event) {
    event.preventDefault()
    setLoading(true)
    setError(null)
    setInfo(null)
    try {
      const result = await verifyOtp({ phone: normalizedPhone || phone, code: otp })
      if (!result.verified || !result.user) {
        setError(result.error || 'Invalid OTP.')
        return
      }
      setUser(result.user)
      navigate(getDefaultRouteForUser(result.user), { replace: true })
    } catch (err) {
      setError(err?.message || 'Could not verify OTP.')
    } finally {
      setLoading(false)
    }
  }

  async function handleResend() {
    setLoading(true)
    setError(null)
    setInfo(null)
    try {
      const result = await sendOtp({ phone: normalizedPhone || phone })
      setNormalizedPhone(result.phone)
      setInfo(`OTP re-sent to ${result.phone}.`)
    } catch (err) {
      setError(err?.message || 'Could not resend OTP.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="p-4 flex flex-col gap-3">
      <h1>Login</h1>

      {step === 'phone' ? (
        <form onSubmit={handleSendOtp} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span>Indian mobile number (+91)</span>
            <input
              type="tel"
              inputMode="numeric"
              placeholder="10-digit number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={loading}
              required
            />
          </label>
          <button type="submit" disabled={loading}>
            {loading ? 'Sending OTP...' : 'Send OTP'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="flex flex-col gap-3">
          <p>Sent to {normalizedPhone}</p>
          <label className="flex flex-col gap-1">
            <span>6-digit OTP</span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="Enter 6-digit OTP"
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              disabled={loading}
              required
            />
          </label>
          <button type="submit" disabled={loading}>
            {loading ? 'Verifying...' : 'Verify OTP'}
          </button>
          <button type="button" onClick={handleResend} disabled={loading}>
            Resend OTP
          </button>
          <button
            type="button"
            onClick={() => {
              setStep('phone')
              setOtp('')
              setError(null)
              setInfo(null)
            }}
            disabled={loading}
          >
            Change number
          </button>
        </form>
      )}

      {info && <p>{info}</p>}
      {error && <p role="alert">{error}</p>}
    </main>
  )
}
