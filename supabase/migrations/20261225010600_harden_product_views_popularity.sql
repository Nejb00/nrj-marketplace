-- P2 (audit sécurité Supabase 2026-12-25) : product_views et popularité.
--
-- Constats :
-- 1. product_views était lisible (SELECT true) et insérable sans contrôle
--    par tout utilisateur "authenticated", invités anonymes inclus.
-- 2. increment_popularity (SECURITY DEFINER) était appelable en boucle par
--    les invités : gonflage de popularité trivial.
--
-- Correctifs, sans casser le client actuel
-- (src/js/api/api.js : session anonyme, trackView, trackPopularity(…, 1),
-- getRelatedProducts) :
-- - SELECT product_views réservé à l'admin ; get_related_products passe en
--   SECURITY DEFINER pour continuer de fonctionner pour les invités.
-- - INSERT product_views borné : user_hash de longueur raisonnable et
--   produit existant. L'index unique quotidien existant
--   (user_hash, product_id, view_date) déduplique déjà les vues.
-- - increment_popularity dédupliqué par (utilisateur, produit, jour) via
--   popularity_events : un seul incrément comptabilisé par jour et par
--   session, quel que soit le nombre d'appels.
--
-- Rollback : restaurer les politiques "views select/insert authenticated"
-- en true, repasser get_related_products en SECURITY INVOKER, restaurer
-- l'ancien corps d'increment_popularity, drop table popularity_events.

begin;

-- 1. product_views : lecture admin, insertion bornée -----------------------

drop policy if exists "views select authenticated" on public.product_views;
drop policy if exists "views insert authenticated" on public.product_views;

drop policy if exists "views select admin" on public.product_views;
create policy "views select admin"
  on public.product_views
  for select
  to authenticated
  using ((select public.is_chat_admin()));

drop policy if exists "views insert authenticated bounded" on public.product_views;
create policy "views insert authenticated bounded"
  on public.product_views
  for insert
  to authenticated
  with check (
    char_length(user_hash) between 8 and 128
    and exists (
      select 1 from public.products p where p.id = product_views.product_id
    )
  );

-- 2. get_related_products en SECURITY DEFINER ------------------------------
-- Même corps qu'actuellement, mais il lit product_views avec les droits du
-- propriétaire puisque les invités n'ont plus le SELECT direct.

create or replace function public.get_related_products(pid integer, lim integer default 8)
returns table(product_id integer, score bigint)
language sql
stable
security definer
set search_path to 'public'
as $function$
  with target_users as (
    select distinct user_hash
    from product_views
    where product_id = pid
      and created_at > now() - interval '30 days'
    limit 500
  ),
  related as (
    select v.product_id, count(*) as score
    from product_views v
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

create table if not exists public.popularity_events (
  user_id uuid not null,
  product_id bigint not null references public.products(id) on delete cascade,
  event_date date not null default current_date,
  amount integer not null,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id, event_date)
);

alter table public.popularity_events enable row level security;
-- Aucune politique : accès direct fermé, seule la RPC SECURITY DEFINER écrit.
revoke all on table public.popularity_events from public, anon, authenticated;
grant all on table public.popularity_events to service_role;

create or replace function public.increment_popularity(product_id bigint, amount integer default 1)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_user uuid := (select auth.uid());
  v_inserted integer;
begin
  if amount is null or amount < 1 or amount > 10 then
    raise exception 'invalid popularity amount';
  end if;

  if v_user is null then
    raise exception 'authentication required';
  end if;

  insert into public.popularity_events (user_id, product_id, amount)
  values (v_user, $1, amount)
  on conflict (user_id, product_id, event_date) do nothing;

  get diagnostics v_inserted = row_count;

  if v_inserted > 0 then
    update public.products
    set popularity_score = coalesce(popularity_score, 0) + amount
    where id = $1;
  end if;
end;
$function$;

create or replace function public.increment_popularity(product_id integer, amount integer)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  perform public.increment_popularity($1::bigint, amount);
end;
$function$;

revoke all on function public.increment_popularity(bigint, integer) from public, anon;
revoke all on function public.increment_popularity(integer, integer) from public, anon;
grant execute on function public.increment_popularity(bigint, integer) to authenticated, service_role;
grant execute on function public.increment_popularity(integer, integer) to authenticated, service_role;

commit;
