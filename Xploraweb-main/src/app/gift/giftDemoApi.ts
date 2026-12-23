// Sample-data API for LOCAL PREVIEW ONLY (VITE_GIFT_DEMO=1). Production builds
// never include this file: giftApi.ts only imports it behind that build flag.
// In the demo, /g/M07 (the printed ID) stands in for a real QR token.
// Loaded from the git-ignored private folder; empty if it isn't there.
const found = import.meta.glob('../../../gift-data/private/GoXplora_{24_Adventures,Good_Life}.json', { eager: true, import: 'default' });
type DemoCollection = { id: string; title: string; description: string; adventures: (GiftAdventure & { number: number })[] };
const catalog = {
  collections: Object.values(found).flatMap((f) => (f as { collections: DemoCollection[] }).collections),
};
import {
  GiftError, type BookView, type CollectionView, type GiftAdventure, type GiftTheme,
  type JournalEntry,
} from './giftTypes';
import type { GiftApi } from './giftApi';

// Card photos for the preview, from the private folder (empty if absent).
const artFiles = import.meta.glob('../../../gift-data/private/art/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const artManifest = (Object.values(import.meta.glob('../../../gift-data/private/art-manifest.json', { eager: true, import: 'default' }))[0] ?? {}) as Record<string, string>;
const artByName = Object.fromEntries(Object.entries(artFiles).map(([k, v]) => [k.split('/').pop()!, v]));

const COLS = [
  { id: 'demo-art-of-us', key: 'montreal-for-two', theme: 'plum' as GiftTheme },
  { id: 'demo-off-the-slopes', key: 'townships-montreal-for-two', theme: 'olive' as GiftTheme },
  { id: 'demo-the-good-life', key: 'the-good-life', theme: 'teal' as GiftTheme },
];
const all = catalog.collections.flatMap((c) => {
  const col = COLS.find((x) => x.key === c.id)!;
  return c.adventures.map((a) => ({ adv: { ...(a as unknown as GiftAdventure), art_path: artManifest[a.id] ?? null }, col: { ...col, title: c.title, description: c.description } }));
});

const revealed = new Set(['M02', 'M05', 'M07', 'M11', 'T03', 'T06', 'G02', 'G04', 'G09']);
const journals = new Map<string, JournalEntry>();
const blobs = new Map<string, string>();
const k = (c: string, a: string) => `${c}|${a}`;
journals.set(k('demo-art-of-us', 'M02'), {
  collection_id: 'demo-art-of-us', adventure_id: 'M02', completed_on: '2027-05-16',
  favorite_memory: 'A sample favourite memory for the preview.',
  favorite_discovery: 'A sample discovery.', notes: '', completed: true, photo_uploads: [],
});
journals.set(k('demo-art-of-us', 'M11'), {
  collection_id: 'demo-art-of-us', adventure_id: 'M11', completed_on: '2027-01-30',
  favorite_memory: 'Another sample memory.', favorite_discovery: 'Another sample discovery.',
  notes: '', completed: true, photo_uploads: [],
});

// Keep preview state across reloads in this tab (like the real database would).
const SS = 'gx-demo-state';
try {
  const saved = JSON.parse(sessionStorage.getItem(SS) || 'null');
  if (saved) { saved.revealed.forEach((id: string) => revealed.add(id)); saved.journals.forEach(([key, v]: [string, JournalEntry]) => journals.set(key, v)); }
} catch { /* ignore */ }
function persist() {
  try { sessionStorage.setItem(SS, JSON.stringify({ revealed: [...revealed], journals: [...journals] })); } catch { /* ignore */ }
}

const sharing = new Set<string>();
const designs = new Map<string, { design: unknown; at: string }>();
const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));
function find(id: string) {
  const hit = all.find((x) => x.adv.id === id.toUpperCase());
  if (!hit) throw new GiftError('invalid_token');
  return hit;
}

export const demoApi: GiftApi = {
  async reveal(token, mark) {
    await wait();
    const { adv, col } = find(token);
    const first = !revealed.has(adv.id);
    if (mark) { revealed.add(adv.id); persist(); }
    return { adventure: adv, collection: { id: col.id, title: col.title, theme: col.theme }, first_reveal: first, is_member: true, admin_preview: false };
  },
  async adventure(c, a) {
    await wait();
    const { adv, col } = find(a);
    if (col.id !== c || !revealed.has(adv.id)) throw new GiftError('not_revealed');
    return { adventure: adv, collection: { id: col.id, title: col.title, theme: col.theme }, first_reveal: false, is_member: true, admin_preview: false };
  },
  async join() { await wait(); return { collection_id: 'demo-art-of-us', already_member: false }; },
  async myCollections() {
    return COLS.map((c) => ({ id: c.id, title: catalog.collections.find((x) => x.id === c.key)!.title, theme: c.theme }));
  },
  async collection(id): Promise<CollectionView> {
    await wait();
    const col = COLS.find((c) => c.id === id);
    if (!col) throw new GiftError('not_member');
    const src = catalog.collections.find((x) => x.id === col.key)!;
    const tiles = src.adventures.map((a) => {
      if (!revealed.has(a.id)) return { number: a.number, envelope_clue: a.envelope_clue, state: 'sealed' as const };
      const j = journals.get(k(id, a.id));
      return {
        number: a.number, envelope_clue: a.envelope_clue, id: a.id, title: a.title, area: a.area, category: a.category, art_path: artManifest[a.id] ?? null,
        state: j?.completed ? 'completed' as const : 'revealed' as const, completed_on: j?.completed_on ?? null, has_draft: !!j,
      };
    });
    const done = tiles.filter((t) => t.state === 'completed').length;
    return { id, title: src.title, description: src.description, theme: col.theme, tiles, completed_count: done, total: 12, book_unlocked: done === 12 };
  },
  async book(id): Promise<BookView> {
    const view = await demoApi.collection(id);
    if (!view.book_unlocked) throw new GiftError('book_locked');
    return {
      id, title: view.title, theme: view.theme,
      entries: view.tiles.map((t) => {
        const j = journals.get(k(id, t.id!))!;
        return { id: t.id!, number: t.number, title: t.title!, area: t.area!, completed_on: j.completed_on, favorite_memory: j.favorite_memory, favorite_discovery: j.favorite_discovery, notes: j.notes, photo_uploads: j.photo_uploads };
      }),
    };
  },
  async getJournal(c, a) { await wait(150); return journals.get(k(c, a)) ?? null; },
  async saveJournal(e) { await wait(300); journals.set(k(e.collection_id, e.adventure_id), { ...e }); persist(); },
  async uploadPhoto(c, a, p) {
    await wait(400);
    const path = `${c}/${a}/${crypto.randomUUID()}.jpg`;
    blobs.set(path, URL.createObjectURL(p.blob));
    return { path, added_at: new Date().toISOString(), w: p.w, h: p.h };
  },
  async removePhoto(...paths) { paths.forEach((p) => blobs.delete(p)); },
  async getBookDesign(c) { const d = designs.get(c); return d ? { design: d.design, updated_at: d.at } : null; },
  async saveBookDesign(c, design) { await wait(150); const at = new Date().toISOString(); designs.set(c, { design, at }); return at; },
  async adminBook() { throw new GiftError('not_admin'); },
  async photoUrls(paths) { return Object.fromEntries(paths.filter((p) => blobs.has(p)).map((p) => [p, blobs.get(p)!])); },
  async getSharing(c) { await wait(120); return sharing.has(c); },
  async setSharing(c, share) { await wait(250); if (share) sharing.add(c); else sharing.delete(c); return share; },
  async currentUserId() { return 'demo-user'; },
  artUrl(path) { return artByName[path] ?? null; },
};

/** Demo-only helper so the preview can show an unlocked memory book. */
export function demoCompleteAll(collectionId: string) {
  const col = COLS.find((c) => c.id === collectionId);
  if (!col) return;
  for (const a of catalog.collections.find((x) => x.id === col.key)!.adventures) {
    revealed.add(a.id);
    const key = k(collectionId, a.id);
    if (!journals.get(key)?.completed) {
      // Sample photos (the card art) in a mix of counts, so the book layouts can be tried.
      const counts = [1, 2, 3, 4, 0, 5, 1, 2, 6, 3, 9, 2];
      const n = counts[(a.number - 1) % counts.length];
      const arts = Object.values(artByName);
      const photo_uploads = Array.from({ length: arts.length ? n : 0 }, (_, i) => {
        const path = `${collectionId}/${a.id}/demo-${i}.jpg`;
        blobs.set(path, arts[(a.number * 3 + i * 5) % arts.length]);
        return { path, added_at: '2027-06-01T12:00:00Z' };
      });
      const long = a.number === 3 ? ' We wandered with no plan and ended up somewhere lovely.'.repeat(14) : '';
      journals.set(key, { collection_id: collectionId, adventure_id: a.id, completed_on: `2027-0${1 + ((a.number - 1) % 9)}-${String(10 + a.number).padStart(2, '0')}`, favorite_memory: 'A sample memory for the preview. We laughed the whole way home.' + long, favorite_discovery: 'A sample discovery: a tiny shop we would never have found alone.', notes: a.number % 4 === 0 ? 'Next time: go earlier in the day.' : '', completed: true, photo_uploads });
    }
  }
  persist();
}

// Handy in the browser console while previewing: __gxDemoCompleteAll('demo-art-of-us')
(globalThis as unknown as Record<string, unknown>).__gxDemoCompleteAll = demoCompleteAll;
