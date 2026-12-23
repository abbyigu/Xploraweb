export type GiftTheme = 'plum' | 'olive' | 'teal';

export interface GiftAdventure {
  id: string;
  number: number;
  title: string;
  area: string;
  category: string;
  envelope_clue: string;
  best_season: string;
  duration_estimate: string;
  budget_cad_for_two_estimate: string;
  transport: string;
  route: string[];
  couple_challenge: string;
  memory_prompt: string;
  check_before_leaving: string;
  sources: string[];
  dietary_note?: string | null;
  /** Optional paragraph shown right after the envelope opens. */
  reveal_text?: string | null;
  /** Card photo file in the public gift-art bucket (unguessable name). */
  art_path?: string | null;
}

export interface GiftCollectionRef {
  id: string;
  title: string;
  theme: GiftTheme;
}

export interface RevealResult {
  adventure: GiftAdventure;
  collection: GiftCollectionRef;
  first_reveal: boolean;
  is_member: boolean;
  admin_preview: boolean;
}

export type TileState = 'sealed' | 'revealed' | 'completed';

export interface CollectionTile {
  number: number;
  envelope_clue: string;
  state: TileState;
  id?: string;
  title?: string;
  area?: string;
  category?: string;
  revealed_at?: string;
  completed_on?: string | null;
  has_draft?: boolean;
  art_path?: string | null;
}

export interface CollectionView extends GiftCollectionRef {
  description: string;
  tiles: CollectionTile[];
  completed_count: number;
  total: number;
  book_unlocked: boolean;
}

export interface PhotoRef {
  /** Web-size copy (≤2000px) shown in the app. */
  path: string;
  added_at: string;
  /** Pixel size of the web-size copy. Older photos don't have it (measured on load). */
  w?: number;
  h?: number;
  /** Full-resolution original kept for the printed book (newer photos only). */
  original_path?: string;
  ow?: number;
  oh?: number;
}

export interface JournalEntry {
  collection_id: string;
  adventure_id: string;
  completed_on: string | null;
  favorite_memory: string;
  favorite_discovery: string;
  notes: string;
  completed: boolean;
  photo_uploads: PhotoRef[];
}

export interface BookEntry {
  id: string;
  number: number;
  title: string;
  area: string;
  completed_on: string | null;
  favorite_memory: string;
  favorite_discovery: string;
  notes: string;
  photo_uploads: PhotoRef[];
}

export interface BookView extends GiftCollectionRef {
  entries: BookEntry[];
}

/** Error codes raised by the gift_* database functions (see supabase/gift/001_gift_schema.sql). */
export type GiftErrorCode =
  | 'invalid_token' | 'not_signed_in' | 'invalid_invite' | 'collection_full'
  | 'not_member' | 'not_revealed' | 'book_locked' | 'not_admin'
  | 'not_shared' | 'invalid_design' | 'design_too_large' | 'network';

export class GiftError extends Error {
  constructor(public code: GiftErrorCode, message?: string) {
    super(message ?? code);
  }
}
