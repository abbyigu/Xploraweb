// Print specification + the saved design document for the memory book.
// All lengths are inches unless a name ends in Pt.

export interface PrintSpec {
  /** Trim size (the finished page). Default: square 10 × 10 in. */
  trimW: number;
  trimH: number;
  /** Extra image area printed beyond the trim edge (the printer cuts it off). */
  bleed: number;
  /** Nothing important closer than this to the trim edge. */
  safe: number;
  /** Extra margin on the binding side of every page. */
  gutter: number;
  /** Interior page count (multiple of 4, minimum 32). */
  pages: number;
  /** Paper thickness per sheet, used to work out the spine. */
  caliper: number;
  /** Spine width override (inches); null = pages / 2 × caliper. */
  spine: number | null;
  /** Extra cover board wrap (hardcover case wrap); 0 for a softcover. */
  coverWrap: number;
  paper: 'off-white' | 'white';
  /** Photos below this effective resolution are flagged. */
  minDpi: number;
  /** Target resolution when preparing images for export. */
  targetDpi: number;
}

export const DEFAULT_SPEC: PrintSpec = {
  trimW: 10, trimH: 10, bleed: 0.125, safe: 0.5, gutter: 0.25,
  pages: 32, caliper: 0.004, spine: null, coverWrap: 0,
  paper: 'off-white', minDpi: 150, targetDpi: 300,
};

export const MIN_PAGES = 32;

export interface Preset { id: string; label: string; spec: Partial<PrintSpec> }
/** Starting points only — every printer publishes its own template, so check it. */
export const PRESETS: Preset[] = [
  { id: 'sq10', label: 'Square 10 × 10 in · softcover (default)', spec: { trimW: 10, trimH: 10, coverWrap: 0 } },
  { id: 'sq10-hard', label: 'Square 10 × 10 in · hardcover (0.75 in case wrap)', spec: { trimW: 10, trimH: 10, coverWrap: 0.75 } },
  { id: 'sq8', label: 'Square 8 × 8 in', spec: { trimW: 8, trimH: 8, coverWrap: 0 } },
  { id: 'sq12', label: 'Square 12 × 12 in', spec: { trimW: 12, trimH: 12, coverWrap: 0 } },
  { id: 'land', label: 'Landscape 11 × 8.5 in', spec: { trimW: 11, trimH: 8.5, coverWrap: 0 } },
  { id: 'port', label: 'Portrait 8.5 × 11 in', spec: { trimW: 8.5, trimH: 11, coverWrap: 0 } },
];

export function spineWidth(s: PrintSpec) { return s.spine ?? (s.pages / 2) * s.caliper; }

/** Clamp every field into a printable range so a typo can't break the layout. */
export function sanitizeSpec(s: Partial<PrintSpec>): PrintSpec {
  const n = (v: unknown, d: number, lo: number, hi: number) => {
    const x = typeof v === 'number' && Number.isFinite(v) ? v : d;
    return Math.min(hi, Math.max(lo, x));
  };
  const D = DEFAULT_SPEC;
  const pages = Math.round(n(s.pages, D.pages, MIN_PAGES, 200) / 4) * 4;
  return {
    trimW: n(s.trimW, D.trimW, 4, 16), trimH: n(s.trimH, D.trimH, 4, 16),
    bleed: n(s.bleed, D.bleed, 0, 0.5), safe: n(s.safe, D.safe, 0.2, 1.5), gutter: n(s.gutter, D.gutter, 0, 1),
    pages: Math.max(MIN_PAGES, pages), caliper: n(s.caliper, D.caliper, 0.001, 0.02),
    spine: s.spine == null ? null : n(s.spine, 0.1, 0, 2),
    coverWrap: n(s.coverWrap, D.coverWrap, 0, 1.5),
    paper: s.paper === 'white' ? 'white' : 'off-white',
    minDpi: n(s.minDpi, D.minDpi, 72, 400), targetDpi: n(s.targetDpi, D.targetDpi, 150, 600),
  };
}

// ---------------------------------------------------------------- design --

export interface Crop { fx: number; fy: number; zoom: number }
export const DEFAULT_CROP: Crop = { fx: 0.5, fy: 0.5, zoom: 1 };

export type LayoutId = 'hero' | 'wide' | 'duo' | 'trio' | 'grid' | 'journal' | 'text';

export interface SpreadEdit {
  layout?: LayoutId;
  title?: string; memory?: string; discovery?: string; notes?: string;
  crops?: Record<string, Crop>;
  /** Photo ids in the order they should appear (missing ones are appended). */
  photoOrder?: string[];
  hidden?: string[];
}

export interface BookDesign {
  v: 1;
  spec: PrintSpec;
  cover: { title?: string; subtitle?: string; photoId?: string | null; crop?: Crop };
  dedication?: string;
  closing?: string;
  /** Adventure ids in book order. */
  order?: string[];
  spreads: Record<string, SpreadEdit>;
  pano: { photoId?: string | null; crop?: Crop; caption?: string };
  collage: { photoIds?: string[]; crops?: Record<string, Crop> };
}

export function emptyDesign(): BookDesign {
  return { v: 1, spec: { ...DEFAULT_SPEC }, cover: {}, spreads: {}, pano: {}, collage: {} };
}

/** Accepts whatever is stored and returns a safe design (never throws). */
export function parseDesign(raw: unknown): BookDesign {
  const d = emptyDesign();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<BookDesign>;
  if (r.v !== 1) return d;
  d.spec = sanitizeSpec(r.spec ?? {});
  if (r.cover && typeof r.cover === 'object') d.cover = r.cover;
  if (typeof r.dedication === 'string') d.dedication = r.dedication;
  if (typeof r.closing === 'string') d.closing = r.closing;
  if (Array.isArray(r.order)) d.order = r.order.filter((x) => typeof x === 'string');
  if (r.spreads && typeof r.spreads === 'object') d.spreads = r.spreads;
  if (r.pano && typeof r.pano === 'object') d.pano = r.pano;
  if (r.collage && typeof r.collage === 'object') d.collage = r.collage;
  return d;
}
