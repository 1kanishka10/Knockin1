-- Knockin Migration: 012_visitor_otp.sql
-- Safe to run on top of supabase/schema.sql through supabase/011_demo_seed.sql.
-- Safe to re-run (idempotent).
--
-- Creates a server-only table `public.visitor_otps` for real SMS OTP verification
-- of visitors/guests at the gate. RLS is enabled with NO anon/authenticated policies,
-- so only Vercel serverless functions using SUPABASE_SERVICE_ROLE_KEY can read/write it.

create table if not exists public.visitor_otps (
  id uuid primary key default gen_random_uuid(),
  society_id uuid not null references public.societies(id) on delete cascade,
  visitor_id uuid references public.visitors(id) on delete cascade,
  phone text not null,
  otp_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  consumed_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_visitor_otps_society_phone_created
  on public.visitor_otps (society_id, phone, created_at desc);

create index if not exists idx_visitor_otps_visitor_created
  on public.visitor_otps (visitor_id, created_at desc)
  where visitor_id is not null;

-- Lock down table completely from client access (server service_role only)
alter table public.visitor_otps enable row level security;

revoke all on table public.visitor_otps from public, anon, authenticated;
grant select, insert, update, delete on table public.visitor_otps to service_role;

-- Allow service_role to mark visitors.otp_verified = true after real OTP verification
grant select, update on table public.visitors to service_role;
