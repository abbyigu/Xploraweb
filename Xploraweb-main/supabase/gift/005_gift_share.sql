-- ============================================================================
-- GoXplora gift — opt-in sharing with the memory-book keeper (Ariel).
--
-- A couple can switch "share my memories for the book" on or off. While it is
-- OFF, nobody but the couple can read their journal or photos (unchanged).
-- While it is ON, an admin can read that one collection's journal entries and
-- sign photo URLs for it. Turning it off hides everything again immediately.
--
-- Additive and idempotent: one new column on gift_collections, new functions,
-- one new storage policy. No existing function or policy is changed.
-- Run after 001 (and the seed). Safe to run more than once.
-- ============================================================================

alter table public.gift_collections
  add column if not exists shared_with_curator boolean not null default false,
  add column if not exists shared_at timestamptz;

-- ----------------------------------------------------------- member side ---

create or replace function public.gift_get_sharing(p_collection uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if not public.gift_is_member(p_collection) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  return coalesce((select shared_with_curator from public.gift_collections where id = p_collection), false);
end;
$$;

create or replace function public.gift_set_sharing(p_collection uuid, p_share boolean)
returns boolean language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.gift_is_member(p_collection) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  update public.gift_collections
     set shared_with_curator = coalesce(p_share, false),
         shared_at = case when coalesce(p_share, false) then now() else null end
   where id = p_collection;
  return coalesce(p_share, false);
end;
$$;

-- ------------------------------------------------------------ admin side ---

-- Only collections whose couple has switched sharing on.
create or replace function public.gift_admin_shared_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.gift_is_admin() then
    raise exception 'not_admin' using errcode = 'P0001';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', c.id, 'title', c.title, 'theme', c.theme, 'shared_at', c.shared_at,
             'completed_count', (select count(*) from public.gift_journal j
                                  where j.collection_id = c.id and j.completed))
           order by c.title)
    from public.gift_collections c
    where c.shared_with_curator), '[]'::jsonb);
end;
$$;

-- One shared collection's journal entries (refused unless the couple shared it).
create or replace function public.gift_admin_shared_collection(p_collection uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_col public.gift_collections;
begin
  if not public.gift_is_admin() then
    raise exception 'not_admin' using errcode = 'P0001';
  end if;
  select * into v_col from public.gift_collections where id = p_collection;
  if not found or not v_col.shared_with_curator then
    raise exception 'not_shared' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'collection', jsonb_build_object('id', v_col.id, 'title', v_col.title, 'theme', v_col.theme, 'shared_at', v_col.shared_at),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
               'number', a.number, 'adventure_id', a.id, 'title', a.title, 'area', a.area,
               'art_path', a.art_path, 'completed', j.completed, 'completed_on', j.completed_on,
               'favorite_memory', j.favorite_memory, 'favorite_discovery', j.favorite_discovery,
               'notes', j.notes, 'photo_uploads', j.photo_uploads)
             order by a.number)
      from public.gift_journal j
      join public.gift_adventures a on a.id = j.adventure_id
      where j.collection_id = v_col.id), '[]'::jsonb));
end;
$$;

-- Photos: admins may read (never write) a photo only while its collection is shared.
create or replace function public.gift_storage_shared(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_id uuid;
begin
  begin
    v_id := split_part(p_name, '/', 1)::uuid;
  exception when others then
    return false;
  end;
  return public.gift_is_admin()
     and coalesce((select shared_with_curator from public.gift_collections where id = v_id), false);
end;
$$;

revoke all on function public.gift_get_sharing(uuid), public.gift_set_sharing(uuid, boolean),
                       public.gift_admin_shared_list(), public.gift_admin_shared_collection(uuid),
                       public.gift_storage_shared(text) from public, anon;
grant execute on function public.gift_get_sharing(uuid), public.gift_set_sharing(uuid, boolean),
                          public.gift_admin_shared_list(), public.gift_admin_shared_collection(uuid),
                          public.gift_storage_shared(text) to authenticated;

drop policy if exists gift_photos_admin_shared_select on storage.objects;
create policy gift_photos_admin_shared_select on storage.objects for select to authenticated
  using (bucket_id = 'gift-photos' and public.gift_storage_shared(name));
