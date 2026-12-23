-- ============================================================================
-- DESTRUCTIVE — fully removes the Christmas 2026 gift, INCLUDING the couples'
-- journals. Photos in the gift-photos bucket must be emptied first in
-- Dashboard → Storage (Supabase blocks deleting objects via SQL).
-- Nothing else in GoXplora depends on these objects.
-- ============================================================================
begin;
drop policy if exists gift_photos_admin_shared_select on storage.objects;
drop policy if exists gift_photos_member_select on storage.objects;
drop policy if exists gift_photos_member_insert on storage.objects;
drop policy if exists gift_photos_member_update on storage.objects;
drop policy if exists gift_photos_member_delete on storage.objects;
-- 007 (third collection) needs no separate rollback: it only widens two checks and adds a column on gift_adventures, dropped below.
drop table if exists public.gift_book_designs;
drop function if exists public.gift_book_unlocked(uuid), public.gift_get_book_design(uuid), public.gift_save_book_design(uuid, jsonb);
drop table if exists public.gift_journal, public.gift_progress, public.gift_members,
  public.gift_card_tokens, public.gift_collections cascade;
drop function if exists public.gift_get_sharing(uuid), public.gift_set_sharing(uuid, boolean),
  public.gift_admin_shared_list(), public.gift_admin_shared_collection(uuid), public.gift_storage_shared(text);
drop function if exists public.gift_reveal(text, boolean), public.gift_join(text), public.gift_my_collections(),
  public.gift_collection(uuid), public.gift_adventure(uuid, text), public.gift_book(uuid),
  public.gift_admin_preview(text), public.gift_storage_member(text), public.gift_is_revealed(uuid, text);
drop function if exists public.gift_adventure_json(public.gift_adventures);
drop table if exists public.gift_adventures cascade;
drop function if exists public.gift_is_member(uuid), public.gift_is_admin();
-- delete from storage.buckets where id = 'gift-photos';   -- after emptying it
commit;
