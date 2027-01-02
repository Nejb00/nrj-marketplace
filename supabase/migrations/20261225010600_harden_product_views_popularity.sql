-- P2 (audit sécurité Supabase 2026-12-25) : product_views et popularité.
--
-- Constats :
-- 1. product_views était lisible (SELECT true) et insérable sans contrôle
--    par tout utilisateur "authenticated", invités anonymes inclus.
-- 2. increment_popularity (SECURITY DEFINER) était appelable en boucle par
--    les invités : gonflage de popularité trivial.
--
-- Correctifs, sans casser le client actuel
-- (src/js/api/api.js : session anonyme, trackView, trackPopularity(…, 1/3/5),
-- getRelatedProducts) :
-- - SELECT product_views réservé à l'admin ; get_related_products passe en
--   SECURITY DEFINER pour continuer de fonctionner pour les invités.
-- - INSERT product_views contrôlé côté serveur (revue PR #258, finding
--   High) : un trigger BEFORE INSERT écrase user_hash par auth.uid(),
--   created_at par now() et view_date par current_date. Le hash client
--   (localStorage, forgeable, fallback 'anon' trop court) ne peut donc
--   plus créer des identités fictives ni antidater des vues ; l'index
--   unique quotidien (user_hash, product_id, view_date) borne alors à
--   une vue par session/produit/jour. Reste le contournement par
--   création de sessions anonymes, inhérent au modèle invité actuel.
-- - increment_popularity dédupliqué par (utilisateur, produit, jour) via
--   popularity_events, en préservant les poids 1/3/5 du client : seul le
--   maximum du jour compte, l'écart est appliqué si un poids supérieur
--   arrive après un poids inférieur (revue PR #258, finding Medium).
--
-- Rollback : restaurer les politiques "views select/insert authenticated"
-- en true, supprimer le trigger/fonction force_product_view_server_values,
-- repasser get_related_products en SECURITY INVOKER, restaurer l'ancien
-- corps d'increment_popularity, drop table popularity_events.

begin;

-- 1. product_views : lecture admin, insertion contrôlée serveur -----------

drop policy if exists "views select authenticated" on public.product_views;
drop policy if exists "views insert authenticated" on public.product_views;

drop policy if exists "views select admin" on public.product_views;
create policy "views select admin"
  on public.product_views
  for select
  to authenticated
  using ((select public.is_chat_admin()));

-- Le trigger ci-dessous normalise la ligne avant le contrôle RLS :
-- la politique n'a plus qu'à exiger une session et un produit existant.
drop policy if exists "views insert authenticated bounded" on public.product_views;
create policy "views insert authenticated bounded"
  on public.product_views
  for insert
  to authenticated
  with check (
    (select auth.uid()) is not null
    and exists (
      select 1 from public.products p where p.id = product_views.product_id
    )
  );

-- Valeurs serveur forcées : identité, horodatage et jour ne sont plus
-- choisis par le client. service_role (auth.uid() null) garde la main
-- pour les imports/maintenance.
create or replace function public.force_product_view_server_values()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  if (select auth.uid()) is not null then
    new.user_hash := (select auth.uid())::text;
    new.created_at := now();
    new.view_date := current_date;
  end if;
  return new;
end;
$function$;

revoke all on function public.force_product_view_server_values() from public, anon, authenticated;

drop trigger if exists product_views_force_server_values on public.product_views;
create trigger product_views_force_server_values
  before insert on public.product_views
  for each row
  execute function public.force_product_view_server_values();

-- Pas de modification/suppression directe par les clients.
revoke update, delete on table public.product_views from anon, authenticated;

-- Assertion (revue PR #258) : aucune politique permissive
-- inconditionnelle ne doit subsister sur product_views.
do $$
begin
  if exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'product_views'
      and roles && array['anon', 'authenticated', 'public']::name[]
      and policyname not in ('views select admin', 'views insert authenticated bounded')
      and (coalesce(qual, '') = 'true' or coalesce(with_check, '') = 'true')
  ) then
    raise exception 'politique permissive inconditionnelle restante sur product_views : inventorier pg_policies avant de réappliquer';
  end if;
end
$$;

-- 2. get_related_products en SECURITY DEFINER ------------------------------
-- Même corps qu'actuellement, mais il lit product_views avec les droits du
-- propriétaire puisque les invités n'ont plus le SELECT direct.
-- Références qualifiées public.* et pg_temp en dernier (revue PR #258).

create or replace function public.get_related_products(pid integer, lim integer default 8)
returns table(product_id integer, score bigint)
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
  with target_users as (
    select distinct user_hash
    from public.product_views
    where product_id = pid
      and created_at > now() - interval '30 days'
    limit 500
  ),
  related as (
    select v.product_id, count(*) as score
    from public.product_views v
    where v.user_hash in (select user_hash from target_users)
      and v.product_id <> pid
      and v.created_at > now() - interval '30 days'
    group by v.product_id
    order by score desc
    limit lim
  )
  select product_id, score from related;
$function$;

revoke all on function public.get_related_products(integer, integer) from public, anon;
grant execute on function public.get_related_products(integer, integer) to authenticated, service_role;

-- 3. Popularité dédupliquée par utilisateur/produit/jour -------------------
-- Poids client 1 (vue) / 3 (favori) / 5 (panier) préservés : le maximum
-- du jour est compté, un poids supérieur ultérieur applique l'écart.

create table if not exists public.popularity_events (
  user_id uuid not null,
  product_id bigint not null references public.products(id) on delete cascade,
  event_date date not null default current_date,
  amount integer not null check (amount between 1 and 10),
  created_at timestamptz not null default now(),
  primary key (user_id, product_id, event_date)
);

create index if not exists popularity_events_product_id_idx
  on public.popularity_events (product_id);

alter table public.popularity_events enable row level security;
-- Aucune politique : accès direct fermé, seule la RPC SECURITY DEFINER écrit.
revoke all on table public.popularity_events from public, anon, authenticated;
grant all on table public.popularity_events to service_role;

create or replace function public.increment_popularity(product_id bigint, amount integer default 1)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_user uuid := (select auth.uid());
  v_inserted integer;
  v_existing integer;
  v_amount integer := amount;
begin
  if amount is null or amount < 1 or amount > 10 then
    raise exception 'invalid popularity amount';
  end if;

  if v_user is null then
    raise exception 'authentication required';
  end if;

  insert into public.popularity_events (user_id, product_id, amount)
  values (v_user, $1, v_amount)
  on conflict (user_id, product_id, event_date) do nothing;

  get diagnostics v_inserted = row_count;

  if v_inserted > 0 then
    update public.products
    set popularity_score = coalesce(popularity_score, 0) + v_amount
    where id = $1;
    return;
  end if;

  -- Déjà compté aujourd'hui : n'appliquer que l'écart si le nouveau
  -- poids dépasse celui déjà enregistré (1 -> 3 -> 5).
  select pe.amount into v_existing
  from public.popularity_events pe
  where pe.user_id = v_user
    and pe.product_id = $1
    and pe.event_date = current_date
  for update;

  if v_existing is not null and v_amount > v_existing then
    update public.popularity_events
    set amount = v_amount
    where user_id = v_user
      and product_id = $1
      and event_date = current_date;

    update public.products
    set popularity_score = coalesce(popularity_score, 0) + (v_amount - v_existing)
    where id = $1;
  end if;
end;
$function$;

create or replace function public.increment_popularity(product_id integer, amount integer)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  perform public.increment_popularity($1::bigint, amount);
end;
$function$;

revoke all on function public.increment_popularity(bigint, integer) from public, anon;
revoke all on function public.increment_popularity(integer, integer) from public, anon;
-- Pas de grant service_role : auth.uid() y est null, l'appel échouerait
-- de toute façon (revue PR #258).
grant execute on function public.increment_popularity(bigint, integer) to authenticated;
grant execute on function public.increment_popularity(integer, integer) to authenticated;

commit;
