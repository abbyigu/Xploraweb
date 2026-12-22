// The book layout engine. Pure functions: saved memories + a design → pages.
// Every page is a list of simple elements in inches (0,0 = top-left of the
// trim box; the bleed lies at negative / beyond-trim coordinates). The on-screen
// preview and the PDF export both draw this same list, so they cannot disagree.

import { effectiveDpi, type Rect } from './crop';
import {
  DEFAULT_CROP, MIN_PAGES, spineWidth, type BookDesign, type Crop, type LayoutId, type PrintSpec, type SpreadEdit,
} from './spec';
import { fitBlocks, lineHeightIn, wrap, type Block, type Measure, type TextEl } from './text';

export const C = { deep: '#12343B', teal: '#119FB3', green: '#33C0A3', mist: '#E6F6F8', paper: '#F7F8F5', white: '#FFFFFF', soft: '#4C666B', rule: '#C9D6D8' };

// ----------------------------------------------------------------- model --

export interface BookPhoto {
  id: string;                 // the web copy's storage path (unique)
  w: number; h: number;       // web copy pixels
  original?: string;          // storage path of the full-resolution original
  ow?: number; oh?: number;   // original pixels
}
export interface BookEntryModel {
  id: string; number: number; title: string; area: string; date: string | null;
  memory: string; discovery: string; notes: string; photos: BookPhoto[];
}
export interface BookModel { title: string; place: string; entries: BookEntryModel[] }

// -------------------------------------------------------------- elements --

export interface RectEl { type: 'rect'; x: number; y: number; w: number; h: number; fill: string; opacity?: number }
export interface LineEl { type: 'line'; x1: number; y1: number; x2: number; y2: number; stroke: string; width: number }
export interface CompassEl { type: 'compass'; cx: number; cy: number; r: number; color: string }
export interface LogoEl { type: 'logo'; x: number; y: number; w: number; h: number }
export interface ImageEl {
  type: 'image'; photoId: string;
  x: number; y: number; w: number; h: number;      // visible (clip) rectangle
  cell: Rect;                                       // the full cell the crop is computed for (≥ clip)
  crop: Crop;
  scope: 'spread' | 'cover' | 'pano' | 'collage';
  /** adventure id when the crop belongs to an adventure spread */
  owner?: string;
}
export type El = RectEl | LineEl | CompassEl | LogoEl | ImageEl | TextEl;

export type PageKind = 'cover' | 'title' | 'dedication' | 'contents' | 'adventure' | 'panorama' | 'collage' | 'notes' | 'closing' | 'colophon';
export interface Page {
  id: string; no: number; kind: PageKind; label: string; side: 'L' | 'R' | 'C';
  w: number; h: number;
  bg: string;
  els: El[];
  warnings: string[];
  spread?: string;       // adventure id for adventure pages
  layout?: LayoutId;
}

// ---------------------------------------------------------------- helpers --

const EPS = 1e-6;
const pad2 = (n: number) => String(n).padStart(2, '0');
export const fmtDate = (iso: string | null) =>
  iso ? new Date(iso + 'T12:00:00').toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' }) : '';

export function contentBox(spec: PrintSpec, side: 'L' | 'R'): Rect {
  const { trimW: W, trimH: H, safe: s, gutter: g } = spec;
  return side === 'L' ? { x: s, y: s, w: W - s - (s + g), h: H - 2 * s } : { x: s + g, y: s, w: W - (s + g) - s, h: H - 2 * s };
}

/** Pushes any side of a rectangle that touches the trim edge out into the bleed. */
function bleedOut(r: Rect, trimW: number, trimH: number, b: number): Rect {
  let { x, y, w, h } = r;
  if (x <= EPS) { w += b + x; x = -b; }
  if (y <= EPS) { h += b + y; y = -b; }
  if (x + w >= trimW - EPS) w = trimW + b - x;
  if (y + h >= trimH - EPS) h = trimH + b - y;
  return { x, y, w, h };
}

const aspect = (p: BookPhoto) => p.w / p.h;
const effPx = (p: BookPhoto) => ({ w: p.ow ?? p.w, h: p.oh ?? p.h });

function image(photo: BookPhoto, rect: Rect, crop: Crop | undefined, scope: ImageEl['scope'], owner: string | undefined, spec?: PrintSpec): ImageEl {
  const r = spec ? bleedOut(rect, spec.trimW, spec.trimH, spec.bleed) : rect;
  return { type: 'image', photoId: photo.id, x: r.x, y: r.y, w: r.w, h: r.h, cell: r, crop: crop ?? DEFAULT_CROP, scope, owner };
}

/** One photo spread across both pages of a double-page. `cell` is in left-page coordinates (0…2W). */
function spanImage(photo: BookPhoto, cell: Rect, crop: Crop | undefined, scope: ImageEl['scope'], spec: PrintSpec, owner?: string): [ImageEl, ImageEl] {
  const W = spec.trimW;
  const c = bleedOut(cell, 2 * W, spec.trimH, spec.bleed);
  const cr = crop ?? DEFAULT_CROP;
  const L: ImageEl = { type: 'image', photoId: photo.id, x: c.x, y: c.y, w: W - c.x, h: c.h, cell: c, crop: cr, scope, owner };
  const R: ImageEl = { type: 'image', photoId: photo.id, x: 0, y: c.y, w: c.x + c.w - W, h: c.h, cell: { x: c.x - W, y: c.y, w: c.w, h: c.h }, crop: cr, scope, owner };
  return [L, R];
}

function page(spec: PrintSpec, p: Partial<Page> & Pick<Page, 'id' | 'kind' | 'label' | 'side'>): Page {
  return { no: 0, w: spec.trimW, h: spec.trimH, bg: spec.paper === 'white' ? C.white : C.paper, els: [], warnings: [], ...p };
}

const label = (text: string, extra: Partial<Block> = {}): Block => ({ text, font: 'bodyBold', size: 6.5, lh: 1.3, color: C.soft, track: 0.16, upper: true, gap: 0.3, ...extra });

// ----------------------------------------------------------- auto content --

export function defaultTexts(model: BookModel) {
  const entries = model.entries;
  const dates = entries.map((e) => e.date).filter(Boolean).sort() as string[];
  const photos = entries.reduce((n, e) => n + e.photos.length, 0);
  const span = dates.length ? (dates[0].slice(0, 7) === dates[dates.length - 1].slice(0, 7) ? fmtDate(dates[0]) : `${fmtDate(dates[0])} to ${fmtDate(dates[dates.length - 1])}`) : '';
  return {
    title: model.title,
    subtitle: 'Postcards to future memories',
    dedication: `For the two of us:\n${entries.length} little adventures,\n${photos} photographs,\nand every moment in between.`,
    closing: `${span ? span + '.\n' : ''}${entries.length} adventures, ${photos} photographs, one shared story.\n\nThe next page is blank, and so is the next adventure.`,
    span,
  };
}

export function orderedEntries(model: BookModel, design: BookDesign): BookEntryModel[] {
  const byId = new Map(model.entries.map((e) => [e.id, e]));
  const seen = new Set<string>(); const out: BookEntryModel[] = [];
  for (const id of design.order ?? []) { const e = byId.get(id); if (e && !seen.has(id)) { out.push(e); seen.add(id); } }
  for (const e of model.entries) if (!seen.has(e.id)) out.push(e);
  return out;
}

export function entryPhotos(e: BookEntryModel, edit?: SpreadEdit): BookPhoto[] {
  const hidden = new Set(edit?.hidden ?? []);
  const byId = new Map(e.photos.map((p) => [p.id, p]));
  const out: BookPhoto[] = []; const seen = new Set<string>();
  for (const id of edit?.photoOrder ?? []) { const p = byId.get(id); if (p && !seen.has(id)) { out.push(p); seen.add(id); } }
  for (const p of e.photos) if (!seen.has(p.id)) out.push(p);
  return out.filter((p) => !hidden.has(p.id));
}

export const LAYOUT_LABELS: Record<LayoutId, string> = {
  hero: 'Full-page photo', wide: 'Panoramic photo', duo: 'Two photos', trio: 'Three photos',
  grid: 'Photo grid', journal: 'Journal (more text)', text: 'Text and quote',
};
const MIN_PHOTOS: Record<LayoutId, number> = { text: 0, journal: 0, hero: 1, wide: 1, duo: 2, trio: 3, grid: 4 };
const MAX_USED: Record<LayoutId, number> = { text: 0, journal: 1, hero: 1, wide: 1, duo: 2, trio: 3, grid: 9 };

export function allowedLayouts(photoCount: number): LayoutId[] {
  return (Object.keys(MIN_PHOTOS) as LayoutId[]).filter((l) => photoCount >= MIN_PHOTOS[l]);
}

const textWeight = (e: { memory: string; discovery: string; notes: string }) => e.memory.length + e.discovery.length + e.notes.length;

/** Picks a layout from the photo count, the first photo's shape and how much was written. */
export function chooseLayout(n: number, firstAspect: number, weight: number): LayoutId {
  if (n === 0) return weight > 1800 ? 'journal' : 'text';
  if (weight > 1500 && n <= 2) return 'journal';
  if (n === 1) return firstAspect >= 1.45 ? 'wide' : 'hero';
  if (n === 2) return 'duo';
  if (n === 3) return 'trio';
  return 'grid';
}

// -------------------------------------------------------------- adventures --

interface Ctx { spec: PrintSpec; m: Measure; model: BookModel; design: BookDesign }

function entryTexts(e: BookEntryModel, edit?: SpreadEdit) {
  return { title: edit?.title ?? e.title, memory: edit?.memory ?? e.memory, discovery: edit?.discovery ?? e.discovery, notes: edit?.notes ?? e.notes };
}
type Texts = ReturnType<typeof entryTexts>;

const headBlocks = (e: BookEntryModel, t: Texts): Block[] => [
  { text: `No. ${pad2(e.number)}  ·  ${e.area}`, font: 'bodyBold', size: 7, lh: 1.3, color: C.soft, track: 0.16, upper: true },
  { text: t.title, font: 'display', size: 30, lh: 1.08, color: C.deep, gap: 0.14 },
  { text: fmtDate(e.date), font: 'body', size: 8.5, lh: 1.4, color: C.soft, gap: 0.08 },
];
const memoryBlocks = (t: Texts): Block[] =>
  t.memory.trim() ? [label('Favourite memory'), { text: t.memory, font: 'displayItalic', size: 13.5, lh: 1.42, color: C.deep, gap: 0.08 }] : [];
const discoveryBlocks = (t: Texts): Block[] =>
  t.discovery.trim() ? [label('Favourite discovery'), { text: t.discovery, font: 'body', size: 10, lh: 1.55, color: C.deep, gap: 0.08 }] : [];
const notesBlocks = (t: Texts): Block[] =>
  t.notes.trim() ? [label('Notes'), { text: t.notes, font: 'body', size: 9.5, lh: 1.55, color: '#2F4B52', gap: 0.08 }] : [];

function gridCells(n: number, b: Rect, gap: number): Rect[] {
  const cols = n <= 6 ? 2 : 3;
  const rows = Math.ceil(n / cols);
  const cw = (b.w - gap * (cols - 1)) / cols, ch = (b.h - gap * (rows - 1)) / rows;
  const out: Rect[] = [];
  for (let i = 0; i < n; i++) out.push({ x: b.x + (i % cols) * (cw + gap), y: b.y + Math.floor(i / cols) * (ch + gap), w: cw, h: ch });
  return out;
}

/** Justified rows of photos that keep each photo's own shape (no cropping). */
export function justify(photos: BookPhoto[], b: Rect, gap: number): Array<{ photo: BookPhoto; rect: Rect }> {
  const n = photos.length; if (!n) return [];
  const rows = n <= 3 ? 1 : n <= 6 ? 2 : 3;
  const per = Math.ceil(n / rows);
  const groups: BookPhoto[][] = [];
  for (let i = 0; i < n; i += per) groups.push(photos.slice(i, i + per));
  const rowH = groups.map((g) => (b.w - gap * (g.length - 1)) / g.reduce((s, p) => s + aspect(p), 0));
  const total = rowH.reduce((s, h) => s + h, 0) + gap * (groups.length - 1);
  const k = total > b.h ? b.h / total : 1;
  let y = b.y + (b.h - total * k) / 2;
  const out: Array<{ photo: BookPhoto; rect: Rect }> = [];
  groups.forEach((g, gi) => {
    const h = rowH[gi] * k;
    const rowW = g.reduce((s, p) => s + aspect(p) * h, 0) + gap * (g.length - 1);
    let x = b.x + (b.w - rowW) / 2;
    for (const p of g) { const w = aspect(p) * h; out.push({ photo: p, rect: { x, y, w, h } }); x += w + gap; }
    y += h + gap;
  });
  return out;
}

export function firstSentence(text: string, max = 200) {
  const t = text.trim().replace(/\s+/g, ' ');
  if (!t) return '';
  const m = t.match(/^.*?[.!?](\s|$)/);
  const s = (m ? m[0] : t).trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}

function adventureSpread(ctx: Ctx, e: BookEntryModel): { L: Page; R: Page; layout: LayoutId; usedIds: Set<string> } {
  const { spec, m, design } = ctx;
  const W = spec.trimW, H = spec.trimH, s = spec.safe;
  const edit = design.spreads[e.id];
  const t = entryTexts(e, edit);
  const photos = entryPhotos(e, edit);
  const crop = (p: BookPhoto) => edit?.crops?.[p.id];
  const bl = contentBox(spec, 'L'), br = contentBox(spec, 'R');
  const gap = 0.16;

  const build = (layout: LayoutId) => {
    const L = page(spec, { id: `adv-${e.id}-L`, kind: 'adventure', label: `${t.title} (left page)`, side: 'L', spread: e.id, layout });
    const R = page(spec, { id: `adv-${e.id}-R`, kind: 'adventure', label: `${t.title} (right page)`, side: 'R', spread: e.id, layout });
    const used: BookPhoto[] = photos.slice(0, MAX_USED[layout]);
    const head = headBlocks(e, t), mem = memoryBlocks(t), dis = discoveryBlocks(t), notes = notesBlocks(t);
    let overflow = false;
    const put = (pg: Page, blocks: Block[], box: Rect) => { const f = fitBlocks(blocks, box, m); pg.els.push(...f.els); if (f.overflow) overflow = true; };
    const accent = (pg: Page, box: Rect) => pg.els.push({ type: 'line', x1: box.x, y1: box.y - 0.12, x2: box.x + 0.5, y2: box.y - 0.12, stroke: C.teal, width: 1.5 });
    const img = (p: BookPhoto, r: Rect, bleed = false) => image(p, r, crop(p), 'spread', e.id, bleed ? spec : undefined);

    switch (layout) {
      case 'hero':
        R.els.push(img(used[0], { x: 0, y: 0, w: W, h: H }, true));
        accent(L, bl); put(L, [...head, ...mem, ...dis, ...notes], bl);
        break;
      case 'wide': {
        const ph = H * 0.58;
        const [a, b] = spanImage(used[0], { x: 0, y: 0, w: 2 * W, h: ph }, crop(used[0]), 'spread', spec, e.id);
        L.els.push(a); R.els.push(b);
        const y0 = ph + 0.4;
        const boxL = { x: bl.x, y: y0, w: bl.w, h: H - s - y0 }, boxR = { x: br.x, y: y0, w: br.w, h: H - s - y0 };
        accent(L, boxL);
        put(L, [...head, ...mem], boxL);
        const right = [...dis, ...notes];
        if (right.length) put(R, right, boxR);
        break;
      }
      case 'duo': {
        accent(L, bl); put(L, [...head, ...mem, ...dis, ...notes], bl);
        const avg = (aspect(used[0]) + aspect(used[1])) / 2;
        const cells: Rect[] = avg >= 1
          ? [{ x: br.x, y: br.y, w: br.w, h: (br.h - gap) / 2 }, { x: br.x, y: br.y + (br.h - gap) / 2 + gap, w: br.w, h: (br.h - gap) / 2 }]
          : [{ x: br.x, y: br.y, w: (br.w - gap) / 2, h: br.h }, { x: br.x + (br.w - gap) / 2 + gap, y: br.y, w: (br.w - gap) / 2, h: br.h }];
        used.forEach((p, i) => R.els.push(img(p, cells[i])));
        break;
      }
      case 'trio': {
        accent(L, bl); put(L, [...head, ...mem, ...dis, ...notes], bl);
        const top = br.h * 0.58, bw = (br.w - gap) / 2, bh = br.h - top - gap;
        const cells: Rect[] = [{ x: br.x, y: br.y, w: br.w, h: top }, { x: br.x, y: br.y + top + gap, w: bw, h: bh }, { x: br.x + bw + gap, y: br.y + top + gap, w: bw, h: bh }];
        used.forEach((p, i) => R.els.push(img(p, cells[i])));
        break;
      }
      case 'grid': {
        accent(L, bl); put(L, [...head, ...mem, ...dis, ...notes], bl);
        gridCells(used.length, br, 0.14).forEach((c, i) => R.els.push(img(used[i], c)));
        break;
      }
      case 'journal': {
        accent(L, bl); put(L, [...head, ...mem], bl);
        const rest = [...dis, ...notes];
        if (used[0]) {
          const ph = H * 0.4;
          R.els.push(img(used[0], { x: 0, y: 0, w: W, h: ph }, true));
          if (rest.length) put(R, rest, { x: br.x, y: ph + 0.4, w: br.w, h: H - s - ph - 0.4 });
        } else if (rest.length) put(R, rest, br);
        break;
      }
      case 'text': {
        accent(L, bl); put(L, [...head, ...mem, ...dis, ...notes], bl);
        R.bg = C.deep;
        const q = firstSentence(t.memory) || firstSentence(t.discovery) || t.title;
        const f = fitBlocks([{ text: `“${q}”`, font: 'displayItalic', size: 22, lh: 1.35, color: C.paper, align: 'center' }], { x: br.x + 0.2, y: H * 0.3, w: br.w - 0.4, h: H * 0.4 }, m);
        R.els.push({ type: 'compass', cx: br.x + br.w / 2, cy: H * 0.2, r: 0.32, color: C.green }, ...f.els);
        R.els.push({ type: 'text', lines: [t.title], x: br.x, y: H - s - 0.4, w: br.w, font: 'bodyBold', size: 7, lh: 1.3, color: C.mist, align: 'center', track: 0.16 });
        break;
      }
    }
    if (overflow) L.warnings.push(`“${t.title}”: the text doesn’t fit this layout. Shorten it, or pick “Journal (more text)”.`);
    return { L, R, layout, used, overflow };
  };

  const allowed = allowedLayouts(photos.length);
  const pref = edit?.layout && allowed.includes(edit.layout) ? edit.layout : undefined;
  let layout: LayoutId = pref ?? chooseLayout(photos.length, photos[0] ? aspect(photos[0]) : 1, textWeight(t));
  let r = build(layout);
  if (r.overflow && !pref && layout !== 'journal') {
    const j = build('journal');
    if (!j.overflow) { r = j; layout = 'journal'; }
  }
  return { L: r.L, R: r.R, layout, usedIds: new Set(r.used.map((p) => p.id)) };
}

// ------------------------------------------------------------ other pages --

function titlePage(ctx: Ctx): Page {
  const { spec, m, model, design } = ctx;
  const H = spec.trimH, d = defaultTexts(model);
  const p = page(spec, { id: 'title', kind: 'title', label: 'Title page', side: 'R', bg: C.deep });
  const box = contentBox(spec, 'R');
  p.els.push({ type: 'compass', cx: box.x + box.w / 2, cy: H * 0.3, r: 0.55, color: C.green });
  const f = fitBlocks([
    { text: model.place, font: 'bodyBold', size: 8, lh: 1.3, color: C.mist, track: 0.24, upper: true, align: 'center' },
    { text: design.cover.title ?? d.title, font: 'display', size: 40, lh: 1.08, color: C.paper, gap: 0.3, align: 'center' },
    { text: design.cover.subtitle ?? d.subtitle, font: 'displayItalic', size: 14, lh: 1.35, color: C.mist, gap: 0.2, align: 'center' },
  ], { x: box.x, y: H * 0.42, w: box.w, h: H * 0.34 }, m);
  p.els.push(...f.els);
  p.els.push({ type: 'text', lines: [d.span || 'Christmas 2026'], x: box.x, y: H - spec.safe - 0.3, w: box.w, font: 'bodyBold', size: 7, lh: 1.3, color: C.mist, align: 'center', track: 0.16 });
  return p;
}

function dedicationPage(ctx: Ctx): Page {
  const { spec, m, model, design } = ctx;
  const p = page(spec, { id: 'dedication', kind: 'dedication', label: 'Dedication', side: 'L' });
  const box = contentBox(spec, 'L');
  const text = design.dedication ?? defaultTexts(model).dedication;
  const f = fitBlocks([{ text, font: 'displayItalic', size: 17, lh: 1.5, color: C.deep, align: 'center' }], { x: box.x + 0.4, y: spec.trimH * 0.3, w: box.w - 0.8, h: spec.trimH * 0.4 }, m);
  p.els.push({ type: 'line', x1: box.x + box.w / 2 - 0.3, y1: spec.trimH * 0.3 - 0.35, x2: box.x + box.w / 2 + 0.3, y2: spec.trimH * 0.3 - 0.35, stroke: C.teal, width: 1.5 });
  p.els.push(...f.els);
  if (f.overflow) p.warnings.push('The dedication is too long for its page.');
  return p;
}

function contentsPage(ctx: Ctx, entries: BookEntryModel[], firstPage: number, titles: Map<string, string>): Page {
  const { spec, m } = ctx;
  const p = page(spec, { id: 'contents', kind: 'contents', label: 'Contents', side: 'R' });
  const box = contentBox(spec, 'R');
  const head = fitBlocks([{ text: 'Our adventures', font: 'display', size: 24, lh: 1.15, color: C.deep }], { x: box.x, y: box.y + 0.3, w: box.w, h: 0.8 }, m);
  p.els.push({ type: 'line', x1: box.x, y1: box.y + 0.15, x2: box.x + 0.5, y2: box.y + 0.15, stroke: C.teal, width: 1.5 }, ...head.els);
  const rowH = Math.min(0.5, (box.h - 1.3) / Math.max(entries.length, 1));
  entries.forEach((e, i) => {
    const y = box.y + 1.25 + i * rowH;
    const size = rowH < 0.34 ? 8.5 : 10;
    const title = titles.get(e.id) ?? e.title;
    p.els.push(
      { type: 'text', lines: [pad2(e.number)], x: box.x, y, w: 0.4, font: 'bodyBold', size: 8, lh: 1.3, color: C.teal, align: 'left' },
      { type: 'text', lines: wrap(title, 'display', size, box.w - 1.6, m).slice(0, 1), x: box.x + 0.45, y, w: box.w - 1.6, font: 'display', size, lh: 1.3, color: C.deep, align: 'left' },
      { type: 'text', lines: [String(firstPage + i * 2)], x: box.x + box.w - 0.5, y, w: 0.5, font: 'body', size: 8.5, lh: 1.3, color: C.soft, align: 'right' },
    );
  });
  return p;
}

function collagePage(ctx: Ctx, id: string, photos: BookPhoto[], side: 'L' | 'R', heading: string): Page {
  const { spec, m, design } = ctx;
  const p = page(spec, { id, kind: 'collage', label: heading, side });
  const box = contentBox(spec, side);
  const area: Rect = { x: box.x, y: box.y + 0.5, w: box.w, h: box.h - 0.5 };
  p.els.push({ type: 'text', lines: [heading.toUpperCase()], x: box.x, y: box.y, w: box.w, font: 'bodyBold', size: 7, lh: 1.3, color: C.soft, align: 'left', track: 0.16 });
  if (photos.length >= 1) {
    for (const { photo, rect } of justify(photos, area, 0.14)) p.els.push(image(photo, rect, design.collage.crops?.[photo.id], 'collage', undefined));
  } else {
    const f = fitBlocks([{ text: 'Every photograph is a tiny postcard to our future selves.', font: 'displayItalic', size: 20, lh: 1.4, color: C.deep, align: 'center' }], { x: box.x + 0.3, y: spec.trimH * 0.35, w: box.w - 0.6, h: 2 }, m);
    p.els.push(...f.els);
  }
  return p;
}

function notesPage(ctx: Ctx, id: string, side: 'L' | 'R'): Page {
  const { spec } = ctx;
  const p = page(spec, { id, kind: 'notes', label: 'Notes', side });
  const box = contentBox(spec, side);
  p.els.push({ type: 'text', lines: ['NOTES AND NEXT ADVENTURES'], x: box.x, y: box.y, w: box.w, font: 'bodyBold', size: 7, lh: 1.3, color: C.soft, align: 'left', track: 0.16 });
  for (let y = box.y + 0.8; y < box.y + box.h; y += 0.42) p.els.push({ type: 'line', x1: box.x, y1: y, x2: box.x + box.w, y2: y, stroke: C.rule, width: 0.5 });
  return p;
}

function closingPage(ctx: Ctx): Page {
  const { spec, m, model, design } = ctx;
  const p = page(spec, { id: 'closing', kind: 'closing', label: 'Closing page', side: 'R', bg: C.deep });
  const box = contentBox(spec, 'R');
  const text = design.closing ?? defaultTexts(model).closing;
  p.els.push({ type: 'compass', cx: box.x + box.w / 2, cy: spec.trimH * 0.24, r: 0.4, color: C.green });
  const f = fitBlocks([
    { text: 'Explore together.\nMake memories.', font: 'display', size: 28, lh: 1.15, color: C.paper, align: 'center' },
    { text, font: 'body', size: 10.5, lh: 1.65, color: C.mist, gap: 0.35, align: 'center' },
  ], { x: box.x + 0.2, y: spec.trimH * 0.36, w: box.w - 0.4, h: spec.trimH * 0.46 }, m);
  p.els.push(...f.els);
  if (f.overflow) p.warnings.push('The closing text is too long for its page.');
  return p;
}

function colophonPage(ctx: Ctx): Page {
  const { spec } = ctx;
  const p = page(spec, { id: 'colophon', kind: 'colophon', label: 'Colophon', side: 'L' });
  const box = contentBox(spec, 'L');
  const lw = 1.5, lh = lw * (80 / 256);
  p.els.push({ type: 'logo', x: box.x + box.w / 2 - lw / 2, y: spec.trimH * 0.62, w: lw, h: lh });
  p.els.push({ type: 'text', lines: ['Made with GoXplora · Christmas 2026', 'Set in Fraunces and Inter'], x: box.x, y: spec.trimH * 0.62 + lh + 0.25, w: box.w, font: 'body', size: 7.5, lh: 1.6, color: C.soft, align: 'center' });
  return p;
}

function panoramaPages(ctx: Ctx, entries: BookEntryModel[], all: BookPhoto[]): [Page, Page] {
  const { spec, m, design } = ctx;
  const W = spec.trimW, H = spec.trimH, s = spec.safe;
  const L = page(spec, { id: 'pano-L', kind: 'panorama', label: 'Panorama (left page)', side: 'L' });
  const R = page(spec, { id: 'pano-R', kind: 'panorama', label: 'Panorama (right page)', side: 'R' });
  const byId = new Map(all.map((p) => [p.id, p]));
  let photo = design.pano.photoId ? byId.get(design.pano.photoId) : undefined;
  if (!photo) { const wide = [...all].sort((a, b) => aspect(b) - aspect(a))[0]; if (wide && aspect(wide) >= 1.3) photo = wide; }
  if (photo) {
    const [a, b] = spanImage(photo, { x: 0, y: 0, w: 2 * W, h: H }, design.pano.crop, 'pano', spec);
    L.els.push(a); R.els.push(b);
    const owner = entries.find((e) => e.photos.some((p) => p.id === photo!.id));
    const caption = design.pano.caption ?? (owner ? `${owner.title}, ${owner.area}` : '');
    if (caption) {
      const bx = contentBox(spec, 'L'); const bw = Math.min(4.4, bx.w), bh = 0.75;
      L.els.push({ type: 'rect', x: bx.x, y: H - s - bh, w: bw, h: bh, fill: C.deep, opacity: 0.88 });
      L.els.push(...fitBlocks([{ text: caption, font: 'displayItalic', size: 12, lh: 1.3, color: C.paper }], { x: bx.x + 0.2, y: H - s - bh + 0.18, w: bw - 0.4, h: bh - 0.3 }, m).els);
    }
  } else {
    L.bg = C.deep;
    const bl = contentBox(spec, 'L'), br = contentBox(spec, 'R');
    const places = [...new Set(entries.map((e) => e.area).filter(Boolean))];
    L.els.push(...fitBlocks([
      { text: 'Where we went', font: 'display', size: 26, lh: 1.15, color: C.paper },
      { text: places.join('\n'), font: 'body', size: 11, lh: 1.7, color: C.mist, gap: 0.3 },
    ], { x: bl.x, y: bl.y + 1.2, w: bl.w, h: bl.h - 1.4 }, m).els);
    const q = firstSentence(entries.find((e) => e.memory.trim())?.memory ?? '') || 'Explore together. Make memories.';
    R.els.push(...fitBlocks([{ text: `“${q}”`, font: 'displayItalic', size: 20, lh: 1.4, color: C.deep, align: 'center' }], { x: br.x + 0.3, y: H * 0.35, w: br.w - 0.6, h: H * 0.3 }, m).els);
  }
  return [L, R];
}

// -------------------------------------------------------------- assemble --

export interface Built { pages: Page[]; cover: Page; warnings: string[]; layouts: Record<string, LayoutId>; usedPanoOrCoverPhoto: string | null }

export function defaultCoverPhoto(entries: BookEntryModel[]): BookPhoto | null {
  const all = entries.flatMap((e) => e.photos);
  if (!all.length) return null;
  const score = (p: BookPhoto) => { const a = aspect(p); const px = effPx(p); return px.w * px.h * (a > 0.7 && a < 1.45 ? 1 : 0.4); };
  return [...all].sort((a, b) => score(b) - score(a))[0];
}

export function buildBook(model: BookModel, design: BookDesign, m: Measure): Built {
  const spec = design.spec;
  const ctx: Ctx = { spec, m, model, design };
  const entries = orderedEntries(model, design);
  const all = entries.flatMap((e) => e.photos);
  const pages: Page[] = [];
  const titles = new Map(entries.map((e) => [e.id, design.spreads[e.id]?.title ?? e.title]));

  pages.push(titlePage(ctx), dedicationPage(ctx), contentsPage(ctx, entries, 4, titles));
  const used = new Set<string>();
  const layouts: Record<string, LayoutId> = {};
  for (const e of entries) {
    const sp = adventureSpread(ctx, e);
    layouts[e.id] = sp.layout;
    sp.usedIds.forEach((id) => used.add(id));
    pages.push(sp.L, sp.R);
  }
  const [pl, pr] = panoramaPages(ctx, entries, all);
  pages.push(pl, pr);

  // Photos not placed in a spread feed the collage pages; pages beyond 32 are more collages, then notes.
  const leftovers = all.filter((p) => !used.has(p.id));
  const pool = design.collage.photoIds?.length
    ? design.collage.photoIds.map((id) => all.find((p) => p.id === id)).filter(Boolean) as BookPhoto[]
    : leftovers;
  const extra = Math.max(0, spec.pages - MIN_PAGES);
  let cursor = 0;
  for (let i = 0; i < extra; i++) {
    const side: 'L' | 'R' = i % 2 === 0 ? 'L' : 'R';
    const chunk = pool.slice(cursor, cursor + 9);
    if (chunk.length >= 2) { cursor += chunk.length; pages.push(collagePage(ctx, `extra-${i}`, chunk, side, 'More of us')); }
    else pages.push(notesPage(ctx, `extra-${i}`, side));
  }
  const rest = pool.slice(cursor, cursor + 9);
  pages.push(collagePage(ctx, 'collage', rest, 'L', 'Everything in between'));
  pages.push(closingPage(ctx), colophonPage(ctx));

  pages.forEach((p, i) => { p.no = i + 1; });
  const cover = buildCover(model, design, m, entries);
  const warnings = pages.flatMap((p) => p.warnings.map((w) => `Page ${p.no}: ${w}`));
  return { pages, cover, warnings, layouts, usedPanoOrCoverPhoto: null };
}

export function buildCover(model: BookModel, design: BookDesign, m: Measure, entries = orderedEntries(model, design)): Page {
  const spec = design.spec;
  const W = spec.trimW, H = spec.trimH, wr = spec.coverWrap, sp = spineWidth(spec);
  const total = 2 * wr + 2 * W + sp, totalH = H + 2 * wr;
  const p: Page = { id: 'cover', no: 0, kind: 'cover', label: 'Cover (back, spine, front)', side: 'C', w: total, h: totalH, bg: C.deep, els: [], warnings: [] };
  const d = defaultTexts(model);
  const fx = wr + W + sp;                           // left edge of the front panel
  const all = entries.flatMap((e) => e.photos);
  const chosen = (design.cover.photoId ? all.find((x) => x.id === design.cover.photoId) : null) ?? defaultCoverPhoto(entries);
  const safeX = fx + spec.safe, safeW = W - 2 * spec.safe;
  const bandTop = wr + H * 0.62;
  if (chosen) {
    const r = bleedOut({ x: fx, y: 0, w: W + wr, h: totalH }, total, totalH, spec.bleed);
    p.els.push({ type: 'image', photoId: chosen.id, x: r.x, y: r.y, w: r.w, h: r.h, cell: r, crop: design.cover.crop ?? DEFAULT_CROP, scope: 'cover' });
    p.els.push({ type: 'rect', x: fx, y: bandTop, w: W + wr + spec.bleed, h: totalH - bandTop + spec.bleed, fill: C.deep });
  } else {
    p.els.push({ type: 'compass', cx: fx + W / 2, cy: wr + H * 0.3, r: 0.9, color: C.green });
  }
  const f = fitBlocks([
    { text: model.place, font: 'bodyBold', size: 8, lh: 1.3, color: C.green, track: 0.24, upper: true },
    { text: design.cover.title ?? d.title, font: 'display', size: 38, lh: 1.08, color: C.paper, gap: 0.14 },
    { text: design.cover.subtitle ?? d.subtitle, font: 'displayItalic', size: 14, lh: 1.35, color: C.mist, gap: 0.14 },
  ], { x: safeX, y: bandTop + 0.35, w: safeW, h: totalH - wr - spec.safe - bandTop - 0.65 }, m);
  p.els.push(...f.els);
  if (f.overflow) p.warnings.push('The cover title is too long for the cover.');
  p.els.push({ type: 'text', lines: ['GOXPLORA · CHRISTMAS 2026'], x: safeX, y: totalH - wr - spec.safe - 0.12, w: safeW, font: 'bodyBold', size: 6.5, lh: 1.3, color: C.mist, align: 'left', track: 0.2 });
  // back cover
  const bx = wr + spec.safe, bw = W - 2 * spec.safe;
  p.els.push({ type: 'compass', cx: wr + W / 2, cy: wr + H * 0.34, r: 0.5, color: C.green });
  p.els.push(...fitBlocks([{ text: 'Twelve adventures.\nOne book of memories.', font: 'displayItalic', size: 18, lh: 1.35, color: C.paper, align: 'center' }], { x: bx, y: wr + H * 0.45, w: bw, h: 1.6 }, m).els);
  const lw = 1.7, lh = lw * (80 / 256);
  p.els.push({ type: 'rect', x: wr + W / 2 - lw / 2 - 0.2, y: wr + H - spec.safe - lh - 0.4, w: lw + 0.4, h: lh + 0.4, fill: C.paper });
  p.els.push({ type: 'logo', x: wr + W / 2 - lw / 2, y: wr + H - spec.safe - lh - 0.2, w: lw, h: lh });
  // spine text only when the spine is wide enough to hold it
  if (sp >= 0.3) {
    const ss = Math.min(14, sp * 72 * 0.5);
    p.els.push({ type: 'text', lines: [design.cover.title ?? d.title], x: wr + W + sp / 2 - (ss * 0.35) / 72, y: wr + spec.safe, w: H - 2 * spec.safe, font: 'display', size: ss, lh: 1, color: C.paper, align: 'left', rotate: 90 });
  }
  return p;
}

// ------------------------------------------------------------ validation --

export interface Placement { page: number; label: string; photoId: string; dpi: number; scope: ImageEl['scope']; el: ImageEl }

/** Effective resolution of every photo placement, using the original when there is one. */
export function placements(pages: Page[], model: BookModel): Placement[] {
  const photos = new Map(model.entries.flatMap((e) => e.photos).map((p) => [p.id, p]));
  const out: Placement[] = [];
  for (const pg of pages) for (const el of pg.els) {
    if (el.type !== 'image') continue;
    const ph = photos.get(el.photoId); if (!ph) continue;
    const px = effPx(ph);
    out.push({ page: pg.no, label: pg.label, photoId: el.photoId, dpi: Math.round(effectiveDpi(px.w, px.h, el.cell, el.crop)), scope: el.scope, el });
  }
  return out;
}

export { lineHeightIn };
