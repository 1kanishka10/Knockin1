/**
 * Vercel Serverless Function placeholder: POST /api/parse-voice
 *
 * Security rule: GEMINI_API_KEY is server-side only and must ONLY be read here
 * via process.env.GEMINI_API_KEY. Never import or expose it in frontend code.
 */

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  // Referenced here only so the contract boundary is explicit (no live API call yet).
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY)

  const { transcript = '', language = 'hi-IN' } = req.body || {}

  // TODO: Replace stub with real Gemini API parsing when implementing logic phase.
  return res.status(200).json({
    stub: true,
    configured: hasGeminiKey,
    transcript,
    language,
    parsed: {
      visitorName: 'Ramesh Kumar',
      purpose: 'Delivery',
      company: 'Swiggy',
      vehicleNumber: 'MH 12 AB 4821',
      visitType: 'houses',
      houses: [
        { block: 'A', flat: '302' },
        { block: 'B', flat: '104' },
      ],
      confidence: 0.91,
    },
  })
}
