import { MOCK_JOIN_REQUESTS, MOCK_SOCIETY } from './mockData.js'

/**
 * Create a new housing society and assign the caller as its secretary.
 *
 * @param {Object} input
 * @param {string} input.name - Society display name.
 * @param {string} input.address - Street address and city.
 * @param {number} [input.totalFlats] - Optional total unit count.
 * @param {string} [input.secretaryFlat] - Optional flat label for the creating secretary.
 * @returns {Promise<{
 *   society: {
 *     id: string,
 *     name: string,
 *     code: string,
 *     address: string,
 *     totalFlats: number,
 *     createdAt: string
 *   },
 *   membershipRole: 'secretary',
 *   membershipStatus: 'approved'
 * }>}
 */
export async function createSociety({ name, address, totalFlats = 48 }) {
  return {
    society: {
      id: `soc_${Date.now()}`,
      name: name || MOCK_SOCIETY.name,
      code: MOCK_SOCIETY.code,
      address: address || MOCK_SOCIETY.address,
      totalFlats,
      createdAt: new Date().toISOString(),
    },
    membershipRole: 'secretary',
    membershipStatus: 'approved',
  }
}

/**
 * Request to join an existing society as a resident or guard.
 *
 * @param {Object} input
 * @param {string} input.societyCode - Invite/join code (e.g. "SHANTI24").
 * @param {'resident' | 'guard'} input.role - Requested role.
 * @param {string} [input.block] - Building/wing code (required for residents).
 * @param {string} [input.flat] - Flat/house number (required for residents).
 * @param {string} [input.name] - Applicant display name.
 * @returns {Promise<{
 *   requestId: string,
 *   societyId: string,
 *   societyName: string,
 *   role: 'resident' | 'guard',
 *   status: 'pending',
 *   requestedAt: string
 * }>}
 */
export async function joinSociety({ societyCode, role, name = 'New Member' }) {
  return {
    requestId: `jr_${Date.now()}`,
    societyId: MOCK_SOCIETY.id,
    societyName: societyCode ? `${MOCK_SOCIETY.name} (${societyCode})` : MOCK_SOCIETY.name,
    role,
    applicantName: name,
    status: 'pending',
    requestedAt: new Date().toISOString(),
  }
}

/**
 * List join requests for the secretary's society.
 *
 * @param {Object} [input]
 * @param {string} [input.societyId] - Society identifier.
 * @param {'pending' | 'approved' | 'rejected' | 'all'} [input.status='pending'] - Filter status.
 * @returns {Promise<{
 *   requests: Array<{
 *     id: string,
 *     userId: string,
 *     name: string,
 *     phone: string,
 *     requestedRole: 'resident' | 'guard',
 *     block: string | null,
 *     flat: string | null,
 *     status: 'pending' | 'approved' | 'rejected',
 *     requestedAt: string
 *   }>
 * }>}
 */
export async function listJoinRequests({ status = 'pending' } = {}) {
  const requests =
    status === 'all'
      ? MOCK_JOIN_REQUESTS
      : MOCK_JOIN_REQUESTS.filter((item) => item.status === status)

  return {
    requests: requests.map((item) => ({ ...item })),
  }
}

/**
 * Approve or reject a member's society join request.
 *
 * @param {Object} input
 * @param {string} input.requestId - Join request identifier.
 * @param {'approve' | 'reject'} input.decision - Secretary decision.
 * @param {string} [input.note] - Optional reason or welcome note.
 * @returns {Promise<{
 *   requestId: string,
 *   status: 'approved' | 'rejected',
 *   respondedAt: string,
 *   note: string | null
 * }>}
 */
export async function respondToJoin({ requestId, decision, note = null }) {
  return {
    requestId,
    status: decision === 'approve' ? 'approved' : 'rejected',
    respondedAt: new Date().toISOString(),
    note,
  }
}

/**
 * Assign a guard to a gate shift.
 *
 * @param {Object} input
 * @param {string} input.guardUserId - Guard user ID.
 * @param {string} input.gateName - Gate identifier, e.g. "Main Gate".
 * @param {string} input.shiftStart - ISO timestamp or HH:mm string, e.g. "2026-12-28T08:00:00.000Z".
 * @param {string} input.shiftEnd - ISO timestamp or HH:mm string, e.g. "2026-12-28T20:00:00.000Z".
 * @param {boolean} [input.isActive=true] - Whether the shift is currently active.
 * @returns {Promise<{
 *   shift: {
 *     id: string,
 *     guardUserId: string,
 *     guardName: string,
 *     gateName: string,
 *     shiftStart: string,
 *     shiftEnd: string,
 *     isActive: boolean,
 *     assignedAt: string
 *   }
 * }>}
 */
export async function assignGuard({
  guardUserId,
  gateName = 'Main Gate',
  shiftStart,
  shiftEnd,
  isActive = true,
}) {
  return {
    shift: {
      id: `shift_${Date.now()}`,
      guardUserId,
      guardName: 'Vikram Singh',
      gateName,
      shiftStart: shiftStart || '2026-12-28T08:00:00.000Z',
      shiftEnd: shiftEnd || '2026-12-28T20:00:00.000Z',
      isActive,
      assignedAt: new Date().toISOString(),
    },
  }
}
