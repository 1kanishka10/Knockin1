import crypto from 'node:crypto'
import { sendOtpSms } from './_lib/sms.js'

/**
 * Vercel Serverless Function: POST /api/sms-hook
 *
 * Supabase Auth "Send SMS Hook" endpoint for real Login / Sign Up OTP delivery.
 * Configure in Supabase Dashboard:
 *   Authentication → Hooks → Send SMS Hook (HTTPS)
 *   URL:    https://<your-domain>/api/sms-hook
 *   Secret: Copy into SEND_SMS_HOOK_SECRET env var on Vercel (format: v1,whsec_...)
 *
 * Security:
 * - Verifies the Standard Webhooks HMAC-SHA256 signature (`webhook-id`,
 *   `webhook-timestamp`, `webhook-signature`) and rejects timestamps older than 5 min.
 * - Uses shared api/_lib/sms.js so switching between TextBee / 2Factor / Fast2SMS / Twilio
 *   requires zero code changes.
 */

const MAX_TIMESTAMP_DRIFT_SECONDS = 300

function getRawBody(req) {
  if (typeof req.rawBody === 'string') return req.rawBody
  if (Buffer.isBuffer(req.rawBody)) return req.rawBody.toString('utf8')
  if (typeof req.body === 'string') return req.body
  return JSON.stringify(req.body || {})
}

function getHeader(req, name) {
  const lower = name.toLowerCase()
  const headers = req.headers || {}
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) {
      const value = headers[key]
      return Array.isArray(value) ? value[0] : value
    }
  }
  return ''
}

function verifyStandardWebhookSignature(req, rawBody, hookSecret) {
  // Supabase format: "v1,whsec_<base64>" or "whsec_<base64>"
  const stripped = String(hookSecret || '')
    .trim()
    .replace(/^v1,/, '')
    .replace(/^whsec_/, '')

  if (!stripped) return false

  const msgId = getHeader(req, 'webhook-id')
  const msgTimestamp = getHeader(req, 'webhook-timestamp')
  const msgSignature = getHeader(req, 'webhook-signature')

  if (!msgId || !msgTimestamp || !msgSignature) return false

  const timestampSec = Number(msgTimestamp)
  if (!Number.isFinite(timestampSec)) return false

  const nowSec = Math.floor(Date.now() / 1000)
  if (Math.abs(nowSec - timestampSec) > MAX_TIMESTAMP_DRIFT_SECONDS) {
    return false
  }

  let secretBytes
  try {
    secretBytes = Buffer.from(stripped, 'base64')
  } catch {
    return false
  }

  const signedContent = `${msgId}.${msgTimestamp}.${rawBody}`
  const expected = crypto
    .createHmac('sha256', secretBytes)
    .update(signedContent, 'utf8')
    .digest('base64')
  const expectedBuf = Buffer.from(expected, 'utf8')

  const candidates = String(msgSignature)
    .trim()
    .split(/\s+/)
    .map((part) => part.split(','))
    .filter(([version, sig]) => version === 'v1' && sig)
    .map(([, sig]) => sig)

  for (const sig of candidates) {
    const sigBuf = Buffer.from(sig, 'utf8')
    if (sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return true
    }
  }
  return false
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader?.('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed.' })
  }

  const hookSecret = process.env.SEND_SMS_HOOK_SECRET
  if (!hookSecret) {
    return res.status(500).json({
      error: {
        http_code: 500,
        message: 'SEND_SMS_HOOK_SECRET is not configured on the server.',
      },
    })
  }

  const rawBody = getRawBody(req)
  if (!verifyStandardWebhookSignature(req, rawBody, hookSecret)) {
    return res.status(401).json({
      error: {
        http_code: 401,
        message: 'Invalid webhook signature.',
      },
    })
  }

  let payload
  try {
    payload = typeof req.body === 'object' && req.body !== null ? req.body : JSON.parse(rawBody)
  } catch {
    return res.status(400).json({
      error: {
        http_code: 400,
        message: 'Invalid JSON payload.',
      },
    })
  }

  const phone = payload?.user?.phone
  const otp = payload?.sms?.otp

  if (!phone || !otp) {
    return res.status(400).json({
      error: {
        http_code: 400,
        message: 'Missing user.phone or sms.otp in hook payload.',
      },
    })
  }

  try {
    await sendOtpSms({ phone, otp, purpose: 'login' })
    return res.status(200).json({})
  } catch (err) {
    console.error('[sms-hook] failed to send OTP:', err)
    return res.status(500).json({
      error: {
        http_code: 500,
        message: err?.message || 'Failed to send SMS OTP.',
      },
    })
  }
}
