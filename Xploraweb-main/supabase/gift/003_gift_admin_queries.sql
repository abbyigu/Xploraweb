-- ============================================================================
-- GoXplora gift — admin queries (run one block at a time in the SQL editor).
-- Nothing here runs automatically.
-- ============================================================================

-- 1) EXPORT FOR QR PRINTING — download the result as CSV, save it as
--    gift-data/cards-export.csv, then run: node scripts/gift/export-qr.mjs
select a.id as adventure_id, a.title, a.collection_key, t.token,
       'https://www.goxplora.ca/g/' || t.token as url
from public.gift_card_tokens t
join public.gift_adventures a on a.id = t.adventure_id
where t.active
order by a.collection_key desc, a.number;

-- 2) INVITE LINKS — send each couple their own link (both partners use the same one).
select collection_key, title,
       'https://www.goxplora.ca/gift/join/' || invite_code as invite_link,
       (select count(*) from public.gift_members m where m.collection_id = c.id) as members
from public.gift_collections c order by collection_key desc;

-- 3) RESET TEST REVEALS before wrapping (only needed if a non-admin account
--    scanned cards while testing). Journals are untouched unless you also
--    uncomment the second line.
-- delete from public.gift_progress;
-- delete from public.gift_journal;

-- 4) CLOSE INVITES once both partners have joined (optional, recommended).
-- update public.gift_collections set invite_active = false;

-- 5) REMOVE A MEMBER (e.g. a duplicate account), then re-open the invite.
-- delete from public.gift_members where user_id = (select id from auth.users where email = 'someone@example.com');

-- 6) REPLACE A LEAKED QR TOKEN for one card (the old printed card stops working,
--    so only do this if you're reprinting that card).
-- insert into public.gift_card_tokens (adventure_id) values ('M07');
-- update public.gift_card_tokens set active = false
--   where adventure_id = 'M07' and token <> (select token from public.gift_card_tokens
--     where adventure_id = 'M07' order by created_at desc limit 1);
