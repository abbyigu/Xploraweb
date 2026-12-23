-- ============================================================================
-- GoXplora gift — room for a third collection ("The Good Life", cards G01–G12).
--
-- Additive and safe to re-run. It changes no existing row, token or invite:
--   1. card IDs may now also start with G (M01…T12 stay exactly as they are);
--   2. collections may use the new 'teal' theme (plum / olive are unchanged);
--   3. adventures get an optional "reveal text" paragraph, shown on the card
--      page after the envelope opens (existing cards leave it empty).
-- Run this BEFORE the updated private seed file.
-- ============================================================================

alter table public.gift_adventures drop constraint if exists gift_adventures_id_check;
alter table public.gift_adventures
  add constraint gift_adventures_id_check check (id ~ '^[MTG](0[1-9]|1[0-2])$');

alter table public.gift_collections drop constraint if exists gift_collections_theme_check;
alter table public.gift_collections
  add constraint gift_collections_theme_check check (theme in ('plum', 'olive', 'teal'));

alter table public.gift_adventures add column if not exists reveal_text text;

-- Same payload as before, plus reveal_text.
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
    'dietary_note', a.dietary_note, 'art_path', a.art_path,
    'reveal_text', a.reveal_text
  );
$$;
revoke all on function public.gift_adventure_json(public.gift_adventures) from public, anon, authenticated;
