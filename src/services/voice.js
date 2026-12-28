/**
 * Parse a guard's voice transcript into structured gate-entry fields.
 *
 * Security rule: Real implementation MUST POST to the serverless endpoint
 * `/api/parse-voice`, which reads GEMINI_API_KEY exclusively on the server.
 * Frontend code must never hold or call Gemini directly.
 *
 * @param {Object} input
 * @param {string} input.transcript - Raw speech-to-text transcript (e.g. Hindi/English/Hinglish).
 * @param {string} [input.language='hi-IN'] - BCP-47 language tag.
 * @param {string} [input.societyId] - Society context for flat/house resolution.
 * @returns {Promise<{
 *   rawTranscript: string,
 *   language: string,
 *   visitorName: string,
 *   visitorPhone: string | null,
 *   purpose: string,
 *   company: string | null,
 *   vehicleNumber: string | null,
 *   visitType: 'houses' | 'general',
 *   houses: Array<{ block: string, flat: string }>,
 *   confidence: number
 * }>}
 */
export async function parseVoice({ transcript, language = 'hi-IN' }) {
  return {
    rawTranscript: transcript || 'Swiggy se Ramesh, A-302 aur B-104 ke liye delivery',
    language,
    visitorName: 'Ramesh Kumar',
    visitorPhone: '+919700112233',
    purpose: 'Delivery',
    company: 'Swiggy',
    vehicleNumber: 'MH 12 AB 4821',
    visitType: 'houses',
    houses: [
      { block: 'A', flat: '302' },
      { block: 'B', flat: '104' },
    ],
    confidence: 0.91,
  }
}
