import crypto from 'node:crypto'
import { getAdminSupabaseClient, getBearerToken, verifyOnShiftGuard } from './_lib/guardAuth.js'
import { normalizeIndianE164 } from './_lib/sms.js'

/**
 * Vercel Serverless Function: POST /api/verify-visitor-otp
 *
 * Accepts:
 *   - { visitorId, code }                  (existing visitor profile)
 *   - { societyId, phone, code, visitorId? } (new visitor — marks otp_verified if visitorId provided)
 *
 * Security:
 * - Only a signed-in, approved guard currently on shift may verify visitor OTP.
 * - Compares HMAC-SHA256 hash using crypto.timingSafeEqual.
 * - Enforces expiry (5 min) and attempt cap (max 5 tries).
 * - Updates public.visitors.otp_verified = true via service_role only after real verification.
 */

function hashOtp({ otp, phone, societyId }) {
  const secret = process.env.OTP_HASH_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
  return crypto
    .createHmac('sha256', secret)
    .update(`${societyId}:${phone}:${otp}`, 'utf8')
    .digest('hex')
}

function hashesMatch(a, b) {
  const aBuf = Buffer.from(String(a || ''), 'utf8')
  const bBuf = Buffer.from(String(b || ''), 'utf8')
  if (aBuf.length === 0 || aBuf.length !== bBuf.length) return false
  return crypto.timingSafeEqual(aBuf, bBuf)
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
  const cleanCode = String(body.code || '').replace(/\D/g, '')
  let societyId = body.societyId ? String(body.societyId).trim() : null
  let rawPhone = body.phone ? String(body.phone).trim() : null

  if (!/^\d{6}$/.test(cleanCode)) {
    return res.status(400).json({ error: 'Enter the 6-digit OTP code.' })
  }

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
    if (societyId && societyId !== visitor.society_id) {
      return res.status(400).json({ error: 'Visitor does not belong to the specified society.' })
    }
    const visitorPhone = normalizeIndianE164(visitor.phone)
    if (rawPhone && normalizeIndianE164(rawPhone) !== visitorPhone) {
      return res.status(400).json({ error: 'Phone number does not match this visitor profile.' })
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

  const { data: otpRow, error: otpLookupError } = await admin
    .from('visitor_otps')
    .select('id, otp_hash, expires_at, attempts, max_attempts, consumed_at')
    .eq('society_id', societyId)
    .eq('phone', phone)
    .is('consumed_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (otpLookupError) {
    console.error('[verify-visitor-otp] lookup error:', otpLookupError)
    return res.status(500).json({ error: 'Could not verify visitor OTP.' })
  }

  if (!otpRow) {
    return res.status(400).json({ error: 'No active OTP found. Tap Send OTP first.' })
  }

  if (new Date(otpRow.expires_at).getTime() <= Date.now()) {
    return res.status(400).json({ error: 'OTP has expired. Tap Resend OTP to get a new code.' })
  }

  const attempts = Number(otpRow.attempts || 0)
  const maxAttempts = Number(otpRow.max_attempts || 5)
  if (attempts >= maxAttempts) {
    return res.status(429).json({
      error: 'Too many incorrect attempts. Tap Resend OTP to get a new code.',
    })
  }

  const candidateHash = hashOtp({ otp: cleanCode, phone, societyId })
  if (!hashesMatch(candidateHash, otpRow.otp_hash)) {
    const nextAttempts = attempts + 1
    await admin
      .from('visitor_otps')
      .update({ attempts: nextAttempts })
      .eq('id', otpRow.id)

    const remaining = Math.max(0, maxAttempts - nextAttempts)
    return res.status(400).json({
      error:
        remaining > 0
          ? `Incorrect OTP. ${remaining} attempt(s) left.`
          : 'Too many incorrect attempts. Tap Resend OTP to get a new code.',
    })
  }

  const nowIso = new Date().toISOString()

  await admin
    .from('visitor_otps')
    .update({
      consumed_at: nowIso,
      visitor_id: visitorId || null,
    })
    .eq('id', otpRow.id)

  let verifiedAt = nowIso
  if (visitorId) {
    const { data: updatedVisitor, error: updateVisitorError } = await admin
      .from('visitors')
      .update({
        otp_verified: true,
        otp_verified_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', visitorId)
      .eq('society_id', societyId)
      .select('id, otp_verified, otp_verified_at')
      .single()

    if (updateVisitorError) {
      console.error('[verify-visitor-otp] visitor update error:', updateVisitorError)
      return res.status(500).json({ error: 'OTP verified, but could not update visitor status.' })
    }
    verifiedAt = updatedVisitor?.otp_verified_at || nowIso
  }

  return res.status(200).json({
    verified: true,
    visitorId: visitorId || null,
    otpVerified: true,
    otpVerifiedAt: verifiedAt,
  })
}
