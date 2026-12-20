-- ============================================================================
-- GoXplora • Christmas 2026 gift — "Postcards to Future Memories"
-- 001_gift_schema.sql — tables, row-level security, functions, private bucket
--
-- Safe to re-run: every statement is IF NOT EXISTS / CREATE OR REPLACE /
-- DROP ... IF EXISTS. Run it in Supabase Dashboard → SQL editor, then run
-- gift-data/private/002_gift_seed.sql (kept out of the public repo). Nothing here touches existing GoXplora tables except a
-- read of profiles.is_admin.
--
-- Security model
--   • gift_adventures (editorial content) has NO direct read access. Content
--     only leaves the database through the SECURITY DEFINER functions below.
--   • A QR token (32 hex chars, from gen_random_uuid) reveals exactly one
--     adventure, without sign-in. It never grants access to journals/photos.
--   • Collections, journals and photos require a signed-in member. Members
--     join once with a private invite code (max 2 per collection).
--   • Photos live in the PRIVATE bucket gift-photos under
--     <collection_id>/<adventure_id>/<file>, readable only by members, shown
--     through short-lived signed URLs.
--   • When an admin (profiles.is_admin) scans a card, it is NOT marked
--     revealed — so Ariel can test every QR before wrapping.
-- ============================================================================

-- ---------------------------------------------------------------- tables ---

create table if not exists public.gift_adventures (
  id                          text primary key check (id ~ '^[MT](0[1-9]|1[0-2])$'),
  collection_key              text not null,
  number                      int  not null check (number between 1 and 12),
  title                       text not null,
  area                        text not null,
  category                    text not null,
  envelope_clue               text not null,
  best_season                 text not null,
  duration_estimate           text not null,
  budget_cad_for_two_estimate text not null,
  transport                   text not null,
  route                       jsonb not null,
  couple_challenge            text not null,
  memory_prompt               text not null,
  check_before_leaving        text not null,
  sources                     jsonb not null default '[]'::jsonb,
  dietary_note                text,
  status                      text,
  updated_at                  timestamptz not null default now(),
  unique (collection_key, number)
);

create table if not exists public.gift_collections (
  id              uuid primary key default gen_random_uuid(),
  collection_key  text not null unique,
  title           text not null,
  description     text not null default '',
  theme           text not null check (theme in ('plum', 'olive')),
  invite_code     text not null unique default replace(gen_random_uuid()::text, '-', ''),
  invite_active   boolean not null default true,
  max_members     int not null default 2,
  created_at      timestamptz not null default now()
);

-- One card per adventure. Tokens live in their own table so a leaked token can
-- be replaced (insert a new one, then deactivate the old) without touching
-- progress or journals.
create table if not exists public.gift_card_tokens (
  token         text primary key default replace(gen_random_uuid()::text, '-', ''),
  adventure_id  text not null references public.gift_adventures(id) on delete cascade,
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);
create index if not exists gift_card_tokens_adventure_idx on public.gift_card_tokens(adventure_id);

create table if not exists public.gift_members (
  collection_id uuid not null references public.gift_collections(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  joined_at     timestamptz not null default now(),
  primary key (collection_id, user_id)
);

-- Written only by gift_reveal(); one row per adventure, so repeat scans never
-- duplicate anything.
create table if not exists public.gift_progress (
  collection_id uuid not null references public.gift_collections(id) on delete cascade,
  adventure_id  text not null references public.gift_adventures(id) on delete cascade,
  revealed_at   timestamptz not null default now(),
  primary key (collection_id, adventure_id)
);

-- One journal entry per adventure per collection (shared by the couple).
create table if not exists public.gift_journal (
  collection_id      uuid not null references public.gift_collections(id) on delete cascade,
  adventure_id       text not null references public.gift_adventures(id) on delete cascade,
  completed_on       date,
  favorite_memory    text not null default '' check (char_length(favorite_memory) <= 4000),
  favorite_discovery text not null default '' check (char_length(favorite_discovery) <= 4000),
  notes              text not null default '' check (char_length(notes) <= 8000),
  completed          boolean not null default false,
  -- [{ "path": "<collection>/<adventure>/<uuid>.jpg", "added_at": "..." }]
  photo_uploads      jsonb not null default '[]'::jsonb check (jsonb_typeof(photo_uploads) = 'array' and jsonb_array_length(photo_uploads) <= 12),
  updated_by         uuid references auth.users(id) on delete set null,
  updated_at         timestamptz not null default now(),
  primary key (collection_id, adventure_id)
);

-- Card photo (file name in the public gift-art bucket; unguessable, set by the
-- private seed). Added separately so re-running on an existing install works.
alter table public.gift_adventures add column if not exists art_path text;

alter table public.gift_adventures  enable row level security;
alter table public.gift_collections enable row level security;
alter table public.gift_card_tokens enable row level security;
alter table public.gift_members     enable row level security;
alter table public.gift_progress    enable row level security;
alter table public.gift_journal     enable row level security;

-- Defence in depth: the browser roles get no table privileges except on the
-- journal (which RLS restricts to members).
revoke all on public.gift_adventures, public.gift_collections, public.gift_card_tokens,
              public.gift_members, public.gift_progress, public.gift_journal
  from anon, authenticated;
grant select, insert, update, delete on public.gift_journal to authenticated;

-- --------------------------------------------------------------- helpers ---

create or replace function public.gift_is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.gift_is_member(p_collection uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.gift_members
    where collection_id = p_collection and user_id = auth.uid()
  );
$$;

-- Full adventure payload (everything the activity page renders).
create or replace function public.gift_adventure_json(a public.gift_adventures)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'id', a.id, 'number', a.number, 'title', a.title, 'area', a.area,
    'category', a.category, 'envelope_clue', a.envelope_clue,
    'best_season', a.best_season, 'duration_estimate', a.duration_estimate,
    'budget_cad_for_two_estimate', a.budget_cad_for_two_estimate,
    'transport', a.transport, 'route', a.route,
    'couple_challenge', a.couple_challenge, 'memory_prompt', a.memory_prompt,
    'check_before_leaving', a.check_before_leaving, 'sources', a.sources,
    'dietary_note', a.dietary_note, 'art_path', a.art_path
  );
$$;
revoke all on function public.gift_adventure_json(public.gift_adventures) from public, anon, authenticated;

-- ------------------------------------------------------ public functions ---

-- QR scan. Works signed-out. Returns exactly one adventure. The page calls it
-- with p_mark = false on load (to know whether to show the sealed envelope),
-- then p_mark = true when the letter is opened or skipped.
drop function if exists public.gift_reveal(text);
create or replace function public.gift_reveal(p_token text, p_mark boolean default true)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_adv   public.gift_adventures;
  v_col   public.gift_collections;
  v_first boolean := false;
  v_admin boolean := public.gift_is_admin();
begin
  if p_token is null or p_token !~ '^[0-9a-f]{32}$' then
    raise exception 'invalid_token' using errcode = 'P0001';
  end if;

  select a.* into v_adv
  from public.gift_card_tokens t
  join public.gift_adventures a on a.id = t.adventure_id
  where t.token = p_token and t.active;
  if not found then
    raise exception 'invalid_token' using errcode = 'P0001';
  end if;

  select * into v_col from public.gift_collections where collection_key = v_adv.collection_key;
  if not found then
    raise exception 'invalid_token' using errcode = 'P0001';
  end if;

  if v_admin or not p_mark then
    v_first := not exists (select 1 from public.gift_progress
                           where collection_id = v_col.id and adventure_id = v_adv.id);
  else
    insert into public.gift_progress (collection_id, adventure_id)
    values (v_col.id, v_adv.id)
    on conflict do nothing;
    v_first := found;
  end if;

  return jsonb_build_object(
    'adventure', public.gift_adventure_json(v_adv),
    'collection', jsonb_build_object('id', v_col.id, 'title', v_col.title, 'theme', v_col.theme),
    'first_reveal', v_first,
    'is_member', public.gift_is_member(v_col.id),
    'admin_preview', v_admin
  );
end;
$$;

-- Join a collection with the private invite code (signed in).
create or replace function public.gift_join(p_invite text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_col   public.gift_collections;
  v_count int;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'P0001';
  end if;
  select * into v_col from public.gift_collections
  where invite_code = p_invite and invite_active;
  if not found then
    raise exception 'invalid_invite' using errcode = 'P0001';
  end if;

  if public.gift_is_member(v_col.id) then
    return jsonb_build_object('collection_id', v_col.id, 'already_member', true);
  end if;

  perform 1 from public.gift_collections where id = v_col.id for update;
  select count(*) into v_count from public.gift_members where collection_id = v_col.id;
  if v_count >= v_col.max_members then
    raise exception 'collection_full' using errcode = 'P0001';
  end if;

  insert into public.gift_members (collection_id, user_id) values (v_col.id, auth.uid())
  on conflict do nothing;
  return jsonb_build_object('collection_id', v_col.id, 'already_member', false);
end;
$$;

-- Collections the signed-in user belongs to.
create or replace function public.gift_my_collections()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'theme', c.theme) order by c.collection_key), '[]'::jsonb)
  from public.gift_collections c
  join public.gift_members m on m.collection_id = c.id and m.user_id = auth.uid();
$$;

-- The collection grid. Unopened envelopes expose ONLY number + clue.
create or replace function public.gift_collection(p_collection uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_col   public.gift_collections;
  v_tiles jsonb;
  v_done  int;
begin
  if not public.gift_is_member(p_collection) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  select * into v_col from public.gift_collections where id = p_collection;

  select jsonb_agg(
           case when p.adventure_id is null then
             jsonb_build_object('number', a.number, 'envelope_clue', a.envelope_clue, 'state', 'sealed')
           else
             jsonb_build_object(
               'number', a.number, 'envelope_clue', a.envelope_clue,
               'id', a.id, 'title', a.title, 'area', a.area, 'category', a.category, 'art_path', a.art_path,
               'state', case when coalesce(j.completed, false) then 'completed' else 'revealed' end,
               'revealed_at', p.revealed_at, 'completed_on', j.completed_on,
               'has_draft', j.adventure_id is not null)
           end
           order by a.number),
         count(*) filter (where coalesce(j.completed, false))
    into v_tiles, v_done
  from public.gift_adventures a
  left join public.gift_progress p on p.collection_id = v_col.id and p.adventure_id = a.id
  left join public.gift_journal  j on j.collection_id = v_col.id and j.adventure_id = a.id and p.adventure_id is not null
  where a.collection_key = v_col.collection_key;

  return jsonb_build_object(
    'id', v_col.id, 'title', v_col.title, 'description', v_col.description, 'theme', v_col.theme,
    'tiles', coalesce(v_tiles, '[]'::jsonb), 'completed_count', v_done,
    'total', 12, 'book_unlocked', v_done = 12
  );
end;
$$;

-- A revealed adventure, for members coming from the collection grid.
create or replace function public.gift_adventure(p_collection uuid, p_adventure text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_col public.gift_collections;
  v_adv public.gift_adventures;
begin
  if not public.gift_is_member(p_collection) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  select * into v_col from public.gift_collections where id = p_collection;
  select * into v_adv from public.gift_adventures
  where id = p_adventure and collection_key = v_col.collection_key;
  if not found or not exists (select 1 from public.gift_progress
                              where collection_id = p_collection and adventure_id = p_adventure) then
    raise exception 'not_revealed' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'adventure', public.gift_adventure_json(v_adv),
    'collection', jsonb_build_object('id', v_col.id, 'title', v_col.title, 'theme', v_col.theme),
    'first_reveal', false, 'is_member', true, 'admin_preview', false
  );
end;
$$;

-- Memory book data. Locked until all 12 are completed.
create or replace function public.gift_book(p_collection uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_col  public.gift_collections;
  v_done int;
begin
  if not public.gift_is_member(p_collection) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  select * into v_col from public.gift_collections where id = p_collection;
  select count(*) into v_done from public.gift_journal j
  join public.gift_progress p using (collection_id, adventure_id)
  where j.collection_id = p_collection and j.completed;
  if v_done < 12 then
    raise exception 'book_locked' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'id', v_col.id, 'title', v_col.title, 'theme', v_col.theme,
    'entries', (
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'number', a.number, 'title', a.title, 'area', a.area,
        'completed_on', j.completed_on, 'favorite_memory', j.favorite_memory,
        'favorite_discovery', j.favorite_discovery, 'notes', j.notes,
        'photo_uploads', j.photo_uploads) order by j.completed_on nulls last, a.number)
      from public.gift_journal j
      join public.gift_adventures a on a.id = j.adventure_id
      where j.collection_id = p_collection and j.completed
    )
  );
end;
$$;

-- Admin-only: preview any adventure without touching progress.
create or replace function public.gift_admin_preview(p_adventure text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_adv public.gift_adventures;
  v_col public.gift_collections;
begin
  if not public.gift_is_admin() then
    raise exception 'not_admin' using errcode = 'P0001';
  end if;
  select * into v_adv from public.gift_adventures where id = p_adventure;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  select * into v_col from public.gift_collections where collection_key = v_adv.collection_key;
  return jsonb_build_object(
    'adventure', public.gift_adventure_json(v_adv),
    'collection', jsonb_build_object('id', v_col.id, 'title', v_col.title, 'theme', v_col.theme),
    'first_reveal', true, 'is_member', false, 'admin_preview', true
  );
end;
$$;

revoke all on function public.gift_is_admin(), public.gift_is_member(uuid) from public, anon;
grant execute on function public.gift_is_admin(), public.gift_is_member(uuid) to authenticated;
revoke all on function public.gift_reveal(text, boolean), public.gift_join(text), public.gift_my_collections(),
                       public.gift_collection(uuid), public.gift_adventure(uuid, text),
                       public.gift_book(uuid), public.gift_admin_preview(text) from public;
grant execute on function public.gift_reveal(text, boolean) to anon, authenticated;
grant execute on function public.gift_join(text), public.gift_my_collections(),
                          public.gift_collection(uuid), public.gift_adventure(uuid, text),
                          public.gift_book(uuid), public.gift_admin_preview(text) to authenticated;

-- ------------------------------------------------------- journal RLS -------

drop policy if exists gift_journal_member_select on public.gift_journal;
drop policy if exists gift_journal_member_insert on public.gift_journal;
drop policy if exists gift_journal_member_update on public.gift_journal;
drop policy if exists gift_journal_member_delete on public.gift_journal;

create policy gift_journal_member_select on public.gift_journal
  for select to authenticated using (public.gift_is_member(collection_id));

-- Only for adventures this couple has actually revealed.
create or replace function public.gift_is_revealed(p_collection uuid, p_adventure text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.gift_progress
                 where collection_id = p_collection and adventure_id = p_adventure);
$$;
revoke all on function public.gift_is_revealed(uuid, text) from public, anon;
grant execute on function public.gift_is_revealed(uuid, text) to authenticated;

create policy gift_journal_member_insert on public.gift_journal
  for insert to authenticated with check (
    public.gift_is_member(collection_id)
    and public.gift_is_revealed(collection_id, adventure_id)
  );

create policy gift_journal_member_update on public.gift_journal
  for update to authenticated
  using (public.gift_is_member(collection_id))
  with check (public.gift_is_member(collection_id));

create policy gift_journal_member_delete on public.gift_journal
  for delete to authenticated using (public.gift_is_member(collection_id));

-- ------------------------------------------------------ private photos -----

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gift-photos', 'gift-photos', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Card photos: public read by exact URL only (no listing policy exists, so the
-- bucket can't be browsed). File names carry 64 random bits, so an unopened
-- envelope's photo can't be guessed. Upload the files from gift-data/private/art.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gift-art', 'gift-art', true, 5242880, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = true, allowed_mime_types = excluded.allowed_mime_types;

-- First path segment must be a collection the user belongs to.
create or replace function public.gift_storage_member(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_id uuid;
begin
  begin
    v_id := split_part(p_name, '/', 1)::uuid;
  exception when others then
    return false;
  end;
  return public.gift_is_member(v_id);
end;
$$;
revoke all on function public.gift_storage_member(text) from public, anon;
grant execute on function public.gift_storage_member(text) to authenticated;

drop policy if exists gift_photos_member_select on storage.objects;
drop policy if exists gift_photos_member_insert on storage.objects;
drop policy if exists gift_photos_member_update on storage.objects;
drop policy if exists gift_photos_member_delete on storage.objects;

create policy gift_photos_member_select on storage.objects for select to authenticated
  using (bucket_id = 'gift-photos' and public.gift_storage_member(name));
create policy gift_photos_member_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'gift-photos' and public.gift_storage_member(name));
create policy gift_photos_member_update on storage.objects for update to authenticated
  using (bucket_id = 'gift-photos' and public.gift_storage_member(name));
create policy gift_photos_member_delete on storage.objects for delete to authenticated
  using (bucket_id = 'gift-photos' and public.gift_storage_member(name));
