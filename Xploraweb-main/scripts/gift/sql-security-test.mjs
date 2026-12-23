// Security test for the gift migration: runs 001 + 002 (twice, for idempotency)
// against an in-process Postgres with Supabase-like auth/storage stubs.
//   npm run test:gift-sql
import { PGlite } from '@electric-sql/pglite';
import { existsSync } from 'fs';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = join(ROOT, 'supabase/gift') + '/';
const db = new PGlite();
const src = JSON.parse(readFileSync(join(ROOT, 'gift-data/private/GoXplora_24_Adventures.json'), 'utf-8'));

await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean,
    file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid default gen_random_uuid() primary key, bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant usage on schema storage, auth, public to anon, authenticated;
  grant select, insert, update, delete on storage.objects to authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  create table public.profiles (id uuid primary key, is_admin boolean default false);
  grant select on public.profiles to authenticated;
  insert into auth.users values
    ('11111111-1111-1111-1111-111111111111','sister@x'),
    ('22222222-2222-2222-2222-222222222222','gf@x'),
    ('33333333-3333-3333-3333-333333333333','aunt@x'),
    ('44444444-4444-4444-4444-444444444444','stranger@x'),
    ('55555555-5555-5555-5555-555555555555','mom@x'),
    ('66666666-6666-6666-6666-666666666666','dad@x'),
    ('99999999-9999-9999-9999-999999999999','ariel@x');
  insert into public.profiles values ('99999999-9999-9999-9999-999999999999', true);
`);

const SEED = join(ROOT, 'gift-data/private/002_gift_seed.sql');
const hasThird = existsSync(join(ROOT, 'gift-data/private/GoXplora_Good_Life.json'));
// Production order: 001, 007 (widens the id/theme checks, adds reveal_text), then the seed.
// Every file runs twice → idempotency check. (001 is not re-run after 007: it would restore the old payload function.)
for (const f of [DIR + '001_gift_schema.sql', DIR + '001_gift_schema.sql', DIR + '007_gift_third_collection.sql', DIR + '007_gift_third_collection.sql', SEED, SEED]) {
  await db.exec(readFileSync(f, 'utf-8'));
}

// 005: opt-in sharing with the memory-book keeper (run twice → idempotent).
for (const f of [DIR + '005_gift_share.sql', DIR + '005_gift_share.sql']) await db.exec(readFileSync(f, 'utf-8'));

for (const f of [DIR + '006_gift_book_design.sql', DIR + '006_gift_book_design.sql']) await db.exec(readFileSync(f, 'utf-8'));


let pass = 0, fail = 0;
const ok = (cond, msg) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); };
async function as(user, sql, params = []) {
  await db.exec(`reset role; select set_config('request.jwt.sub', '${user ?? ''}', false); set role ${user ? 'authenticated' : 'anon'};`);
  try { return { rows: (await db.query(sql, params)).rows }; }
  catch (e) { return { error: e.message }; }
  finally { await db.exec('reset role;'); }
}
const SIS = '11111111-1111-1111-1111-111111111111', GF = '22222222-2222-2222-2222-222222222222',
      AUNT = '33333333-3333-3333-3333-333333333333', STR = '44444444-4444-4444-4444-444444444444',
      ADMIN = '99999999-9999-9999-9999-999999999999';

const counts = (await db.query(`select (select count(*) from gift_adventures) a, (select count(*) from gift_collections) c, (select count(*) from gift_card_tokens) t`)).rows[0];
const WANT = hasThird ? 36 : 24, WANTC = hasThird ? 3 : 2;
ok(counts.a == WANT && counts.c == WANTC && counts.t == WANT, `seed idempotent: ${JSON.stringify(counts)}`);

const tok = Object.fromEntries((await db.query(`select adventure_id, token from gift_card_tokens`)).rows.map(r => [r.adventure_id, r.token]));
const cols = Object.fromEntries((await db.query(`select collection_key, id, invite_code from gift_collections`)).rows.map(r => [r.collection_key, r]));
const M = cols['montreal-for-two'], T = cols['townships-montreal-for-two'];

// verbatim check
const m05 = (await db.query(`select * from gift_adventures where id='M05'`)).rows[0];
const m05src = src.collections[0].adventures[4];
ok(JSON.stringify(m05.route) === JSON.stringify(m05src.route) && m05.title === m05src.title && m05.check_before_leaving === m05src.check_before_leaving, 'M05 stored verbatim');

// anon direct table access blocked
ok(!!(await as(null, 'select * from gift_adventures')).error, 'anon cannot read gift_adventures');
ok(!!(await as(STR, 'select * from gift_adventures')).error, 'signed-in stranger cannot read gift_adventures');
ok(!!(await as(STR, 'select * from gift_card_tokens')).error, 'stranger cannot list tokens');

// admin scan does not mark revealed
let r = await as(ADMIN, 'select gift_reveal($1) j', [tok.M07]);
ok(r.rows?.[0].j.admin_preview === true && r.rows[0].j.adventure.id === 'M07', 'admin scan previews M07');
ok((await db.query(`select count(*) n from gift_progress`)).rows[0].n == 0, 'admin scan did not mark revealed');

// peek without marking
r = await as(null, 'select gift_reveal($1, false) j', [tok.M07]);
ok(r.rows?.[0].j.first_reveal === true && (await db.query(`select count(*) n from gift_progress`)).rows[0].n == 0, 'peek (p_mark=false) does not mark revealed');
// anon reveal
r = await as(null, 'select gift_reveal($1) j', [tok.M07]);
ok(r.rows?.[0].j.first_reveal === true && r.rows[0].j.adventure.title === src.collections[0].adventures[6].title, 'anon first scan reveals M07');
r = await as(null, 'select gift_reveal($1) j', [tok.M07]);
ok(r.rows?.[0].j.first_reveal === false, 'repeat scan is not a first reveal');
ok((await db.query(`select count(*) n from gift_progress`)).rows[0].n == 1, 'repeat scan did not duplicate progress');
ok(!!(await as(null, 'select gift_reveal($1)', ['M07'])).error, 'printed ID alone is not a token');
ok(!!(await as(null, 'select gift_reveal($1)', ['0'.repeat(32)])).error, 'unknown token rejected');

// join
ok(!!(await as(null, 'select gift_join($1)', [M.invite_code])).error, 'anon cannot join');
ok(!(await as(SIS, 'select gift_join($1)', [M.invite_code])).error, 'sister joins Art of Us');
ok(!(await as(GF, 'select gift_join($1)', [M.invite_code])).error, 'girlfriend joins Art of Us');
r = await as(SIS, 'select gift_join($1) j', [M.invite_code]);
ok(r.rows?.[0].j.already_member === true, 're-join is harmless');
r = await as(STR, 'select gift_join($1)', [M.invite_code]);
ok(r.error?.includes('collection_full'), 'third person blocked (collection_full)');
ok(!(await as(AUNT, 'select gift_join($1)', [T.invite_code])).error, 'aunt joins Off the Slopes');

// collection view
r = await as(SIS, 'select gift_collection($1) j', [M.id]);
const tiles = r.rows?.[0].j.tiles ?? [];
const sealed = tiles.find(t => t.number === 1), opened = tiles.find(t => t.number === 7);
ok(tiles.length === 12, 'collection has 12 tiles');
ok(sealed.state === 'sealed' && !('title' in sealed) && !('id' in sealed) && Object.keys(sealed).sort().join() === 'envelope_clue,number,state', 'sealed tile exposes only number + clue');
ok(opened.state === 'revealed' && opened.title === src.collections[0].adventures[6].title, 'revealed tile shows title');
ok(!!(await as(AUNT, 'select gift_collection($1)', [M.id])).error, 'aunt cannot view Art of Us collection');
ok(!!(await as(STR, 'select gift_adventure($1,$2)', [M.id, 'M07'])).error, 'stranger cannot open M07 via collection');
ok(!!(await as(SIS, 'select gift_adventure($1,$2)', [M.id, 'M01'])).error, 'member cannot open a sealed adventure');
ok(!!(await as(SIS, 'select gift_adventure($1,$2)', [M.id, 'T01'])).error, 'member cannot open other collection adventure');
ok(!(await as(SIS, 'select gift_adventure($1,$2)', [M.id, 'M07'])).error, 'member opens revealed M07');

// journal RLS
ok(!(await as(SIS, `insert into gift_journal (collection_id, adventure_id, favorite_memory) values ($1,'M07','popcorn')`, [M.id])).error, 'member writes journal for revealed adventure');
ok(!!(await as(SIS, `insert into gift_journal (collection_id, adventure_id) values ($1,'M01')`, [M.id])).error, 'journal blocked for sealed adventure');
r = await as(SIS, `insert into gift_journal (collection_id, adventure_id) values ($1,'M07')`, [M.id]); ok(/duplicate|unique/i.test(r.error ?? ''), 'duplicate journal row blocked: ' + r.error);
r = await as(AUNT, `select * from gift_journal`);
ok(r.rows?.length === 0, 'aunt sees no Art of Us journal rows');
r = await as(AUNT, `update gift_journal set notes='x' where collection_id=$1 returning 1`, [M.id]);
ok((r.rows?.length ?? 0) === 0, 'aunt cannot update Art of Us journal');
r = await as(GF, `select favorite_memory from gift_journal`);
ok(r.rows?.[0]?.favorite_memory === 'popcorn', 'partner sees shared journal');
ok(!!(await as(null, `select * from gift_journal`)).error, 'anon cannot read journals');

// storage RLS
ok(!(await as(SIS, `insert into storage.objects (bucket_id, name) values ('gift-photos', $1)`, [`${M.id}/M07/a.jpg`])).error, 'member uploads photo into own collection');
ok(!!(await as(AUNT, `insert into storage.objects (bucket_id, name) values ('gift-photos', $1)`, [`${M.id}/M07/b.jpg`])).error, 'aunt cannot upload into Art of Us');
r = await as(AUNT, `select name from storage.objects where bucket_id='gift-photos'`);
ok(r.rows?.length === 0, 'aunt cannot see Art of Us photos');
ok(!!(await as(SIS, `insert into storage.objects (bucket_id, name) values ('gift-photos', 'not-a-uuid/x.jpg')`)).error, 'bad photo path rejected');

// book lock
ok((await as(SIS, 'select gift_book($1)', [M.id])).error?.includes('book_locked'), 'book locked before 12/12');
await db.exec(`insert into gift_progress (collection_id, adventure_id) select '${M.id}', id from gift_adventures where collection_key='montreal-for-two' on conflict do nothing;
  insert into gift_journal (collection_id, adventure_id, completed, completed_on) select '${M.id}', id, true, current_date from gift_adventures where collection_key='montreal-for-two'
  on conflict (collection_id, adventure_id) do update set completed = true;`);
r = await as(SIS, 'select gift_book($1) j', [M.id]);
ok(r.rows?.[0].j.entries.length === 12, 'book unlocks at 12/12 with 12 entries');
ok(!!(await as(AUNT, 'select gift_book($1)', [M.id])).error, 'aunt cannot read Art of Us book');
r = await as(SIS, 'select gift_collection($1) j', [M.id]);
ok(r.rows?.[0].j.book_unlocked === true && r.rows[0].j.completed_count === 12, 'collection reports 12/12 + unlocked');

// admin preview
ok(!(await as(ADMIN, 'select gift_admin_preview($1)', ['T12'])).error, 'admin previews T12');
ok(!!(await as(SIS, 'select gift_admin_preview($1)', ['T12'])).error, 'non-admin cannot use admin preview');

// opt-in sharing with the admin (005)
ok(!(await as(SIS, 'select gift_get_sharing($1) s', [M.id])).error && (await as(SIS, 'select gift_get_sharing($1) s', [M.id])).rows[0].s === false, 'sharing is OFF by default');
ok((await as(ADMIN, 'select gift_admin_shared_list() j')).rows[0].j.length === 0, 'admin sees no shared collections by default');
ok((await as(ADMIN, 'select gift_admin_shared_collection($1)', [M.id])).error?.includes('not_shared'), 'admin cannot read an unshared collection');
r = await as(ADMIN, `select name from storage.objects where bucket_id='gift-photos'`);
ok(r.rows?.length === 0, 'admin cannot see unshared photos');
ok(!!(await as(AUNT, 'select gift_set_sharing($1, true)', [M.id])).error, 'aunt cannot switch sharing on for Art of Us');
ok(!!(await as(STR, 'select gift_get_sharing($1)', [M.id])).error, 'stranger cannot read sharing state');
ok(!!(await as(null, 'select gift_set_sharing($1, true)', [M.id])).error, 'anon cannot set sharing');
ok(!!(await as(SIS, 'select gift_admin_shared_list()')).error, 'non-admin cannot call admin list');
ok(!!(await as(SIS, 'select gift_admin_shared_collection($1)', [M.id])).error, 'member cannot call admin read');

ok((await as(GF, 'select gift_set_sharing($1, true) s', [M.id])).rows?.[0].s === true, 'partner switches sharing on');
r = await as(ADMIN, 'select gift_admin_shared_list() j');
ok(r.rows[0].j.length === 1 && r.rows[0].j[0].id === M.id, 'admin sees only the shared collection (not Off the Slopes)');
r = await as(ADMIN, 'select gift_admin_shared_collection($1) j', [M.id]);
ok(r.rows?.[0].j.entries.length === 12 && r.rows[0].j.entries.some(e => e.favorite_memory === 'popcorn'), 'admin reads shared journal entries');
ok(!!(await as(ADMIN, 'select gift_admin_shared_collection($1)', [T.id])).error, 'admin still cannot read the unshared collection');
r = await as(ADMIN, `select name from storage.objects where bucket_id='gift-photos'`);
ok(r.rows?.length === 1, 'admin can see shared photos');
ok(!!(await as(ADMIN, `insert into storage.objects (bucket_id, name) values ('gift-photos', $1)`, [`${M.id}/M07/c.jpg`])).error, 'admin cannot upload into a shared collection');
r = await as(AUNT, `select name from storage.objects where bucket_id='gift-photos'`);
ok(r.rows?.length === 0, 'sharing does not expose photos to other couples');
r = await as(ADMIN, `select * from gift_journal`);
ok(!!r.error || r.rows?.length === 0, 'admin has no direct table access to journals');

ok((await as(SIS, 'select gift_set_sharing($1, false) s', [M.id])).rows?.[0].s === false, 'member switches sharing off');
ok((await as(ADMIN, 'select gift_admin_shared_collection($1)', [M.id])).error?.includes('not_shared'), 'admin loses access immediately after switch-off');
r = await as(ADMIN, `select name from storage.objects where bucket_id='gift-photos'`);
ok(r.rows?.length === 0, 'admin loses photo access after switch-off');

// memory-book designer (006)
const DES = JSON.stringify({ v: 1, title: 'Our book' });
ok((await as(SIS, 'select gift_get_book_design($1) j', [M.id])).rows?.[0].j === null, 'no saved design yet → null');
ok(!!(await as(STR, 'select gift_get_book_design($1)', [M.id])).error, 'stranger cannot read a design');
ok(!!(await as(AUNT, 'select gift_save_book_design($1, $2::jsonb)', [M.id, DES])).error, 'another couple cannot save a design');
ok(!!(await as(null, 'select gift_save_book_design($1, $2::jsonb)', [M.id, DES])).error, 'anon cannot save a design');
ok(!!(await as(ADMIN, 'select gift_save_book_design($1, $2::jsonb)', [M.id, DES])).error, 'admin cannot save a design (read-only)');
ok(!!(await as(SIS, 'select gift_save_book_design($1, $2::jsonb)', [M.id, '[]'])).error, 'a design must be an object with a version');
ok(!!(await as(SIS, 'select gift_save_book_design($1, $2::jsonb)', [M.id, JSON.stringify({ v: 1, pad: 'x'.repeat(270000) })])).error, 'an oversized design is refused');
ok(!(await as(SIS, 'select gift_save_book_design($1, $2::jsonb)', [M.id, DES])).error, 'member saves a design');
ok((await as(GF, 'select gift_get_book_design($1) j', [M.id])).rows?.[0].j.design.title === 'Our book', 'partner reads the same design');
ok(!!(await as(ADMIN, 'select gift_get_book_design($1)', [M.id])).error, 'admin cannot read the design while sharing is off');
ok(!!(await as(SIS, 'select * from gift_book_designs')).error, 'no direct table access to designs');
await as(SIS, 'select gift_set_sharing($1, true)', [M.id]);
ok((await as(ADMIN, 'select gift_get_book_design($1) j', [M.id])).rows?.[0].j.design.title === 'Our book', 'admin reads the design while shared');
await as(SIS, 'select gift_set_sharing($1, false)', [M.id]);
ok(!!(await as(ADMIN, 'select gift_get_book_design($1)', [M.id])).error, 'admin loses the design when sharing is switched off');
r = await as(AUNT, 'select gift_get_book_design($1)', [T.id]);
ok(r.error?.includes('book_locked'), 'the design is locked until all 12 adventures are remembered');
r = await as(AUNT, 'select gift_save_book_design($1, $2::jsonb)', [T.id, DES]);
ok(r.error?.includes('book_locked'), 'a design cannot be saved before the book unlocks');
ok((await db.query(`select file_size_limit from storage.buckets where id='gift-photos'`)).rows[0].file_size_limit == 31457280, 'photo bucket allows 30 MB originals');

// third collection (only when the private file is present)
if (hasThird) {
  const MOM = '55555555-5555-5555-5555-555555555555', DAD = '66666666-6666-6666-6666-666666666666';
  const G = cols['the-good-life'];
  ok(!!G, 'third collection is seeded with the teal theme: ' + (await db.query(`select theme from gift_collections where collection_key='the-good-life'`)).rows[0]?.theme);
  ok((await db.query(`select count(*) n from gift_card_tokens where adventure_id like 'G%'`)).rows[0].n == 12, '12 tokens for the third collection');
  ok(!!(await db.query(`insert into gift_adventures (id, number, title, area, category, envelope_clue, best_season, duration_estimate, budget_cad_for_two_estimate, transport, route, couple_challenge, memory_prompt, check_before_leaving) values ('X01',1,'t','a','c','e','s','d','b','t','[]','c','m','k')`).catch(() => null)) === false, 'unknown card ID prefix is still rejected');
  ok(!(await as(MOM, 'select gift_join($1)', [G.invite_code])).error, 'mom joins');
  ok(!(await as(DAD, 'select gift_join($1)', [G.invite_code])).error, 'dad joins');
  ok(!!(await as(SIS, 'select gift_join($1)', [G.invite_code])).error, 'a third person cannot join the parents’ collection');
  ok(!!(await as(MOM, 'select gift_collection($1)', [M.id])).error, 'mom cannot see Art of Us');
  ok(!!(await as(SIS, 'select gift_collection($1)', [G.id])).error, 'sister cannot see the parents’ collection');
  ok(!!(await as(STR, 'select gift_collection($1)', [G.id])).error, 'stranger cannot see the parents’ collection');
  r = await as(MOM, 'select gift_collection($1) j', [G.id]);
  const gt = r.rows?.[0].j.tiles ?? [];
  ok(gt.length === 12 && gt.every(t => t.state === 'sealed' ? Object.keys(t).sort().join() === 'envelope_clue,number,state' : true), 'parents see 12 tiles; sealed ones expose only number + clue');
  ok(!!(await as(MOM, 'select gift_adventure($1,$2)', [G.id, 'G01'])).error, 'parents cannot open a sealed card');
  const gtok = (await db.query(`select token from gift_card_tokens where adventure_id='G01'`)).rows[0].token;
  r = await as(MOM, 'select gift_reveal($1, true) j', [gtok]);
  ok(!r.error && r.rows[0].j.adventure.id === 'G01' && r.rows[0].j.collection.theme === 'teal', 'scanning a G card reveals it in the teal collection: ' + (r.error ?? ''));
  ok(typeof r.rows?.[0].j.adventure.reveal_text === 'string', 'reveal text is delivered after the reveal');
  // By design the secret card link opens that one card for whoever holds it (same as the printed cards);
  // being a non-member never exposes the collection, journal or book.
  r = await as(STR, 'select gift_reveal($1, false) j', [gtok]);
  ok(!r.error && r.rows[0].j.is_member === false, 'a stranger holding a card link sees that card only, as a non-member');
  ok(!!(await as(STR, 'select gift_book($1)', [G.id])).error, 'stranger cannot read the parents’ book');
  r = await as(SIS, `select count(*) n from gift_journal where collection_id = $1`, [G.id]);
  ok(r.rows[0].n == 0, 'sister sees no journal rows from the parents');
  r = await as(MOM, 'select gift_adventure($1,$2) j', [G.id, 'G01']);
  ok(!r.error && r.rows[0].j.adventure.reveal_text.length > 20, 'a parent opens a revealed G card with its reveal text');
  ok(!!(await as(MOM, 'select gift_adventure($1,$2)', [G.id, 'M07'])).error, 'a parent cannot open an Art of Us card through the parents’ collection');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
