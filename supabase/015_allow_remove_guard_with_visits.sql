-- Knockin Migration: 015_allow_remove_guard_with_visits.sql
-- Safe to run on top of supabase/schema.sql through supabase/014_navigation_and_member_mgmt.sql.
-- Safe to re-run (idempotent).
--
-- Fixes foreign key error when a secretary removes a guard who has logged visits:
--   update or delete on table "memberships" violates foreign key constraint
--   "visits_guard_same_society_fk" on table "visits"
--
-- Preserves historical visit records by allowing created_by_guard_id to become
-- NULL when the guard's membership is deleted (matching visits_visitor_same_society_fk).
-- Guards still cannot insert visits with a NULL created_by_guard_id because the
-- visits_insert_guard RLS policy requires created_by_guard_id = (select auth.uid()).

alter table public.visits
  alter column created_by_guard_id drop not null;

alter table public.visits
  drop constraint if exists visits_guard_same_society_fk;

alter table public.visits
  add constraint visits_guard_same_society_fk
    foreign key (created_by_guard_id, society_id)
    references public.memberships (user_id, society_id)
    on delete set null (created_by_guard_id);
