import { MOCK_VISITORS } from './mockData.js'

/**
 * Look up existing visitors by name, phone, or vehicle number.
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
 * Create or update a visitor profile.
 *
 * @param {Object} input
 * @param {string} [input.id] - Existing visitor ID when updating; omit to create.
 * @param {string} input.name - Visitor full name.
 * @param {string} input.phone - Visitor phone number.
 * @param {string} input.purpose - Default visit purpose, e.g. "Delivery", "Guest", "Service".
 * @param {string | null} [input.company=null] - Organization or delivery platform.
 * @param {string | null} [input.vehicleNumber=null] - Vehicle registration number.
 * @param {string | null} [input.photoUrl=null] - Optional profile photo URL.
 * @param {boolean} [input.isFrequent=false] - Whether this visitor is a saved frequent visitor.
 * @returns {Promise<{
 *   visitor: import('./mockData.js').Visitor
 * }>}
 */
export async function saveVisitor({
  id,
  name,
  phone,
  purpose = 'Guest',
  company = null,
  vehicleNumber = null,
  photoUrl = null,
  isFrequent = false,
}) {
  return {
    visitor: {
      id: id || `vis_${Date.now()}`,
      name: name || 'Unknown Visitor',
      phone: phone || '',
      purpose,
      company,
      vehicleNumber,
      photoUrl,
      isFrequent,
      updatedAt: new Date().toISOString(),
    },
  }
}

/**
 * Remove a saved visitor profile.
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
