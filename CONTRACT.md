# GateVaani Foundation Contract

Voice-first society gate entry PWA (mobile-first, Android Chrome target).

This document defines the contract for every screen, route, and service function in the foundation phase. Screens must **only** call functions exported from `src/services/` and must **never** import or call Supabase or Gemini directly.

---

## Core Rules

1. **Service boundary**: All backend/realtime/AI/push access goes through `src/services/`. `src/services/supabaseClient.js` is internal to the services layer.
2. **Gemini API key security**: `GEMINI_API_KEY` has no `VITE_` prefix and is read exclusively inside serverless functions under `/api/` (stub: `api/parse-voice.js`).
3. **Visit model (multi-house vs. general)**:
   - `visitType: 'houses'`: targets one or more houses in `houses[]`, each with its own independent `status` (`'pending' | 'approved' | 'rejected'`), `respondedBy`, `respondedAt`, and `note`.
   - `visitType: 'general'`: society-wide/common-area entry (e.g. water tanker, maintenance) with `houses: []`.
   - Physical gate state (`gateStatus: 'waiting' | 'in' | 'out'`) is tracked separately via `markIn` / `markOut`.
4. **Role switcher**: `src/components/RoleSwitcher.jsx` switches between `secretary`, `guard`, and `resident`. Visible in local dev (`import.meta.env.DEV`) and on deployed builds **only** when `VITE_SHOW_ROLE_SWITCHER=true`.
5. **PWA strategy**: `vite-plugin-pwa` with `strategies: 'injectManifest'` using custom service worker `src/sw.js` (precaching + `push` / `notificationclick` stubs for future Web Push).
6. **Vercel routing**: `vercel.json` rewrites non-`/api` routes to `/index.html` so React Router deep links work on refresh without breaking `/api/*`.

---

## Screens & Routes

| Screen Component | File | Route(s) | Purpose (Foundation) |
| --- | --- | --- | --- |
| `Splash` | `src/screens/Splash.jsx` | `/` | Placeholder entry screen with links to onboarding and role homes. |
| `CreateOrJoin` | `src/screens/CreateOrJoin.jsx` | `/create-or-join` | Placeholder choice to create or join a society. |
| `CreateSociety` | `src/screens/CreateSociety.jsx` | `/create-society` | Placeholder secretary society creation screen. |
| `JoinSociety` | `src/screens/JoinSociety.jsx` | `/join-society` | Placeholder resident/guard join request screen. |
| `PendingApproval` | `src/screens/PendingApproval.jsx` | `/pending-approval` | Placeholder waiting screen before secretary approval. |
| `secretary/JoinRequests` | `src/screens/secretary/JoinRequests.jsx` | `/secretary/join-requests` | Placeholder secretary view for pending join requests. |
| `secretary/GuardShifts` | `src/screens/secretary/GuardShifts.jsx` | `/secretary/guard-shifts` | Placeholder secretary guard shift assignment view. |
| `guard/GuardHome` | `src/screens/guard/GuardHome.jsx` | `/guard` | Placeholder guard home screen. |
| `guard/VisitorProfile` | `src/screens/guard/VisitorProfile.jsx` | `/guard/visitor`, `/guard/visitor/:visitorId` | Placeholder guard visitor profile screen. |
| `resident/ResidentHome` | `src/screens/resident/ResidentHome.jsx` | `/resident` | Placeholder resident home screen. |
| `resident/VisitRequest` | `src/screens/resident/VisitRequest.jsx` | `/resident/visit`, `/resident/visit/:visitId` | Placeholder resident visit approval screen. |

Fallback route `*` redirects to `/`.

---

## Serverless Endpoints

| Method | Path | File | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/parse-voice` | `api/parse-voice.js` | Stub serverless endpoint for Gemini-powered voice parsing. Reads `process.env.GEMINI_API_KEY` only on the server. |

---

## Service Functions (`src/services/index.js`)

All service functions are `async` and currently return realistic dummy data. Exact JSDoc input/output definitions live in each source file.

### Auth (`src/services/auth.js`)

| Function | Input | Output | Notes |
| --- | --- | --- | --- |
| `sendOtp` | `{ phone: string }` | `{ sent: boolean, phone: string, expiresInSeconds: number, demoOtpHint: string }` | Demo OTP hint is `"123456"`. |
| `verifyOtp` | `{ phone: string, code: string }` | `{ verified: boolean, token: string \| null, user: UserProfile \| null, error: string \| null }` | Accepts only demo code `"123456"`. |
| `getCurrentUser` | `()` | `{ user: UserProfile \| null }` | Uses stored demo role (`secretary` / `guard` / `resident`). |

### Society & Guards (`src/services/society.js`)

| Function | Input | Output | Notes |
| --- | --- | --- | --- |
| `createSociety` | `{ name: string, address: string, totalFlats?: number, secretaryFlat?: string }` | `{ society: Society, membershipRole: 'secretary', membershipStatus: 'approved' }` | Creates society with caller as secretary. |
| `joinSociety` | `{ societyCode: string, role: 'resident' \| 'guard', block?: string, flat?: string, name?: string }` | `{ requestId: string, societyId: string, societyName: string, role: 'resident' \| 'guard', applicantName: string, status: 'pending', requestedAt: string }` | Submits pending join request. |
| `listJoinRequests` | `{ societyId?: string, status?: 'pending' \| 'approved' \| 'rejected' \| 'all' }` | `{ requests: JoinRequest[] }` | Defaults to `status: 'pending'`. |
| `respondToJoin` | `{ requestId: string, decision: 'approve' \| 'reject', note?: string \| null }` | `{ requestId: string, status: 'approved' \| 'rejected', respondedAt: string, note: string \| null }` | Secretary decision. |
| `assignGuard` | `{ guardUserId: string, gateName?: string, shiftStart?: string, shiftEnd?: string, isActive?: boolean }` | `{ shift: GuardShift }` | Assigns guard to a gate shift. |

### Voice (`src/services/voice.js`)

| Function | Input | Output | Notes |
| --- | --- | --- | --- |
| `parseVoice` | `{ transcript: string, language?: string, societyId?: string }` | `{ rawTranscript: string, language: string, visitorName: string, visitorPhone: string \| null, purpose: string, company: string \| null, vehicleNumber: string \| null, visitType: 'houses' \| 'general', houses: Array<{ block: string, flat: string }>, confidence: number }` | Real implementation will `POST /api/parse-voice`. |

### Visitors (`src/services/visitors.js`)

| Function | Input | Output | Notes |
| --- | --- | --- | --- |
| `findVisitor` | `{ query?: string }` | `{ visitors: Visitor[] }` | Searches name, phone, or vehicle plate. |
| `saveVisitor` | `{ id?: string, name: string, phone: string, purpose?: string, company?: string \| null, vehicleNumber?: string \| null, photoUrl?: string \| null, isFrequent?: boolean }` | `{ visitor: Visitor }` | Creates when `id` omitted; updates otherwise. |
| `removeVisitor` | `{ visitorId: string }` | `{ removed: boolean, visitorId: string }` | Removes saved visitor profile. |

### Visits (`src/services/visits.js`)

| Function | Input | Output | Notes |
| --- | --- | --- | --- |
| `createVisit` | `{ societyId?: string, visitorId?: string, visitorName: string, visitorPhone?: string, purpose: string, company?: string \| null, vehicleNumber?: string \| null, visitType?: 'houses' \| 'general', houses?: Array<{ houseId?: string, block: string, flat: string }>, rawTranscript?: string \| null }` | `{ visit: Visit }` | `houses` is forced to `[]` when `visitType === 'general'` (or no houses provided). Each house starts with `status: 'pending'`. |
| `respondToVisit` | `{ visitId: string, houseId: string, status: 'approved' \| 'rejected', note?: string \| null }` | `{ visitId: string, house: VisitHouse }` | Updates only the specified house's approval status. |
| `markIn` | `{ visitId: string }` | `{ visitId: string, gateStatus: 'in', inAt: string }` | Marks visitor entry timestamp. |
| `markOut` | `{ visitId: string }` | `{ visitId: string, gateStatus: 'out', outAt: string }` | Marks visitor exit timestamp. |
| `listVisits` | `{ societyId?: string, houseId?: string, visitType?: 'houses' \| 'general', gateStatus?: 'waiting' \| 'in' \| 'out' }` | `{ visits: Visit[] }` | Includes both multi-house and general sample visits. |
| `subscribeToVisit` | `{ visitId: string, onUpdate?: (visit: Visit) => void }` | `{ visitId: string, channel: string, unsubscribe: () => void }` | Async stub returning an unsubscribe handle. |

### Push Notifications (`src/services/push.js`)

| Function | Input | Output | Notes |
| --- | --- | --- | --- |
| `savePushSubscription` | `{ userId: string, subscription: PushSubscriptionJSON, deviceLabel?: string }` | `{ saved: boolean, subscriptionId: string, endpoint: string, deviceLabel: string, savedAt: string }` | Stores Web Push subscription for Android Chrome delivery. |

### Demo Role Helpers (`src/services/mockData.js`)

- `getStoredDemoRole()` -> `'secretary' | 'guard' | 'resident'`
- `setStoredDemoRole(role)` -> `void`

Used only by `RoleSwitcher` and mock auth services.

---

## Environment Variables (`.env.example`)

- `VITE_SUPABASE_URL` — Supabase project URL (public, client-side).
- `VITE_SUPABASE_ANON_KEY` — Supabase anon key (public, client-side).
- `VITE_VAPID_PUBLIC_KEY` — Web Push VAPID public key (public, client-side).
- `VITE_SHOW_ROLE_SWITCHER` — Set to `true` to show the role switcher on deployed builds (always visible in local dev).
- `GEMINI_API_KEY` — **Server-side only**. Never prefix with `VITE_` and never reference in `src/`.
