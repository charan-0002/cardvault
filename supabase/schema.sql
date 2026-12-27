-- =============================================================================
-- CardVault — Supabase PostgreSQL Schema & Row Level Security (RLS)
-- Paste this entire file into Supabase Dashboard -> SQL Editor -> Run.
-- =============================================================================

-- Needed for gen_random_uuid() if not already enabled
create extension if not exists pgcrypto;

-- 1. Contacts Table
create table if not exists public.contacts (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,

  -- Core contact fields
  full_name         text not null default '',
  designation       text not null default '',
  company           text not null default '',
  industry          text not null default '',
  mobile_number     text not null default '',
  office_number     text not null default '',
  email             text not null default '',
  website           text not null default '',
  address           text not null default '',
  pin_code          text not null default '',
  linkedin          text not null default '',
  social_handles    text not null default '',

  -- Storage paths ONLY (never store Base64 images in PostgreSQL!)
  -- Example: "<user_uuid>/<contact_uuid>/front.webp"
  front_image_path  text,
  back_image_path   text,

  -- OCR & personal metadata
  raw_ocr_text      text not null default '',
  ocr_engine        text not null default '',
  event_tag         text not null default '',
  notes             text not null default '',
  follow_up_date    date,

  -- Timestamps managed automatically
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- 2. Helpful indexes for fast personal contact queries
create index if not exists idx_contacts_user_created
  on public.contacts (user_id, created_at desc);

create index if not exists idx_contacts_user_email
  on public.contacts (user_id, email);

-- 3. Automatic updated_at timestamp trigger
create or replace function public.handle_contacts_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_contacts_updated_at on public.contacts;
create trigger trg_contacts_updated_at
  before update on public.contacts
  for each row
  execute function public.handle_contacts_updated_at();

-- 4. Explicit privileges + Row Level Security (MANDATORY)
grant usage on schema public to authenticated;
revoke all on public.contacts from anon;
grant select, insert, update, delete on public.contacts to authenticated;

alter table public.contacts enable row level security;

-- Drop old policies cleanly if re-running this script
drop policy if exists "contacts_select_own" on public.contacts;
drop policy if exists "contacts_insert_own" on public.contacts;
drop policy if exists "contacts_update_own" on public.contacts;
drop policy if exists "contacts_delete_own" on public.contacts;

-- SELECT: authenticated users can read ONLY their own contacts
create policy "contacts_select_own"
  on public.contacts
  for select
  to authenticated
  using (auth.uid() = user_id);

-- INSERT: authenticated users can insert ONLY rows owned by themselves
create policy "contacts_insert_own"
  on public.contacts
  for insert
  to authenticated
  with check (auth.uid() = user_id);

-- UPDATE: authenticated users can update ONLY their own contacts
create policy "contacts_update_own"
  on public.contacts
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- DELETE: authenticated users can delete ONLY their own contacts
create policy "contacts_delete_own"
  on public.contacts
  for delete
  to authenticated
  using (auth.uid() = user_id);
