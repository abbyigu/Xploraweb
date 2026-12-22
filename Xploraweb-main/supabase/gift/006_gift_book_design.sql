-- ============================================================================
-- GoXplora gift — memory-book designer.
--
-- 1. A couple's book design (page order, layouts, crops, text edits, print
--    settings) is saved in one JSON document per collection.
-- 2. Original full-size photos are kept next to the resized ones, so the
--    print files can use them. The photo bucket's size limit goes from 8 MB
--    to 30 MB for that.
--
-- Same privacy rules as before: members of the collection can read and save
-- their design (once all 12 adventures are remembered, like the book itself);
-- an admin can READ it only while the couple's "share my memories" switch is
-- on. There is no direct table access for anyone.
--
-- Additive and idempotent. Run after 001, the seed and 005. Safe to run twice.
-- ============================================================================

update storage.buckets set file_size_limit = 31457280 where id = 'gift-photos';

create table if not exists public.gift_book_designs (
  collection_id uuid primary key references public.gift_collections(id) on delete cascade,
  design        jsonb not null,
  updated_at    timestamptz not null default now(),
  updated_by    uuid
);
alter table public.gift_book_designs enable row level security;   -- no policies: functions only
revoke all on public.gift_book_designs from public, anon, authenticated;

-- Same rule gift_book() uses: all 12 adventures remembered.
create or replace function public.gift_book_unlocked(p_collection uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select (select count(*) from public.gift_journal j
            join public.gift_progress p using (collection_id, adventure_id)
           where j.collection_id = p_collection and j.completed) >= 12;
$$;

create or replace function public.gift_get_book_design(p_collection uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if public.gift_is_member(p_collection) then
    if not public.gift_book_unlocked(p_collection) then
      raise exception 'book_locked' using errcode = 'P0001';
    end if;
  elsif public.gift_is_admin() then
    if not coalesce((select shared_with_curator from public.gift_collections where id = p_collection), false) then
      raise exception 'not_shared' using errcode = 'P0001';
    end if;
  else
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  return (select jsonb_build_object('design', design, 'updated_at', updated_at)
            from public.gift_book_designs where collection_id = p_collection);
end;
$$;

create or replace function public.gift_save_book_design(p_collection uuid, p_design jsonb)
returns timestamptz language plpgsql volatile security definer set search_path = public as $$
declare v_at timestamptz := now();
begin
  if not public.gift_is_member(p_collection) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  if not public.gift_book_unlocked(p_collection) then
    raise exception 'book_locked' using errcode = 'P0001';
  end if;
  if p_design is null or jsonb_typeof(p_design) <> 'object' or not (p_design ? 'v') then
    raise exception 'invalid_design' using errcode = 'P0001';
  end if;
  if octet_length(p_design::text) > 262144 then
    raise exception 'design_too_large' using errcode = 'P0001';
  end if;
  insert into public.gift_book_designs (collection_id, design, updated_at, updated_by)
  values (p_collection, p_design, v_at, auth.uid())
  on conflict (collection_id) do update
    set design = excluded.design, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  return v_at;
end;
$$;

revoke all on function public.gift_book_unlocked(uuid), public.gift_get_book_design(uuid),
                       public.gift_save_book_design(uuid, jsonb) from public, anon;
grant execute on function public.gift_book_unlocked(uuid), public.gift_get_book_design(uuid),
                          public.gift_save_book_design(uuid, jsonb) to authenticated;
