// Data access for the Christmas 2026 gift. Everything goes through Supabase
// database functions + row-level security — no new Vercel functions (the
// project is at the Hobby plan's 12-function cap).
import { supabase } from '../lib/supabase';
import {
  GiftError, type BookView, type CollectionView, type GiftCollectionRef, type GiftErrorCode,
  type GiftTheme, type JournalEntry, type PhotoRef, type RevealResult,
} from './giftTypes';

export const PHOTO_BUCKET = 'gift-photos';
export const ART_BUCKET = 'gift-art';
export const MAX_PHOTOS = 12;
const KNOWN: GiftErrorCode[] = [
  'invalid_token', 'not_signed_in', 'invalid_invite', 'collection_full',
  'not_member', 'not_revealed', 'book_locked', 'not_admin', 'not_shared', 'invalid_design', 'design_too_large',
];

export interface GiftApi {
  reveal(token: string, mark: boolean): Promise<RevealResult>;
  adventure(collectionId: string, adventureId: string): Promise<RevealResult>;
  join(invite: string): Promise<{ collection_id: string; already_member: boolean }>;
  myCollections(): Promise<GiftCollectionRef[]>;
  collection(collectionId: string): Promise<CollectionView>;
  book(collectionId: string): Promise<BookView>;
  getJournal(collectionId: string, adventureId: string): Promise<JournalEntry | null>;
  saveJournal(entry: JournalEntry): Promise<void>;
  uploadPhoto(collectionId: string, adventureId: string, photo: PreparedPhoto): Promise<PhotoRef>;
  removePhoto(...paths: string[]): Promise<void>;
  getBookDesign(collectionId: string): Promise<{ design: unknown; updated_at: string } | null>;
  saveBookDesign(collectionId: string, design: unknown): Promise<string>;
  /** Admin only, and only while the couple has shared: the same shape as book(). */
  adminBook(collectionId: string): Promise<BookView>;
  photoUrls(paths: string[]): Promise<Record<string, string>>;
  getSharing(collectionId: string): Promise<boolean>;
  setSharing(collectionId: string, share: boolean): Promise<boolean>;
  currentUserId(): Promise<string | null>;
  artUrl(path: string): string | null;
}

function toGiftError(error: { message?: string } | null): GiftError {
  const msg = error?.message ?? '';
  const code = KNOWN.find((c) => msg.includes(c));
  return new GiftError(code ?? 'network', msg);
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw toGiftError(error);
  return data as T;
}

const liveApi: GiftApi = {
  reveal: (token, mark) => rpc('gift_reveal', { p_token: token, p_mark: mark }),
  adventure: (c, a) => rpc('gift_adventure', { p_collection: c, p_adventure: a }),
  join: (invite) => rpc('gift_join', { p_invite: invite }),
  myCollections: () => rpc('gift_my_collections', {}),
  collection: (c) => rpc('gift_collection', { p_collection: c }),
  book: (c) => rpc('gift_book', { p_collection: c }),

  async getJournal(collectionId, adventureId) {
    const { data, error } = await supabase
      .from('gift_journal')
      .select('collection_id, adventure_id, completed_on, favorite_memory, favorite_discovery, notes, completed, photo_uploads')
      .eq('collection_id', collectionId)
      .eq('adventure_id', adventureId)
      .maybeSingle();
    if (error) throw toGiftError(error);
    return data as JournalEntry | null;
  },

  async saveJournal(entry) {
    const { data: { session } } = await supabase.auth.getSession();
    const { error } = await supabase.from('gift_journal').upsert(
      { ...entry, updated_by: session?.user.id ?? null, updated_at: new Date().toISOString() },
      { onConflict: 'collection_id,adventure_id' },
    );
    if (error) throw toGiftError(error);
  },

  async uploadPhoto(collectionId, adventureId, p) {
    const id = crypto.randomUUID();
    const path = `${collectionId}/${adventureId}/${id}.jpg`;
    const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, p.blob, {
      contentType: 'image/jpeg', upsert: false, cacheControl: '3600',
    });
    if (error) throw toGiftError(error);
    const ref: PhotoRef = { path, added_at: new Date().toISOString(), w: p.w, h: p.h, ow: p.ow, oh: p.oh };
    // The untouched original, for print. If it can't be stored the web copy still works.
    if (p.original) {
      const ext = p.original.type === 'image/png' ? 'png' : p.original.type === 'image/webp' ? 'webp' : 'jpg';
      const opath = `${collectionId}/${adventureId}/orig/${id}.${ext}`;
      const up = await supabase.storage.from(PHOTO_BUCKET).upload(opath, p.original, {
        contentType: p.original.type, upsert: false, cacheControl: '3600',
      });
      if (!up.error) ref.original_path = opath; else { delete ref.ow; delete ref.oh; }
    } else { delete ref.ow; delete ref.oh; }
    return ref;
  },

  async removePhoto(...paths) {
    const list = paths.filter(Boolean);
    if (!list.length) return;
    const { error } = await supabase.storage.from(PHOTO_BUCKET).remove(list);
    if (error) throw toGiftError(error);
  },

  async getBookDesign(c) {
    return (await rpc<{ design: unknown; updated_at: string } | null>('gift_get_book_design', { p_collection: c })) ?? null;
  },
  saveBookDesign: (c, design) => rpc('gift_save_book_design', { p_collection: c, p_design: design }),
  async adminBook(c) {
    const d = await rpc<{ collection: { id: string; title: string; theme: GiftTheme }; entries: Array<Record<string, unknown>> }>('gift_admin_shared_collection', { p_collection: c });
    const entries = d.entries.filter((e) => e.completed).map((e) => ({
      id: e.adventure_id as string, number: e.number as number, title: e.title as string, area: e.area as string,
      completed_on: (e.completed_on as string | null) ?? null, favorite_memory: (e.favorite_memory as string) ?? '',
      favorite_discovery: (e.favorite_discovery as string) ?? '', notes: (e.notes as string) ?? '',
      photo_uploads: (e.photo_uploads as PhotoRef[]) ?? [],
    })).sort((a, b) => (a.completed_on ?? '9999').localeCompare(b.completed_on ?? '9999') || a.number - b.number);
    return { id: d.collection.id, title: d.collection.title, theme: d.collection.theme, entries };
  },

  async photoUrls(paths) {
    if (!paths.length) return {};
    const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, 60 * 60);
    if (error) throw toGiftError(error);
    const out: Record<string, string> = {};
    for (const row of data ?? []) if (row.path && row.signedUrl) out[row.path] = row.signedUrl;
    return out;
  },

  getSharing: (c) => rpc('gift_get_sharing', { p_collection: c }),
  setSharing: (c, share) => rpc('gift_set_sharing', { p_collection: c, p_share: share }),

  async currentUserId() {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.user.id ?? null;
  },

  artUrl(path) {
    return supabase.storage.from(ART_BUCKET).getPublicUrl(path).data.publicUrl;
  },
};

let apiPromise: Promise<GiftApi> | null = null;

/** Live Supabase API. A sample-data API exists only on the local dev server
 * (VITE_GIFT_DEMO=1 npm run dev); production bundles never contain it. */
export function getGiftApi(): Promise<GiftApi> {
  if (!apiPromise) {
    // The preview module is loaded by a runtime path, so production builds
    // never bundle it — or the private catalog and photos it reads.
    const demoModule = './giftDemoApi.ts';
    apiPromise = import.meta.env.DEV && import.meta.env.VITE_GIFT_DEMO === '1'
      ? import(/* @vite-ignore */ demoModule).then((m) => m.demoApi as GiftApi)
      : Promise.resolve(liveApi);
  }
  return apiPromise;
}

export interface PreparedPhoto {
  /** ≤2000px JPEG shown in the app. */
  blob: Blob;
  w: number; h: number;
  /** The untouched original (JPEG/PNG/WebP up to 30 MB), kept for the printed book. */
  original: File | null;
  ow: number; oh: number;
}
const ORIGINAL_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ORIGINAL_MAX = 30 * 1024 * 1024;

/** Shrinks a phone photo to ≤2000px JPEG for the app (keeps it quick to load and
 * normalises PNG/WebP/most HEIC-from-camera-roll inputs), and keeps the original
 * file too so the printed book can use every pixel. */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image file.');
  if (file.size > 25 * 1024 * 1024) throw new Error('That photo is larger than 25 MB.');
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('This photo format can’t be read here. Try a JPEG or PNG.');
  });
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const ow = bitmap.width, oh = bitmap.height;
  bitmap.close?.();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
  if (!blob) throw new Error('Couldn’t prepare that photo.');
  if (blob.size > 8 * 1024 * 1024) throw new Error('That photo is still too large after resizing.');
  const keep = ORIGINAL_TYPES.includes(file.type) && file.size <= ORIGINAL_MAX;
  return { blob, w: canvas.width, h: canvas.height, original: keep ? file : null, ow, oh };
}
