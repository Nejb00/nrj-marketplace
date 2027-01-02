-- P1 (audit sécurité Supabase 2026-12-25) : verrouiller le bucket Storage
-- "sourcing-photos".
--
-- Constat : bucket public, aucune limite de taille/MIME, et deux politiques
-- INSERT permissives {anon,authenticated} WITH CHECK (true) sur
-- storage.objects (non scopées à un bucket). N'importe qui pouvait déposer
-- des fichiers arbitraires servis publiquement.
--
-- Correctif : écriture réservée à l'admin (public.is_chat_admin(), qui exige
-- un compte non anonyme avec app_metadata.role='admin'), limites de taille
-- et de types d'images. La lecture publique des objets existants est
-- conservée (bucket public) ; les Edge Functions en service_role ne sont
-- pas affectées (bypass RLS).
--
-- Revue PR #258 (2027-01-02) :
-- - politique SELECT admin scopée au bucket ajoutée : les opérations
--   Storage list/update/delete via l'API authentifiée exigent un SELECT
--   RLS en plus des politiques d'écriture.
-- - assertions en fin de migration : le bucket doit exister et aucune
--   politique permissive inconditionnelle (qual/with_check = true) ne doit
--   subsister sur storage.objects pour anon/authenticated, sinon la
--   migration échoue bruyamment au lieu de laisser l'exposition en place
--   (dépendance aux noms legacy exacts).
--
-- Rollback : recréer les anciennes politiques, supprimer les politiques
-- "sourcing photos admin *", remettre file_size_limit/allowed_mime_types
-- à NULL.

begin;

drop policy if exists "Autoriser upload" on storage.objects;
drop policy if exists "Droit insert public 5rums6_0" on storage.objects;

drop policy if exists "sourcing photos admin select" on storage.objects;
create policy "sourcing photos admin select"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'sourcing-photos'
    and public.is_chat_admin()
  );

drop policy if exists "sourcing photos admin insert" on storage.objects;
create policy "sourcing photos admin insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'sourcing-photos'
    and public.is_chat_admin()
  );

drop policy if exists "sourcing photos admin update" on storage.objects;
create policy "sourcing photos admin update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'sourcing-photos'
    and public.is_chat_admin()
  )
  with check (
    bucket_id = 'sourcing-photos'
    and public.is_chat_admin()
  );

drop policy if exists "sourcing photos admin delete" on storage.objects;
create policy "sourcing photos admin delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'sourcing-photos'
    and public.is_chat_admin()
  );

update storage.buckets
set
  file_size_limit = 10485760, -- 10 MiB
  allowed_mime_types = array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/avif',
    'image/gif'
  ]
where id = 'sourcing-photos';

-- Assertions (revue PR #258) : échouer plutôt que laisser un trou.
do $$
begin
  if not exists (select 1 from storage.buckets where id = 'sourcing-photos') then
    raise exception 'bucket sourcing-photos introuvable : limites non appliquées';
  end if;

  if exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
      and roles && array['anon', 'authenticated', 'public']::name[]
      and policyname not like 'sourcing photos admin %'
      and (coalesce(qual, '') = 'true' or coalesce(with_check, '') = 'true')
  ) then
    raise exception 'politique permissive inconditionnelle restante sur storage.objects : inventorier pg_policies avant de réappliquer';
  end if;
end
$$;

commit;
