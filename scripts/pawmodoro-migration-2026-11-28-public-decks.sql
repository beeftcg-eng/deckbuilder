-- Brewhouse 0.67: run once in the Pawmodoro Supabase project (SQL Editor), after the 2026-11-15 one,
-- then copy the same changes into Pawmodoro's supabase/schema.sql. Safe to run more than once.
--
-- Sized for the free plan this project shares with Pawmodoro: nothing here stores a deck twice.
-- A public deck is an existing share link with a date on it; a like is one small row; the gallery
-- reads 24 rows of names and counts at a time, never deck contents.
--
-- 1. deckbuilder_server_version() is 4 (src/shared/serverVersion.ts).
-- 2. Card packages (src/shared/cardPackages.ts) sync as deckbuilder_user_items rows of kind 'card_package'.
-- 3. Public decks (src/shared/publicDecks.ts): a share link can be listed on the Public decks page
--    (deckbuilder_deck_shares.public_at), browsed by anyone, signed in or not, and liked by
--    signed-in players. Stopping sharing or deleting the deck takes it off the page, likes included.
-- 4. The share link's read (deckbuilder_shared_deck) also says whether the deck is public, its likes,
--    and whether you liked it.

create or replace function deckbuilder_server_version() returns integer
language sql immutable as $$ select 4 $$;
grant execute on function deckbuilder_server_version() to anon, authenticated;

-- 2. Card packages.
alter table deckbuilder_user_items drop constraint if exists deckbuilder_user_items_kind_check;
alter table deckbuilder_user_items
  add constraint deckbuilder_user_items_kind_check check (kind in ('pack_opening', 'price_alert', 'value_point', 'copy_detail', 'card_package'));

-- 3. Public decks.
alter table deckbuilder_deck_shares add column if not exists public_at timestamptz;
create index if not exists deckbuilder_deck_shares_public on deckbuilder_deck_shares (public_at desc) where public_at is not null;

create table if not exists deckbuilder_deck_likes (
  token text not null references deckbuilder_deck_shares(token) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (token, user_id)
);
create index if not exists deckbuilder_deck_likes_user on deckbuilder_deck_likes (user_id);

-- Reached only through the functions below.
alter table deckbuilder_deck_likes enable row level security;
revoke all on deckbuilder_deck_likes from anon, authenticated;

-- Lists (p_public) or unlists one of your decks, making its share link first if it has none.
-- Returns the share token.
-- security definer so it can clear the deck's likes; it only ever touches the caller's own share.
create or replace function deckbuilder_set_deck_public(p_deck_id text, p_public boolean) returns text
language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  v_token text;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  v_token := deckbuilder_share_deck(p_deck_id);
  update deckbuilder_deck_shares
    set public_at = case when p_public then coalesce(public_at, now()) else null end
    where user_id = auth.uid() and token = v_token;
  if not p_public then
    -- Taking a deck off the page clears its likes too, so a later listing starts fresh.
    delete from deckbuilder_deck_likes where token = v_token;
  end if;
  return v_token;
end;
$$;

grant execute on function deckbuilder_set_deck_public(text, boolean) to authenticated;

-- One page (24) of public decks for a game. p_keys: the Legend/Leader/Commander card ids to show
-- (null = any); p_search: words in the deck's name; p_sort: 'new' or 'liked'. Signed out, `liked`
-- is always false. security definer because it reads other people's decks, but it only ever
-- returns public ones, and only their name, format, key card, size and owner's display name.
create or replace function deckbuilder_public_decks(p_game_id text, p_keys text[], p_search text, p_sort text, p_offset integer)
returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  result jsonb;
begin
  with listed as (
    select
      sh.token,
      sh.public_at,
      d.updated_at,
      d.data,
      coalesce(
        d.data #>> '{zones,legend,0,cardId}',
        d.data #>> '{zones,leader,0,cardId}',
        d.data #>> '{zones,commander,0,cardId}'
      ) as key_card,
      nullif(trim(coalesce(pr.display_name, '')), '') as owner_name,
      (select count(*) from deckbuilder_deck_likes l where l.token = sh.token) as likes,
      exists (select 1 from deckbuilder_deck_likes l where l.token = sh.token and l.user_id = auth.uid()) as liked
    from deckbuilder_deck_shares sh
    join deckbuilder_decks d on d.user_id = sh.user_id and d.id = sh.deck_id
    left join deckbuilder_profiles pr on pr.user_id = sh.user_id
    where sh.public_at is not null
      and d.game_id = p_game_id
      and (p_search is null or p_search = '' or (d.data ->> 'name') ilike '%' || replace(replace(p_search, '%', ''), '_', '') || '%')
  ),
  page as (
    select * from listed
    where p_keys is null or key_card = any (p_keys)
    order by
      case when p_sort = 'liked' then likes end desc nulls last,
      public_at desc
    limit 24 offset least(greatest(coalesce(p_offset, 0), 0), 480)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'token', token,
    'name', left(data ->> 'name', 200),
    'format_id', data ->> 'formatId',
    'icon_card_id', data ->> 'iconCardId',
    'key_card_id', key_card,
    'cards', (select coalesce(sum((e ->> 'quantity')::int), 0) from jsonb_each(coalesce(data -> 'zones', '{}'::jsonb)) z, jsonb_array_elements(case when jsonb_typeof(z.value) = 'array' then z.value else '[]'::jsonb end) e where (e ->> 'quantity') ~ '^[0-9]+$'),
    'has_primer', coalesce(length(data ->> 'primer'), 0) > 0,
    'owner_name', owner_name,
    'likes', likes,
    'liked', liked,
    'published_at', public_at,
    'updated_at', updated_at
  )), '[]'::jsonb) into result
  from page;
  return result;
end;
$$;

grant execute on function deckbuilder_public_decks(text, text[], text, text, integer) to anon, authenticated;

-- Likes (or un-likes) a public deck. Returns its like count after.
create or replace function deckbuilder_like_deck(p_token text, p_like boolean) returns integer
language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  n integer;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if not exists (select 1 from deckbuilder_deck_shares where token = p_token and public_at is not null) then
    raise exception 'not a public deck';
  end if;
  if p_like then
    insert into deckbuilder_deck_likes (token, user_id) values (p_token, auth.uid()) on conflict do nothing;
  else
    delete from deckbuilder_deck_likes where token = p_token and user_id = auth.uid();
  end if;
  select count(*) into n from deckbuilder_deck_likes where token = p_token;
  return n;
end;
$$;

grant execute on function deckbuilder_like_deck(text, boolean) to authenticated;

-- 4. The share link's read, now with the public page's details. Same stripping as before.
create or replace function deckbuilder_shared_deck(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  result jsonb;
begin
  select jsonb_build_object(
    'game_id', d.game_id,
    'data', d.data - 'shareToken' - 'locked' - 'notes' - 'matchupPlans' - 'folder' - 'versions',
    'updated_at', d.updated_at,
    'owner_name', nullif(trim(coalesce(pr.display_name, '')), ''),
    'public', sh.public_at is not null,
    'likes', (select count(*) from deckbuilder_deck_likes l where l.token = sh.token),
    'liked', exists (select 1 from deckbuilder_deck_likes l where l.token = sh.token and l.user_id = auth.uid())
  ) into result
  from deckbuilder_deck_shares sh
  join deckbuilder_decks d on d.user_id = sh.user_id and d.id = sh.deck_id
  left join deckbuilder_profiles pr on pr.user_id = sh.user_id
  where sh.token = p_token;
  return result;
end;
$$;

grant execute on function deckbuilder_shared_deck(text) to anon, authenticated;
