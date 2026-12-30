# Knockin

**A mobile-first, voice-first society gate entry Progressive Web App (PWA) for Indian residential societies.**

**Live App:** https://knockin1.vercel.app

---

## 1. The Problem & Our Solution

### The Problem
At most residential society gates in India, security guards record visitor entries by hand in paper registers. Handwritten logs are slow during peak hours, difficult to read or search later, and leave residents without a photo or real-time way to verify who is waiting at the gate before granting entry.

### Our Solution
Knockin replaces the paper register with an installable mobile PWA designed for Android Chrome:
- **Voice-first entry:** On-shift guards speak visitor details in Hindi, Hinglish, or English. A server-side AI endpoint extracts structured Roman-script fields (name, 10-digit phone number, occupation, and target flat(s) or general society visit) without inventing missing data.
- **Live photo & OTP verification:** Guards capture a mandatory live camera photo (no gallery uploads) and can verify the visitor's mobile number with a real 6-digit SMS OTP (mandatory for common-area/general visits).
- **Instant resident approvals:** Target flats receive real-time in-app updates and Web Push notifications containing the visitor's photo and details, and can respond with **Accept**, **Decline**, or **Wasn't Expecting This**.
- **Privacy & security by design:** All data access is enforced in Postgres via Row Level Security (RLS), photos live in a private Supabase Storage bucket accessed via short-lived signed URLs, and all secret API keys stay strictly inside serverless functions.

---

## 2. Features

### Secretary
- **Create a society** with name, address, optional total flats, and optional flat number; automatically becomes the approved secretary.
- **Society join code management** — view the highlighted join code box, copy it, share via WhatsApp, or **Regenerate Code** (invalidates the old code immediately).
- **Review join requests** — filter by `Pending`, `Approved`, `Rejected`, or `All`; view applicant live selfies, requested role (`Resident` or `Guard`), phone number, flat details (for residents), and resident count; approve or decline with an optional note. (The secretary's own profile card is hidden from the list.)
- **Remove members** — remove any non-secretary member (and their assigned shifts) with inline confirmation.
- **Appoint Guard** screen — switch the society default shift pattern between **3 Shifts · 8h** (`06:00–14:00`, `14:00–22:00`, `22:00–06:00` IST) and **2 Shifts · 12h** (`06:00–18:00`, `18:00–06:00` IST), or pick a **Custom time (IST)**; appoint any approved member to a gate.
- **Guard Shifts** screen (separate side panel item) — view all assigned shifts with active/inactive status indicators, remove shifts with confirmation, and view any shift cover/swap history if present.
- **Header & navigation** — header displays the secretary's **full name**; side panel contains `Join Requests`, `Appoint Guard`, `Guard Shifts`, and `Society Code`.

### Guard
- **Role-based gate access** — guards apply with their name, society name + join code, and a live selfie (no block/flat required). Off-shift guards see an off-shift banner and read-only views of visits and saved visitors; all writes, OTP verification, voice parsing, push notifications, and resident contact RPCs are blocked when off shift.
- **Shift details popover** — tap the clock icon in the top bar to see current shift timings, gate name, active/off-shift indicator, and a refresh button.
- **Home (Voice Entry)** — tap the mic to speak in Hindi, Hinglish, or English (`hi-IN` speech recognition with silence auto-stop), or skip voice and enter details manually. Missing fields are spoken back to the guard via speech synthesis.
- **Duplicate detection by phone** — if the spoken/entered 10-digit phone number matches a saved visitor, the guard confirms whether it is the same person (optionally reusing their stored photo) or captures a new photo.
- **Compulsory live camera photo** — captures a live visitor photo via `getUserMedia` (camera tracks are released immediately after capture, cancel, `pagehide`, or unmount).
- **Visitor details & voice read-back** — edit name, phone, occupation (dropdown + free text), and destination (one or more specific flats or `General`). Includes **Read Aloud** (Hindi or English) and **Clear & Re-enter**.
- **Real SMS OTP verification** — sends a 6-digit OTP via `/api/send-visitor-otp` (with voice or keypad entry, 5-minute expiry, 30-second resend cooldown, and 5-attempt cap) verified via `/api/verify-visitor-otp`. Mandatory for `General` visits; optional for flat visits (can send unverified).
- **Live Gate Visits** — filter by `All`, `Waiting`, and `Inside`; see per-flat status chips (`Approved`, `Declined`, `Alert`, `Waiting`); tap a card to view its full visitor snapshot or profile; call target flat residents directly (`tel:` link); **Mark In** / **Mark Out**. Eligible approved visits and OTP-verified general visits are auto-marked **In**.
- **Saved Visitors** — search by typing or tapping **Speak Name or Phone Number** (works for both names and phone numbers); view profile details, OTP status, approved flats, and **In** / **Out** badges; verify OTP inline; call residents of verified flats; remove a saved profile while keeping past visit history.
- **Visitor shield badges (3 colours only):**
  - **Green** — OTP verified **and** resident approved
  - **Yellow** — Resident approved only
  - **Red** — No resident approval
- **Status tags:** green **In** / **Inside** and matching red **Out** / **Outside** tags.
- **Side panel:** `Home` (home icon), `Saved Visitors`, and `Live Gate Visits`.
### Resident
- **Join a society** with society name (case-insensitive), join code, full name, block/wing, flat number, optional resident count, and compulsory live camera selfie.
- **Pending / Rejected status screen** — refresh approval status, view secretary notes, **Cancel Request** while pending, or **Apply Again** if rejected.
- **Visit Requests (last 7 days)** — paginated real-time list (`50` per page with `Load Older Visits`) filtered by `All`, `Pending`, and `History`, including both flat-specific and `General` society visitors.
- **Respond to visits** — view the visitor's signed photo, phone (`tel:` link), purpose, company, vehicle number, timestamps, and optional note. Respond with **Accept**, **Decline**, or **Wasn't Expecting This** (with confirmation when changing a previous response).
- **Gate Alerts (Web Push)** — enable/refresh browser push notifications for instant alerts when a visitor arrives or when a verified returning visitor enters/exits.
- **On-Shift Guard** — call the currently on-shift guard(s) directly via `tel:` links from either the home tab or a visit request screen.

### Common Features (All Roles)
- **Phone OTP Login & Sign Up** — 10-digit Indian mobile numbers normalized to `+91XXXXXXXXXX`, verified via Supabase Auth SMS OTP (supports real SMS via Send SMS Hook or Supabase Test Phone Numbers for demo).
- **Bilingual UI (English / हिंदी)** — live `EN / हिं` toggle in headers and the side panel, persisted across sessions.
- **Unified mobile-first shell** — dark navy top bar with panel icon (rounded rectangle with left vertical line), greeting/subtitle, blue refresh buttons with white icons across all roles, slide-out navigation drawer, and safe sign-out confirmation.
- **Installable PWA** — built with `vite-plugin-pwa` (`injectManifest`) and a custom service worker (`src/sw.js`) for caching and push alert display/navigation.
- **Automated 1-year data retention** — daily Vercel Cron job (`0 21 * * *`) runs `/api/cleanup-old-data` to delete visitor data and queue/remove orphaned `visitors/` storage photos one year after their last visit (skipping anyone currently inside).

---

## 3. How a Visit Works

### A. First-Time Flat Visit
1. Guard taps **Home** → mic (or enters details manually) and provides the visitor's **name**, **10-digit phone**, **purpose**, and **flat number(s)**.
2. The app extracts the details automatically from voice and confirms the guard is currently on shift.
3. If the phone number matches a saved visitor, the guard confirms it; otherwise, the guard takes a **live camera photo**.
4. Guard reviews or edits the details on the **Visitor Details** step (with optional **Read Aloud**).
5. On the **OTP Verification** step, the guard can verify the visitor's phone with a real **6-digit SMS OTP**, or skip OTP and still send the request for approval.
6. The photo and visit request are saved, and the target flat(s) receive an instant notification.
7. Residents tap **Accept**, **Decline**, or **Wasn't Expecting This**.
8. Once **at least one** target flat approves, the visitor is marked **In** (automatically while the guard is on shift).
9. When the visitor leaves, the guard taps **Mark Out**.

### B. Return Visit (Already Verified Flat)
1. When a resident taps **Accept** on a flat visit, that visitor is remembered as approved for that flat.
2. On future visits to the same flat, the visitor is approved automatically without waiting.
3. The visitor can be marked **In** immediately (and residents get an **In** / **Out** notification with the visitor's photo).
4. If a resident later taps **Decline** or **Wasn't Expecting This** — or if the visitor's name, phone, or photo changes — the saved approval is cleared and the visitor must be approved again.

### C. General / Common-Area Visit
- Choose **General** for common-area visits (e.g., water tanker, sweeper, garbage collector, mandir, office, clubhouse, garden).
- **SMS OTP verification is mandatory** before entry.
- After verification, the visit is marked **In** immediately and appears in residents' feeds labeled `General`.

---

## 4. Tech Stack

| Category | Technology | Version (`package.json`) | Role in Knockin |
| --- | --- | --- | --- |
| UI Framework | `react` / `react-dom` | `^19.3.1` | Renders the mobile-first single-page interface. |
| Routing | `react-router-dom` | `^7.18.8` | Role-gated client-side routes for Secretary, Guard, and Resident. |
| Build Tool | `vite` | `^8.4.5` | Dev server, production bundler, and local `/api/*` dev middleware. |
| React Vite Plugin | `@vitejs/plugin-react` | `^6.3.1` | React JSX transform and Fast Refresh. |
| Styling | `tailwindcss` / `@tailwindcss/vite` | `^4.3.5` | Utility-first responsive UI styling. |
| PWA & Service Worker | `vite-plugin-pwa` | `^2.0.0` | Generates the web app manifest and compiles `src/sw.js`. |
| Workbox | `workbox-core` / `workbox-precaching` | `^7.4.1` | Claims clients and precaches static assets in `src/sw.js`. |
| Backend SDK | `@supabase/supabase-js` | `^2.121.0` | Auth, Postgres queries/RPCs, Realtime subscriptions, and private Storage. |
| Push Notifications | `web-push` | `^4.0.0` | Sends VAPID-signed Web Push payloads from `/api/send-push`. |
| Linting | `eslint` / `@eslint/js` | `^10.17.0` / `^10.0.1` | Static code checks (`npm run lint`). |
| React Lint Plugins | `eslint-plugin-react-hooks` / `eslint-plugin-react-refresh` | `^7.1.1` / `^0.5.8` | Enforces React Hooks and Fast Refresh rules. |
| Globals | `globals` | `^17.15.0` | Browser/Node global definitions for ESLint. |
| Type Definitions | `@types/react` / `@types/react-dom` | `^19.3.4` / `^19.3.0` | Editor/type support packages in devDependencies. |
| Database & Auth | Supabase (Postgres, Auth, Realtime, Storage) | Hosted | Stores data with RLS, authenticates via phone OTP, streams live visit updates, and hosts private photos. |
| Serverless & Cron | Vercel Functions & Vercel Cron | Hosted | Runs `/api/*` endpoints with server-only secrets and triggers daily retention cleanup. |
| Voice & AI | Web Speech API + Google Gemini API | Browser / REST | Transcribes speech in-browser and extracts structured JSON fields via Gemini (`gemini-3.5-flash-lite`, fallback `gemini-3.1-flash-lite`). |
| SMS Delivery | TextBee / 2Factor / Fast2SMS / Twilio | REST | Optional server-side SMS gateways for login OTP hook and visitor verification OTPs. |

---

## 5. Architecture

```mermaid
flowchart LR
  subgraph Client["React 19 PWA (Android Chrome)"]
    UI["Role Screens & Services Layer (src/services/*)"]
    SW["Service Worker (src/sw.js)"]
    WS["Web Speech API & Live Camera"]
  end

  subgraph Vercel["Vercel Serverless API (/api/*)"]
    PV["POST /api/parse-voice"]
    SP["POST /api/send-push"]
    SVO["POST /api/send-visitor-otp"]
    VVO["POST /api/verify-visitor-otp"]
    SH["POST /api/sms-hook"]
    CL["GET/POST /api/cleanup-old-data (Cron)"]
  end

  subgraph Supabase["Supabase"]
    AUTH["Auth (Phone OTP)"]
    DB["Postgres + RLS + RPCs + Realtime"]
    ST["Private Storage Bucket: photos"]
  end

  subgraph External["External Services"]
    GEM["Google Gemini API"]
    SMS["SMS Provider (TextBee / 2Factor / Fast2SMS / Twilio)"]
    PUSH["Browser Push Services (VAPID)"]
  end

  UI --> WS
  UI --> AUTH
  UI --> DB
  UI --> ST
  UI -->|Bearer JWT| PV
  UI -->|Bearer JWT| SP
  UI -->|Bearer JWT| SVO
  UI -->|Bearer JWT| VVO
  AUTH -->|Standard Webhooks HMAC| SH
  PV --> GEM
  PV -->|verify guard shift| DB
  SVO --> DB
  SVO --> SMS
  VVO --> DB
  SH --> SMS
  SP --> DB
  SP --> ST
  SP --> PUSH
  PUSH --> SW
  SW --> UI
  CL -->|CRON_SECRET| DB
  CL --> ST
```

- All UI screens communicate exclusively through `src/services/` (and `AuthContext`); they never import Supabase or call Gemini directly.
- Under `npm run dev`, a custom middleware plugin in `vite.config.js` loads `.env.local` server-side and mounts all six `/api/*` handlers locally so development matches production.
- In production, `vercel.json` rewrites non-`/api/*` paths to `/index.html` and schedules `/api/cleanup-old-data` daily at `21:00 UTC`.

---

## 6. Database

### Main Tables & Relationships
| Table | Purpose | Key Relationships & Constraints |
| --- | --- | --- |
| `societies` | Housing societies with unique uppercase join `code`, `address`, `total_flats`, and `shifts_per_day` (`2` or `3`). | Referenced by `houses`, `memberships`, `guard_shifts`, `visitors`, `visits`, `visit_houses`, `visitor_house_verifications`, `guard_shift_requests`, `visitor_otps`. |
| `profiles` | User identity (`name`, `phone`, `photo_path`), synced from `auth.users` via trigger. | 1:1 with `auth.users`; referenced by `memberships`, `push_subscriptions`. |
| `houses` | Individual flats (`block`, `flat`) inside a society. | Unique `(society_id, block, flat)` and `(id, society_id)` composite key. |
| `memberships` | Links users to societies with `role` (`secretary`, `guard`, `resident`), `status` (`pending`, `approved`, `rejected`), optional `house_id`, and `residents_count`. | Composite FK `(house_id, society_id) → houses`; guards have `house_id IS NULL`. |
| `guard_shifts` | Active gate shifts for approved guards (recurring `HH:mm` IST times or dated `timestamptz`), `gate_name`, `is_active`, and `change_note`. | Composite FK `(guard_user_id, society_id) → memberships`; trigger validates approved guard role. |
| `guard_shift_requests` | Historical/backend table for cover or swap requests between guards (`pending`, `accepted`, `declined`, `cancelled`). | Composite FKs to `memberships` for requester and target guard. |
| `visitors` | Society-scoped visitor profiles (`name`, `phone`, `occupation`, `purpose`, `company`, `vehicle_number`, `photo_url`, `otp_verified`, `otp_verified_at`, `otp_verified_by`). | `otp_verified*` columns are locked down from direct client writes; auto-reset when `phone` changes. |
| `visits` | Gate entry/exit records (`visit_type`: `'houses'` or `'general'`; `gate_status`: `'waiting'`, `'in'`, `'out'`; snapshot fields `visitor_name`, `visitor_phone`, `visitor_photo_path`). | `visitor_id` uses `ON DELETE SET NULL` so deleting a saved visitor preserves visit logs. |
| `visit_houses` | Per-flat status (`pending`, `approved`, `rejected`, `unexpected`) for `'houses'` visits. | Composite FKs to `visits` and `houses`; blocked on `'general'` visits by trigger. |
| `visitor_house_verifications` | Database-written verification ledger for returning visitors per `(visitor_id, house_id)`. | Auto-populated only by `respond_to_visit` on `'approved'`; auto-cleared on `'rejected'`/`'unexpected'` or visitor `name`/`phone`/`photo_url` edits. |
| `push_subscriptions` | Per-user Web Push endpoints and encryption keys (`endpoint`, `p256dh`, `auth`, `device_label`). | Unique `(user_id, endpoint)`; stale `404`/`410` entries removed by `/api/send-push`. |
| `visitor_otps` | Server-only table storing HMAC-SHA256 hashed 6-digit OTPs, `expires_at`, `attempts`, `max_attempts`, and `consumed_at`. | RLS enabled with **zero** `anon`/`authenticated` access (`service_role` only). |
| `pending_photo_deletions` | Transactional queue of unreferenced `visitors/` storage paths awaiting deletion by `/api/cleanup-old-data`. | RLS enabled with **zero** `anon`/`authenticated` access (`service_role` only). |

### Important Database Functions & Triggers
- **RLS helpers:** `is_approved_member`, `has_approved_role`, `is_guard_on_shift` (evaluated strictly in `Asia/Kolkata` server time, handling overnight shifts), `has_society_data_access`, `is_approved_resident_of_house`, `can_view_profile`, `resident_can_view_visit`, `is_visit_house_verified`.
- **Storage helpers:** `can_secretary_view_member_photo`, `can_guard_access_visitor_photo`, `can_resident_view_visitor_photo`.
- **Onboarding & management RPCs:** `create_society`, `join_society`, `cancel_my_join_request`, `regenerate_society_code`, `remove_society_member`.
- **Shift RPCs:** `appoint_guard` (supports 3-shift, 2-shift, and custom IST times), `get_society_shift_config`, `set_society_shift_count`, `get_on_shift_guards`, `set_my_guard_shift`, `list_society_guards`, `list_guard_shift_requests`, `request_shift_cover_or_swap`, `respond_shift_request`.
- **Visit & visitor RPCs:** `respond_to_visit`, `mark_visitor_otp_verified`, `get_visitor_verified_residents`, `get_visit_target_residents`.
- **Retention RPCs (`service_role` only):** `preview_retention_cleanup`, `delete_expired_visitor_data` (rejects cutoffs newer than 1 year ago).
- **Key triggers:** `populate_and_validate_visit_visitor`, `enforce_visit_gate_transition`, `auto_approve_verified_visit_house`, `prevent_houses_on_general_visit`, `prevent_general_if_houses_exist`, `reset_visitor_otp_on_phone_change`, `invalidate_visitor_verifications_on_change`.

---

## 7. Security

- **Authentication:** Supabase Auth phone OTP (`+91XXXXXXXXXX`). Profile rows sync from `auth.users` via `SECURITY DEFINER` triggers; clients cannot edit `profiles.phone`.
- **Role & Shift Enforcement:** Authorization lives strictly in `public.memberships` (never client state). On-shift checks run against server Postgres `now()` in `Asia/Kolkata` via `is_guard_on_shift()`.
- **Row Level Security (RLS):** Enabled across all tables with zero `anon` access. Every `SECURITY DEFINER` function uses `set search_path = ''`.
  - **Residents** only see their own flat's visits (and general visits) within the last **7 days**.
  - **Guards** get write actions, OTP verification, voice parsing, push triggering, and resident contact RPCs **only while on shift**.
  - **Secretaries** manage join requests, join codes, non-secretary members, and guard shifts strictly within their own society.
  - **`visitor_otps`** and **`pending_photo_deletions`** are completely closed to clients (`service_role` only).
- **Column-level lockdown:** `visitors.otp_verified`, `otp_verified_at`, and `otp_verified_by` cannot be written directly by `authenticated` clients; `visits.in_at`/`out_at` are overwritten by server `now()`.
- **Private Storage (`photos` bucket):**
  - Member selfies: `members/<user_id>/...` (readable by owner and society secretary).
  - Visitor photos: `visitors/<society_id>/...` (uploaded with `upsert: false`; readable by on-shift guards, off-shift read-only guards per migration `009`, and approved residents of linked flats within 7 days).
  - Rendered via short-lived signed URLs (`getSignedPhotoUrl`).
- **Server-only secrets & endpoint guards:**
  - `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`, `SEND_SMS_HOOK_SECRET`, `OTP_HASH_SECRET`, and all SMS provider keys have no `VITE_` prefix and are used exclusively inside `/api/*`.
  - `/api/parse-voice`, `/api/send-push`, `/api/send-visitor-otp`, and `/api/verify-visitor-otp` verify the caller's Supabase Bearer JWT and on-shift guard status.
  - `/api/sms-hook` verifies Standard Webhooks HMAC-SHA256 signatures and rejects timestamps older than 5 minutes.
  - `/api/cleanup-old-data` verifies `Authorization: Bearer <CRON_SECRET>` using constant-time comparison (`crypto.timingSafeEqual`).
  - Visitor OTPs are generated with `crypto.randomInt`, stored only as HMAC-SHA256 hashes, expire after 5 minutes, enforce a 30-second resend cooldown, and cap incorrect attempts at 5.

---

## 8. Folder Structure

```text
Knockin1/
├── api/
│   ├── _lib/
│   │   ├── guardAuth.js          # Bearer JWT + on-shift guard verification helpers
│   │   └── sms.js                # Multi-provider SMS helper (TextBee, 2Factor, Fast2SMS, Twilio)
│   ├── cleanup-old-data.js       # Cron/manual 1-year retention cleanup + Storage photo queue
│   ├── parse-voice.js            # Gemini-powered voice transcript parser
│   ├── send-push.js              # VAPID Web Push sender for request / return_in / return_out
│   ├── send-visitor-otp.js       # Real SMS OTP generator & sender (hashed in visitor_otps)
│   ├── sms-hook.js               # Supabase Auth Send SMS Hook endpoint
│   └── verify-visitor-otp.js     # Timing-safe OTP verification + marks visitors.otp_verified
├── public/                       # Static logos & icons (favicon.svg, icons.svg, knockin-logo*.png)
├── src/
│   ├── components/
│   │   ├── guard/                # GuardShell, GuardCameraStep, GuardProfileStep, GuardOtpStep,
│   │   │                         # GuardLiveVisitsStep, GuardIcons, guardHelpers
│   │   ├── AppIcons.jsx          # Shared SVG icons (panel MenuIcon, HomeIcon, blue-btn RefreshIcon, etc.)
│   │   ├── AppShell.jsx          # Unified top bar, slide-out drawer, language & sign-out footer
│   │   ├── LanguageToggle.jsx    # EN / हिं switcher
│   │   ├── LiveCamera.jsx        # Reusable live camera capture component
│   │   ├── LoginCard.jsx         # Phone OTP auth form
│   │   ├── RouteGuards.jsx       # Auth/membership/role route protection
│   │   ├── ShareSocietyCode.jsx  # Highlighted society code card (copy, WhatsApp, regenerate)
│   │   ├── SignOutButton.jsx     # Sign out with confirmation
│   │   └── VisitorPhoto.jsx      # Private storage signed-URL image loader
│   ├── context/                  # AuthContext / authHelpers, LanguageContext / languageHelpers
│   ├── i18n/translations.js      # Full English & Hindi strings
│   ├── screens/
│   │   ├── Splash.jsx, Login.jsx, CreateOrJoin.jsx, CreateSociety.jsx,
│   │   │   JoinSociety.jsx, PendingApproval.jsx
│   │   ├── secretary/            # JoinRequests.jsx, GuardShifts.jsx (Appoint Guard + Guard Shifts)
│   │   ├── guard/                # GuardHome.jsx, VisitorProfile.jsx
│   │   └── resident/             # ResidentHome.jsx, VisitRequest.jsx
│   ├── services/                 # auth, society, voice, visitors, visits, push, supabaseClient, index
│   ├── utils/                    # phone.js, residentFormat.js, speech.js, visitorStatus.js
│   ├── App.jsx                   # Router & role-guarded route definitions
│   ├── main.jsx                  # React entry point
│   └── sw.js                     # Custom Workbox + Web Push service worker
├── supabase/                     # schema.sql + migrations 002–015 (including 011_demo_seed.sql)
├── .env.example                  # Environment variable template
├── package.json                  # Dependencies & npm scripts
├── vercel.json                   # SPA rewrite & daily cleanup cron schedule
└── vite.config.js                # Vite, Tailwind, PWA, and local /api/* dev middleware
```

---

## 9. Local Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Environment Variables
Copy `.env.example` to `.env.local` and configure your values:

| Scope | Variable Name | Purpose |
| --- | --- | --- |
| Public (`VITE_`) | `VITE_SUPABASE_URL` | Supabase project URL |
| Public (`VITE_`) | `VITE_SUPABASE_ANON_KEY` | Supabase anon/public key |
| Public (`VITE_`) | `VITE_VAPID_PUBLIC_KEY` | Web Push VAPID public key |
| Public (`VITE_`) | `VITE_SHOW_ROLE_SWITCHER` | Legacy flag (no role switcher in UI) |
| Server-only | `GEMINI_API_KEY` | Google Gemini API key for `/api/parse-voice` |
| Server-only | `GEMINI_MODEL` | Optional model override (default `gemini-3.5-flash-lite`) |
| Server-only | `SUPABASE_SERVICE_ROLE_KEY` | Used only by serverless functions (`send-push`, `cleanup-old-data`, visitor OTP) |
| Server-only | `VAPID_PRIVATE_KEY` | Web Push VAPID private key |
| Server-only | `VAPID_SUBJECT` | Contact URI for VAPID (e.g. `mailto:you@example.com`) |
| Server-only | `CRON_SECRET` | Bearer secret protecting `/api/cleanup-old-data` |
| Server-only | `SEND_SMS_HOOK_SECRET` | Standard Webhooks secret from Supabase Send SMS Hook (`v1,whsec_...`) |
| Server-only | `OTP_HASH_SECRET` | Optional HMAC secret for visitor OTP hashing (falls back to `SUPABASE_SERVICE_ROLE_KEY`) |
| Server-only | `SMS_PROVIDER` | `'textbee'`, `'2factor'`, `'fast2sms'`, `'twilio'`, or `'auto'` |
| Server-only | `TEXTBEE_API_KEY`, `TEXTBEE_DEVICE_ID` | TextBee Android SIM gateway credentials |
| Server-only | `TWOFACTOR_API_KEY`, `TWOFACTOR_TEMPLATE_NAME` | 2Factor.in SMS gateway credentials |
| Server-only | `FAST2SMS_API_KEY`, `FAST2SMS_ROUTE` | Fast2SMS gateway credentials |
| Server-only | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` | Twilio SMS gateway credentials |

### 3. Run Supabase SQL Files in Order
In Supabase SQL Editor, execute these files sequentially, and create a **private** Storage bucket named `photos`:
1. `supabase/schema.sql`
2. `supabase/002_workflow.sql`
3. `supabase/003_voice.sql`
4. `supabase/004_live_wire.sql`
5. `supabase/005_push_grants.sql`
6. `supabase/006_service_role_grants.sql`
7. `supabase/007_visitor_profiles.sql`
8. `supabase/008_retention_cleanup.sql`
9. `supabase/009_guard_self_service.sql`
10. `supabase/010_shift_modes.sql`
11. `supabase/011_demo_seed.sql` *(optional — requires test auth users first; see Section 10)*
12. `supabase/012_visitor_otp.sql`
13. `supabase/013_custom_guard_shift.sql`
14. `supabase/014_navigation_and_member_mgmt.sql`
15. `supabase/015_allow_remove_guard_with_visits.sql`

### 4. Run & Build
```bash
npm run dev      # Starts Vite + local /api/* middleware
npm run build    # Builds production bundle + service worker into dist/
npm run preview  # Previews production build locally
npm run lint     # Runs ESLint
```

---

## 10. Demo Accounts

Defined in `supabase/011_demo_seed.sql` for society **Demo Lotus Residency** (Join Code: **`DEMO2026`**).  
Before running `011_demo_seed.sql`, add these test numbers in **Supabase Dashboard → Authentication → Providers → Phone → Test Phone Numbers and OTPs** and sign in once with each (or create them under **Authentication → Users**):

| Role | Name | Phone | OTP | Shift / Flat |
| --- | --- | --- | --- | --- |
| Secretary | Meera Sharma (Demo Secretary) | `+919000000001` | `123456` | Flat `A-101` |
| Guard 1 | Rajesh Kumar (Demo Guard) | `+919000000002` | `123456` | Morning (`06:00–14:00` IST) |
| Guard 2 | Suresh Yadav (Demo Guard) | `+919000000003` | `123456` | Evening (`14:00–22:00` IST) |
| Guard 3 | Vikram Singh (Demo Guard) | `+919000000004` | `123456` | Night (`22:00–06:00` IST) |
| Resident 1 | Ananya Verma (Demo Resident) | `+919000000005` | `123456` | Flat `A-102` |
| Resident 2 | Rohan Kulkarni (Demo Resident) | `+919000000006` | `123456` | Flat `A-202` |
| Resident 3 | Priya Nair (Demo Resident) | `+919000000007` | `123456` | Flat `B-301` |

---

## 11. Known Limitations

- **Browser speech support:** Voice recognition (`SpeechRecognition` / `webkitSpeechRecognition`) and read-aloud (`speechSynthesis`) depend on browser support (targeted primarily at Android Chrome). Unsupported browsers fall back to manual form entry.
- **SMS gateway dependency:** Real SMS OTP delivery requires configuring Supabase's **Send SMS Hook** and at least one SMS provider (`textbee`, `2factor`, `fast2sms`, or `twilio`). Note that free Android-SIM gateways (like TextBee) depend on the host phone staying online.
- **Web Push requirements:** Push notifications require HTTPS, user permission, and browser PushManager support (not supported in all desktop/iOS web views).
- **Gemini availability & rate limits:** Voice parsing depends on Google Gemini API availability and quota; when rate-limited or unreachable, guards must retry or enter details manually.

---

## Team Contributions

Team Axioms built Knockin together, with each member taking ownership of a distinct area. The idea grew out of everyday challenges we observed in residential societies, where guards still rely on paper registers and complex apps can be hard to use. Our goal was to build a secure, dependable gate-entry system that remains simple enough for any guard to operate.

### Kanishka Panwar: Team Lead, Architecture & Core Engineering
- Led the team, defining product scope, application architecture, and the frontend service layer.
- Designed the Supabase Postgres schema, Row Level Security (RLS) policies, and role-based access for secretaries, guards, and residents.
- Built the voice-first entry pipeline combining browser speech recognition and Google Gemini parsing, with read-back in Hindi and English.
- Implemented real-time resident approvals, Web Push notifications, automated data retention cleanup, repository merges, and production deployment.

### Preeti Banga: Design & User Experience
- Created the initial screen mockups and early prototype that shaped the product concept.
- Designed the in-app screens and Knockin's visual identity, including the logo, tagline, and splash screen.

### Sanchi Bansal: Authentication & Final Integration
- Configured real SMS OTP authentication and strengthened login security.
- Refined the unified mobile layout, resident screens, and custom guard shift workflows.
- Supported final deployment, technical flow alignment, and the project presentation.

### Shared Responsibilities
Problem discovery, visitor workflow design, peer code reviews, and preparation of the final submission.

---

## AI Usage

Knockin uses **Google Gemini** (`gemini-3.5-flash-lite`, with `gemini-3.1-flash-lite` as an automatic fallback) inside the server-side `/api/parse-voice` endpoint to power its voice-first gate entry workflow. When an on-shift guard speaks a visitor's details in **Hindi, Hinglish, or English**, the browser's Web Speech API captures the raw transcript (or `MediaRecorder` captures audio directly on iOS Safari, iOS Chrome, and Home Screen PWAs) and sends it to Gemini, which extracts structured Roman-script fields — **visitor name, 10-digit phone number, occupation/purpose, and destination** (specific block/flat numbers or a General visit) — without inventing any missing details. The parser also normalizes phone numbers and flat identifiers and includes Devanagari text strictly for spoken Hindi read-back via `SpeechSynthesis`, so guards can quickly confirm entries hands-free while all API keys remain securely on the server and access is restricted to authenticated, on-shift guards.

### AI Tools Used in Development

During development, **Google Antigravity** (powered by **Gemini**) was used as an AI coding assistant to help design and unify the mobile-first UI, build the connected splash-to-login transition, complete English/Hindi translations, implement serverless OTP verification and custom guard shift migrations, add cross-browser iOS voice/PWA support, and audit the application flow for navigation gaps and edge cases. All generated code, database migrations, and features were reviewed, tested, and verified locally with ESLint and Vite production builds before pushing to GitHub.
