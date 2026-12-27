-- =============================================================================
-- CardVault — Private Supabase Storage Bucket & Policies
-- Paste this into Supabase Dashboard -> SQL Editor -> Run (after schema.sql).
-- =============================================================================

-- 1. Create PRIVATE bucket named "visiting-cards" (public = false!)
-- Folder layout: visiting-cards/<user_uuid>/<contact_uuid>/front.webp (or back.webp)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'visiting-cards',
  'visiting-cards',
  false,
  5242880, -- 5 MB safety limit per image (compressed cards are ~100-300 KB)
  array['image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Clean up old policies if re-running this script
drop policy if exists "visiting_cards_select_own" on storage.objects;
drop policy if exists "visiting_cards_insert_own" on storage.objects;
drop policy if exists "visiting_cards_update_own" on storage.objects;
drop policy if exists "visiting_cards_delete_own" on storage.objects;

-- 2. SELECT: user can view/sign ONLY images inside their own "<auth.uid()>/..." folder
create policy "visiting_cards_select_own"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'visiting-cards'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 3. INSERT: user can upload ONLY into their own "<auth.uid()>/..." folder
create policy "visiting_cards_insert_own"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'visiting-cards'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 4. UPDATE: user can replace ONLY images inside their own "<auth.uid()>/..." folder
create policy "visiting_cards_update_own"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'visiting-cards'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'visiting-cards'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 5. DELETE: user can delete ONLY images inside their own "<auth.uid()>/..." folder
create policy "visiting_cards_delete_own"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'visiting-cards'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
