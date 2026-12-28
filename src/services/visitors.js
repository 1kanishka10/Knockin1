import { MOCK_VISITORS } from './mockData.js'
import { supabase } from './supabaseClient.js'

function requireSupabase() {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local.',
    )
  }
  return supabase
}

function makeUniqueId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return Math.random().toString(36).slice(2, 12)
}

function formatVisitorError(error, fallback) {
  const message = error?.message || ''
  if (message.toLowerCase().includes('occupation')) {
    return 'Database column "occupation" is missing. Run supabase/003_voice.sql in Supabase first.'
  }
  return message || fallback
}

function mapVisitorRow(row) {
  return {
    id: row.id,
    societyId: row.society_id,
    name: row.name,
    phone: row.phone,
    occupation: row.occupation ?? null,
    purpose: row.purpose,
    company: row.company ?? null,
    vehicleNumber: row.vehicle_number ?? null,
    photoUrl: row.photo_url ?? null,
    isFrequent: Boolean(row.is_frequent),
    otpVerified: Boolean(row.otp_verified),
    otpVerifiedAt: row.otp_verified_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

const VISITOR_SELECT =
  'id, society_id, name, phone, occupation, purpose, company, vehicle_number, photo_url, is_frequent, otp_verified, otp_verified_at, created_at, updated_at'

/**
 * Look up existing visitors by name, phone, or vehicle number. (Dummy until Part 5.)
 *
 * @param {Object} input
 * @param {string} input.query - Search text (phone digits, name fragment, or vehicle plate).
 * @returns {Promise<{
 *   visitors: Array<import('./mockData.js').Visitor>
 * }>}
 */
export async function findVisitor({ query = '' } = {}) {
  const normalized = query.trim().toLowerCase()
  const matches = normalized
    ? MOCK_VISITORS.filter(
        (v) =>
          v.name.toLowerCase().includes(normalized) ||
          v.phone.toLowerCase().includes(normalized) ||
          (v.vehicleNumber && v.vehicleNumber.toLowerCase().includes(normalized)),
      )
    : MOCK_VISITORS

  return {
    visitors: matches.map((v) => ({ ...v })),
  }
}

/**
 * Upload a live visitor photo to the private 'photos' bucket under
 * visitors/<societyId>/ without overwriting any existing object (upsert: false).
 *
 * @param {Object} input
 * @param {string} input.societyId - Society identifier.
 * @param {Blob | File} input.file - Captured JPEG/PNG image from the live camera.
 * @returns {Promise<{ path: string }>}
 */
export async function uploadVisitorPhoto({ societyId, file }) {
  const client = requireSupabase()

  if (!societyId) {
    throw new Error('Society ID is required to upload a visitor photo.')
  }
  if (!file) {
    throw new Error('Capture a live photo of the visitor first.')
  }

  const contentType = file.type || 'image/jpeg'
  const extension = contentType === 'image/png' ? 'png' : 'jpg'
  const path = `visitors/${societyId}/visitor-${Date.now()}-${makeUniqueId()}.${extension}`

  const { error } = await client.storage.from('photos').upload(path, file, {
    contentType,
    upsert: false,
  })

  if (error) {
    throw new Error(error.message || 'Could not upload visitor photo.')
  }

  return { path }
}

/**
 * Create or update a visitor profile in Supabase public.visitors (live).
 * Never invents missing values and never writes otp_verified columns directly.
 *
 * @param {Object} input
 * @param {string} [input.id] - Existing visitor ID when updating; omit to create.
 * @param {string} input.societyId - Society ID (required when creating).
 * @param {string} input.name - Visitor full name (Roman script).
 * @param {string} input.phone - Visitor phone number.
 * @param {string | null} [input.occupation=null] - Visitor occupation/role (Roman script).
 * @param {string | null} [input.purpose=null] - Optional visit purpose (falls back to occupation if provided).
 * @param {string | null} [input.company=null] - Organization or delivery platform.
 * @param {string | null} [input.vehicleNumber=null] - Vehicle registration number.
 * @param {string | null} [input.photoUrl=null] - Storage path under visitors/<societyId>/.
 * @param {boolean} [input.isFrequent=false] - Whether this visitor is a saved frequent visitor.
 * @returns {Promise<{
 *   visitor: {
 *     id: string,
 *     societyId: string,
 *     name: string,
 *     phone: string,
 *     occupation: string | null,
 *     purpose: string,
 *     company: string | null,
 *     vehicleNumber: string | null,
 *     photoUrl: string | null,
 *     isFrequent: boolean,
 *     otpVerified: boolean,
 *     otpVerifiedAt: string | null,
 *     createdAt: string,
 *     updatedAt: string
 *   }
 * }>}
 */
export async function saveVisitor({
  id = null,
  societyId,
  name,
  phone,
  occupation = null,
  purpose = null,
  company = null,
  vehicleNumber = null,
  photoUrl = null,
  isFrequent = false,
}) {
  const client = requireSupabase()

  const cleanName = String(name || '').trim()
  const cleanPhone = String(phone || '').trim()
  const cleanOccupation = occupation ? String(occupation).trim() : null
  const cleanPurpose = purpose ? String(purpose).trim() : cleanOccupation
  const cleanCompany = company ? String(company).trim() : null
  const cleanVehicle = vehicleNumber ? String(vehicleNumber).trim() : null
  const cleanPhotoUrl = photoUrl ? String(photoUrl).trim() : null

  if (!cleanName) throw new Error('Enter the visitor name before saving.')
  if (!cleanPhone) throw new Error('Enter the visitor phone number before saving.')

  if (id) {
    const updatePayload = {
      name: cleanName,
      phone: cleanPhone,
      occupation: cleanOccupation,
      company: cleanCompany,
      vehicle_number: cleanVehicle,
      photo_url: cleanPhotoUrl,
      is_frequent: Boolean(isFrequent),
      updated_at: new Date().toISOString(),
    }
    if (cleanPurpose) {
      updatePayload.purpose = cleanPurpose
    }

    const { data, error } = await client
      .from('visitors')
      .update(updatePayload)
      .eq('id', id)
      .select(VISITOR_SELECT)
      .single()

    if (error) {
      throw new Error(formatVisitorError(error, 'Could not update visitor profile.'))
    }

    return { visitor: mapVisitorRow(data) }
  }

  if (!societyId) {
    throw new Error('Society ID is required to save a visitor.')
  }
  const expectedPrefix = `visitors/${societyId}/`
  if (!cleanPhotoUrl || !cleanPhotoUrl.startsWith(expectedPrefix)) {
    throw new Error('Capture and upload a live visitor photo before saving.')
  }

  const { data: authData, error: authError } = await client.auth.getUser()
  if (authError || !authData?.user) {
    throw new Error('You must be signed in as an on-shift guard to save a visitor.')
  }

  const insertPayload = {
    society_id: societyId,
    name: cleanName,
    phone: cleanPhone,
    occupation: cleanOccupation,
    company: cleanCompany,
    vehicle_number: cleanVehicle,
    photo_url: cleanPhotoUrl,
    is_frequent: Boolean(isFrequent),
    created_by: authData.user.id,
  }
  if (cleanPurpose) {
    insertPayload.purpose = cleanPurpose
  }

  const { data, error } = await client
    .from('visitors')
    .insert(insertPayload)
    .select(VISITOR_SELECT)
    .single()

  if (error) {
    throw new Error(formatVisitorError(error, 'Could not save visitor profile.'))
  }

  return { visitor: mapVisitorRow(data) }
}

/**
 * Mark a saved visitor as OTP-verified via the mark_visitor_otp_verified RPC.
 * Restricted by the database to the guard currently on shift.
 *
 * @param {Object} input
 * @param {string} input.visitorId - Saved visitor ID.
 * @returns {Promise<{
 *   visitorId: string,
 *   otpVerified: boolean,
 *   otpVerifiedAt: string | null
 * }>}
 */
export async function markVisitorOtpVerified({ visitorId }) {
  const client = requireSupabase()
  if (!visitorId) {
    throw new Error('Visitor ID is required to verify OTP.')
  }

  const { data, error } = await client.rpc('mark_visitor_otp_verified', {
    p_visitor_id: visitorId,
  })

  if (error) {
    throw new Error(error.message || 'Could not mark visitor OTP as verified.')
  }

  return {
    visitorId: data?.visitorId || visitorId,
    otpVerified: Boolean(data?.otpVerified),
    otpVerifiedAt: data?.otpVerifiedAt || null,
  }
}

/**
 * Remove a saved visitor profile. (Dummy until Part 5.)
 *
 * @param {Object} input
 * @param {string} input.visitorId - Visitor identifier to delete.
 * @returns {Promise<{
 *   removed: boolean,
 *   visitorId: string
 * }>}
 */
export async function removeVisitor({ visitorId }) {
  return {
    removed: true,
    visitorId,
  }
}
