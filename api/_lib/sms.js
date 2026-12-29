/**
 * Shared server-only SMS delivery helper for Vercel serverless functions.
 * Supports free/hackathon-friendly Indian SMS OTP gateways with zero extra dependencies:
 *
 *   1. textbee   — Free Android SIM gateway (no DLT needed)
 *                  Env: TEXTBEE_API_KEY, TEXTBEE_DEVICE_ID
 *   2. 2factor   — 2Factor.in free trial OTP API (no DLT wait in trial)
 *                  Env: TWOFACTOR_API_KEY (optional: TWOFACTOR_TEMPLATE_NAME)
 *   3. fast2sms  — Fast2SMS free ₹50 credit
 *                  Env: FAST2SMS_API_KEY (optional: FAST2SMS_ROUTE='otp'|'q')
 *   4. twilio    — Twilio free trial (verified numbers)
 *                  Env: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER
 *
 * Set SMS_PROVIDER explicitly, or leave unset to auto-detect the first configured provider.
 */

export function normalizeIndianE164(rawPhone) {
  const cleaned = String(rawPhone || '').replace(/[\s\-()]/g, '')
  if (/^\+91\d{10}$/.test(cleaned)) return cleaned
  if (/^91\d{10}$/.test(cleaned)) return `+${cleaned}`
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`
  return null
}

export function getTenDigitPhone(e164Phone) {
  const normalized = normalizeIndianE164(e164Phone)
  return normalized ? normalized.slice(3) : null
}

export function maskPhone(e164Phone) {
  const ten = getTenDigitPhone(e164Phone)
  if (!ten) return 'your phone'
  return `+91 ••••••${ten.slice(-4)}`
}

export function resolveSmsProvider() {
  const explicit = String(process.env.SMS_PROVIDER || '').trim().toLowerCase()
  if (explicit && explicit !== 'auto') {
    return explicit
  }
  if (process.env.TEXTBEE_API_KEY && process.env.TEXTBEE_DEVICE_ID) return 'textbee'
  if (process.env.TWOFACTOR_API_KEY) return '2factor'
  if (process.env.FAST2SMS_API_KEY) return 'fast2sms'
  if (
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_FROM_NUMBER
  ) {
    return 'twilio'
  }
  return null
}

async function sendViaTextBee({ to, message }) {
  const apiKey = process.env.TEXTBEE_API_KEY
  const deviceId = process.env.TEXTBEE_DEVICE_ID
  if (!apiKey || !deviceId) {
    throw new Error('TextBee is missing TEXTBEE_API_KEY or TEXTBEE_DEVICE_ID.')
  }

  const res = await fetch(`https://api.textbee.dev/api/v1/gateway/devices/${encodeURIComponent(deviceId)}/send-sms`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
    },
    body: JSON.stringify({
      recipients: [to],
      message,
    }),
  })

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`TextBee SMS error (${res.status}): ${body.slice(0, 180)}`)
  }
  return { provider: 'textbee' }
}

async function sendViaTwoFactor({ to, otp }) {
  const apiKey = process.env.TWOFACTOR_API_KEY
  if (!apiKey) {
    throw new Error('2Factor is missing TWOFACTOR_API_KEY.')
  }

  const tenDigit = getTenDigitPhone(to)
  if (!tenDigit) {
    throw new Error('2Factor requires a valid 10-digit Indian mobile number.')
  }

  const templateName = process.env.TWOFACTOR_TEMPLATE_NAME
  const base = `https://2factor.in/API/V1/${encodeURIComponent(apiKey)}/SMS/+91${tenDigit}/${encodeURIComponent(otp)}`
  const url = templateName ? `${base}/${encodeURIComponent(templateName)}` : base

  const res = await fetch(url, { method: 'GET' })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data?.Status === 'Error') {
    throw new Error(`2Factor SMS error: ${data?.Details || res.status}`)
  }
  return { provider: '2factor' }
}

async function sendViaFast2Sms({ to, otp, message }) {
  const apiKey = process.env.FAST2SMS_API_KEY
  if (!apiKey) {
    throw new Error('Fast2SMS is missing FAST2SMS_API_KEY.')
  }

  const tenDigit = getTenDigitPhone(to)
  if (!tenDigit) {
    throw new Error('Fast2SMS requires a valid 10-digit Indian mobile number.')
  }

  const route = String(process.env.FAST2SMS_ROUTE || 'otp').trim().toLowerCase()
  const payload =
    route === 'q'
      ? {
          route: 'q',
          message,
          language: 'english',
          flash: 0,
          numbers: tenDigit,
        }
      : {
          route: 'otp',
          variables_values: String(otp),
          numbers: tenDigit,
        }

  const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
    method: 'POST',
    headers: {
      authorization: apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok || data?.return === false) {
    const detail = Array.isArray(data?.message) ? data.message.join(' ') : data?.message
    throw new Error(`Fast2SMS error: ${detail || res.status}`)
  }
  return { provider: 'fast2sms' }
}

async function sendViaTwilio({ to, message }) {
  const accountSid = process.env.TWILIO_ACCOUNT_SID
  const authToken = process.env.TWILIO_AUTH_TOKEN
  const from = process.env.TWILIO_FROM_NUMBER
  if (!accountSid || !authToken || !from) {
    throw new Error(
      'Twilio is missing TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, or TWILIO_FROM_NUMBER.',
    )
  }

  const body = new URLSearchParams({ To: to, From: from, Body: message })
  const auth = Buffer.from(`${accountSid}:${authToken}`).toString('base64')
  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    },
  )

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`Twilio SMS error (${res.status}): ${errText.slice(0, 180)}`)
  }
  return { provider: 'twilio' }
}

/**
 * Send an OTP SMS using the configured provider.
 * @param {{ phone: string, otp: string, purpose?: 'login' | 'visitor' }} input
 */
export async function sendOtpSms({ phone, otp, purpose = 'login' }) {
  const to = normalizeIndianE164(phone)
  if (!to) {
    throw new Error('Enter a valid 10-digit Indian mobile number.')
  }

  const provider = resolveSmsProvider()
  if (!provider) {
    throw new Error(
      'No SMS provider is configured. Set TEXTBEE_API_KEY + TEXTBEE_DEVICE_ID (free), TWOFACTOR_API_KEY, FAST2SMS_API_KEY, or Twilio credentials.',
    )
  }

  const message =
    purpose === 'visitor'
      ? `Your Knockin gate verification OTP is ${otp}. Valid for 5 minutes. Do not share it with anyone.`
      : `Your Knockin login OTP is ${otp}. Valid for 5 minutes. Do not share it with anyone.`

  switch (provider) {
    case 'textbee':
      return sendViaTextBee({ to, message })
    case '2factor':
      return sendViaTwoFactor({ to, otp })
    case 'fast2sms':
      return sendViaFast2Sms({ to, otp, message })
    case 'twilio':
      return sendViaTwilio({ to, message })
    default:
      throw new Error(`Unsupported SMS_PROVIDER: "${provider}".`)
  }
}
