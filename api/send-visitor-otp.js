import crypto from 'node:crypto'
import { getAdminSupabaseClient, getBearerToken, verifyOnShiftGuard } from './_lib/guardAuth.js'
import { maskPhone, normalizeIndianE164, sendOtpSms } from './_lib/sms.js'

/**
 * Vercel Serverless Function: POST /api/send-visitor-otp
 *
 * Accepts either:
 *   - { visitorId }              (for existing saved visitor profiles)
 *   - { societyId, phone }       (for new visitors before saving profile)
 *
 * Security:
 * - Only a signed-in, approved guard currently on shift may send a visitor OTP.
 * - Generates a CSPRNG 6-digit OTP, stores ONLY its SHA-256 hash in `public.visitor_otps`
 *   (5-minute expiry, 30-second resend cooldown), and NEVER returns the raw OTP.
 */

const OTP_TTL_SECONDS = 5 * 60
const RESEND_COOLDOWN_SECONDS = 30

function hashOtp({ otp, phone, societyId }) {
  const secret = process.env.OTP_HASH_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
  return crypto
    .createHmac('sha256', secret)
    .update(`${societyId}:${phone}:${otp}`, 'utf8')
    .digest('hex')
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader?.('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed.' })
  }

  const token = getBearerToken(req)
  if (!token) {
    return res.status(401).json({ error: 'Authentication required.' })
  }

  const admin = getAdminSupabaseClient()
  if (!admin) {
    return res.status(500).json({
      error: 'OTP server is missing SUPABASE_SERVICE_ROLE_KEY or Supabase URL.',
    })
  }

  const body = req.body || {}
  const visitorId = body.visitorId ? String(body.visitorId).trim() : null
  let societyId = body.societyId ? String(body.societyId).trim() : null
  let rawPhone = body.phone ? String(body.phone).trim() : null

  if (visitorId) {
    const { data: visitor, error: visitorError } = await admin
      .from('visitors')
      .select('id, society_id, phone')
      .eq('id', visitorId)
      .maybeSingle()

    if (visitorError) {
      return res.status(500).json({ error: 'Could not look up visitor profile.' })
    }
    if (!visitor) {
      return res.status(404).json({ error: 'Visitor profile not found.' })
    }
    societyId = visitor.society_id
    rawPhone = visitor.phone
  }

  const phone = normalizeIndianE164(rawPhone)
  if (!phone) {
    return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' })
  }

  const authCheck = await verifyOnShiftGuard(token, societyId)
  if (!authCheck.ok) {
    return res.status(authCheck.status).json({ error: authCheck.error })
  }

  // Enforce resend cooldown per (society_id, phone)
  const { data: latestOtp, error: latestError } = await admin
    .from('visitor_otps')
    .select('id, created_at')
    .eq('society_id', societyId)
    .eq('phone', phone)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (latestError) {
    console.error('[send-visitor-otp] lookup error:', latestError)
    return res.status(500).json({
      error:
        'Could not access visitor OTP table. Run supabase/012_visitor_otp.sql in Supabase first.',
    })
  }

  if (latestOtp?.created_at) {
    const elapsedSec = Math.floor((Date.now() - new Date(latestOtp.created_at).getTime()) / 1000)
    if (elapsedSec < RESEND_COOLDOWN_SECONDS) {
      const waitSec = RESEND_COOLDOWN_SECONDS - elapsedSec
      return res.status(429).json({
        error: `Please wait ${waitSec}s before resending OTP.`,
        retryAfterSeconds: waitSec,
      })
    }
  }

  const otp = String(crypto.randomInt(100000, 1000000))
  const otpHash = hashOtp({ otp, phone, societyId })
  const expiresAt = new Date(Date.now() + OTP_TTL_SECONDS * 1000).toISOString()

  const { data: inserted, error: insertError } = await admin
    .from('visitor_otps')
    .insert({
      society_id: societyId,
      visitor_id: visitorId || null,
      phone,
      otp_hash: otpHash,
      expires_at: expiresAt,
      created_by: authCheck.user.id,
    })
    .select('id')
    .single()

  if (insertError) {
    console.error('[send-visitor-otp] insert error:', insertError)
    return res.status(500).json({ error: 'Could not store visitor OTP.' })
  }

  try {
    const sent = await sendOtpSms({ phone, otp, purpose: 'visitor' })
    return res.status(200).json({
      sent: true,
      maskedPhone: maskPhone(phone),
      expiresInSeconds: OTP_TTL_SECONDS,
      cooldownSeconds: RESEND_COOLDOWN_SECONDS,
      provider: sent.provider,
    })
  } catch (err) {
    // Clean up unsent OTP row so the guard can retry immediately
    if (inserted?.id) {
      await admin.from('visitor_otps').delete().eq('id', inserted.id)
    }
    console.error('[send-visitor-otp] SMS failed:', err)
    return res.status(502).json({
      error: err?.message || 'Failed to send OTP SMS. Check SMS provider settings.',
    })
  }
}
