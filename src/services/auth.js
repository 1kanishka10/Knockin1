import { MOCK_USERS_BY_ROLE, getStoredDemoRole } from './mockData.js'

export const DEMO_OTP_CODE = '123456'

/**
 * Send a one-time passcode to the user's phone number.
 *
 * @param {Object} input
 * @param {string} input.phone - E.164 phone number, e.g. "+919820077889".
 * @returns {Promise<{
 *   sent: boolean,
 *   phone: string,
 *   expiresInSeconds: number,
 *   demoOtpHint: string
 * }>}
 */
export async function sendOtp({ phone }) {
  return {
    sent: true,
    phone,
    expiresInSeconds: 300,
    demoOtpHint: DEMO_OTP_CODE,
  }
}

/**
 * Verify a phone OTP code. In placeholder mode, only demo code "123456" succeeds.
 *
 * @param {Object} input
 * @param {string} input.phone - E.164 phone number.
 * @param {string} input.code - 6-digit OTP code (demo code: "123456").
 * @returns {Promise<{
 *   verified: boolean,
 *   token: string | null,
 *   user: import('./mockData.js').UserProfile | null,
 *   error: string | null
 * }>}
 */
export async function verifyOtp({ phone, code }) {
  if (code !== DEMO_OTP_CODE) {
    return {
      verified: false,
      token: null,
      user: null,
      error: `Invalid OTP. Use demo code ${DEMO_OTP_CODE}.`,
    }
  }

  const role = getStoredDemoRole()
  return {
    verified: true,
    token: 'demo_jwt_token_gatevaani',
    user: {
      ...MOCK_USERS_BY_ROLE[role],
      phone,
    },
    error: null,
  }
}

/**
 * Fetch the currently authenticated user profile.
 *
 * @returns {Promise<{
 *   user: import('./mockData.js').UserProfile | null
 * }>}
 */
export async function getCurrentUser() {
  const role = getStoredDemoRole()
  return {
    user: { ...MOCK_USERS_BY_ROLE[role] },
  }
}
