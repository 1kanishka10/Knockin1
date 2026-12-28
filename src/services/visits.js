import { MOCK_SOCIETY, MOCK_VISITS } from './mockData.js'

/**
 * Create a new gate visit.
 * Supports multi-house visits (each house tracks its own approval status) OR
 * a "general" visit with no associated houses (houses is always []).
 *
 * @param {Object} input
 * @param {string} [input.societyId] - Society ID.
 * @param {string} [input.visitorId] - Existing visitor ID (if matched).
 * @param {string} input.visitorName - Visitor name.
 * @param {string} [input.visitorPhone=''] - Visitor phone.
 * @param {string} input.purpose - Visit purpose, e.g. "Delivery" or "Water Tanker".
 * @param {string | null} [input.company=null] - Organization or app name.
 * @param {string | null} [input.vehicleNumber=null] - Optional vehicle plate.
 * @param {'houses' | 'general'} [input.visitType='houses'] - Use 'general' for visits with no target houses.
 * @param {Array<{ houseId?: string, block: string, flat: string }>} [input.houses=[]] - Ignored (empty) when visitType is 'general'.
 * @param {string | null} [input.rawTranscript=null] - Original guard voice transcript.
 * @returns {Promise<{
 *   visit: import('./mockData.js').Visit
 * }>}
 */
export async function createVisit({
  societyId = MOCK_SOCIETY.id,
  visitorId = `vis_${Date.now()}`,
  visitorName,
  visitorPhone = '',
  purpose,
  company = null,
  vehicleNumber = null,
  visitType = 'houses',
  houses = [],
  rawTranscript = null,
}) {
  const isGeneral = visitType === 'general' || houses.length === 0

  return {
    visit: {
      id: `visit_${Date.now()}`,
      societyId,
      visitorId,
      visitorName: visitorName || 'Guest Visitor',
      visitorPhone,
      purpose: purpose || 'Visit',
      company,
      vehicleNumber,
      visitType: isGeneral ? 'general' : 'houses',
      houses: isGeneral
        ? []
        : houses.map((h) => ({
            houseId: h.houseId || `h_${h.block.toLowerCase()}_${h.flat}`,
            block: h.block,
            flat: h.flat,
            status: 'pending',
            respondedBy: null,
            respondedAt: null,
            note: null,
          })),
      gateStatus: 'waiting',
      createdByGuardId: 'usr_grd_001',
      createdAt: new Date().toISOString(),
      inAt: null,
      outAt: null,
      rawTranscript,
    },
  }
}

/**
 * Record a single house's approval or rejection for a visit.
 * Each house on a multi-house visit maintains its own independent status.
 *
 * @param {Object} input
 * @param {string} input.visitId - Visit identifier.
 * @param {string} input.houseId - House identifier belonging to the visit.
 * @param {'approved' | 'rejected'} input.status - Approval decision for this house.
 * @param {string | null} [input.note=null] - Optional resident instruction.
 * @returns {Promise<{
 *   visitId: string,
 *   house: import('./mockData.js').VisitHouse
 * }>}
 */
export async function respondToVisit({ visitId, houseId, status, note = null }) {
  return {
    visitId,
    house: {
      houseId,
      block: 'A',
      flat: '302',
      status,
      respondedBy: 'usr_res_001',
      respondedAt: new Date().toISOString(),
      note,
    },
  }
}

/**
 * Mark a visitor as entered at the gate.
 *
 * @param {Object} input
 * @param {string} input.visitId - Visit identifier.
 * @returns {Promise<{
 *   visitId: string,
 *   gateStatus: 'in',
 *   inAt: string
 * }>}
 */
export async function markIn({ visitId }) {
  return {
    visitId,
    gateStatus: 'in',
    inAt: new Date().toISOString(),
  }
}

/**
 * Mark a visitor as exited at the gate.
 *
 * @param {Object} input
 * @param {string} input.visitId - Visit identifier.
 * @returns {Promise<{
 *   visitId: string,
 *   gateStatus: 'out',
 *   outAt: string
 * }>}
 */
export async function markOut({ visitId }) {
  return {
    visitId,
    gateStatus: 'out',
    outAt: new Date().toISOString(),
  }
}

/**
 * List visits for a society, optionally filtered by house, type, or gate status.
 *
 * @param {Object} [input]
 * @param {string} [input.societyId] - Society identifier.
 * @param {string} [input.houseId] - Filter to visits targeting a specific house.
 * @param {'houses' | 'general'} [input.visitType] - Filter by visit type.
 * @param {'waiting' | 'in' | 'out'} [input.gateStatus] - Filter by physical gate status.
 * @returns {Promise<{
 *   visits: Array<import('./mockData.js').Visit>
 * }>}
 */
export async function listVisits({ houseId, visitType, gateStatus } = {}) {
  const visits = MOCK_VISITS.filter((visit) => {
    if (visitType && visit.visitType !== visitType) return false
    if (gateStatus && visit.gateStatus !== gateStatus) return false
    if (houseId && !visit.houses.some((h) => h.houseId === houseId)) return false
    return true
  })

  return {
    visits: visits.map((v) => ({
      ...v,
      houses: v.houses.map((h) => ({ ...h })),
    })),
  }
}

/**
 * Subscribe to real-time status updates for a single visit.
 * Returns a handle with an unsubscribe function.
 *
 * @param {Object} input
 * @param {string} input.visitId - Visit identifier to observe.
 * @param {(visit: import('./mockData.js').Visit) => void} [input.onUpdate] - Callback fired when the visit changes.
 * @returns {Promise<{
 *   visitId: string,
 *   channel: string,
 *   unsubscribe: () => void
 * }>}
 */
export async function subscribeToVisit({ visitId, onUpdate }) {
  const matched = MOCK_VISITS.find((v) => v.id === visitId) || MOCK_VISITS[0]
  if (typeof onUpdate === 'function' && matched) {
    onUpdate({
      ...matched,
      houses: matched.houses.map((h) => ({ ...h })),
    })
  }

  return {
    visitId,
    channel: `visit:${visitId}`,
    unsubscribe: () => {},
  }
}
