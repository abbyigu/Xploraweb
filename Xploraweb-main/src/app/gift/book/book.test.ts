import { describe, expect, it } from 'vitest';
import { cropWindow, effectiveDpi, clipWindow } from './crop';
import { emptyDesign, parseDesign, sanitizeSpec, spineWidth, MIN_PAGES } from './spec';
import { buildBook, chooseLayout, justify, placements, type BookEntryModel, type BookModel, type BookPhoto } from './layout';
import { fitBlocks, wrap, type Measure } from './text';

// Stand-in measurer: every character is 0.5 em wide.
const m: Measure = (t, _f, size) => (t.length * size * 0.5) / 72;

const photo = (id: string, w = 3000, h = 2000): BookPhoto => ({ id, w: Math.min(w, 2000), h: Math.round((Math.min(w, 2000) / w) * h), ow: w, oh: h });
const entry = (n: number, photos: BookPhoto[], memory = 'A lovely day. We walked for hours.'): BookEntryModel => ({
  id: `a${n}`, number: n, title: `Adventure ${n}`, area: 'Montréal', date: `2027-05-${String(n).padStart(2, '0')}`, memory, discovery: 'A tiny bakery.', notes: '', photos,
});
const model = (counts: number[]): BookModel => ({
  title: 'The Art of Us', place: 'Montréal',
  entries: counts.map((c, i) => entry(i + 1, Array.from({ length: c }, (_, k) => photo(`p${i}-${k}`, k % 2 ? 2000 : 3000, k % 2 ? 3000 : 2000)))),
});

describe('crop maths', () => {
  it('fills the cell and respects the focal point', () => {
    const w = cropWindow(1.5, 1, { fx: 0, fy: 0.5, zoom: 1 });
    expect(w.vh).toBeCloseTo(1); expect(w.uw).toBeCloseTo(1 / 1.5); expect(w.u).toBeCloseTo(0);
  });
  it('zooming in lowers the resolution', () => {
    const cell = { x: 0, y: 0, w: 5, h: 5 };
    expect(effectiveDpi(3000, 3000, cell, { fx: 0.5, fy: 0.5, zoom: 2 })).toBeCloseTo(effectiveDpi(3000, 3000, cell) / 2);
  });
  it('clips a spread-spanning window', () => {
    const win = cropWindow(2, 2); const c = clipWindow(win, { x: 0, y: 0, w: 20, h: 10 }, { x: 0, y: 0, w: 10, h: 10 });
    expect(c.uw).toBeCloseTo(0.5);
  });
});

describe('spec', () => {
  it('defaults to a square 10 × 10 in, 32-page book', () => {
    const s = sanitizeSpec({}); expect([s.trimW, s.trimH, s.pages]).toEqual([10, 10, 32]);
  });
  it('clamps bad input and keeps pages a multiple of 4, at least 32', () => {
    const s = sanitizeSpec({ pages: 17, trimW: 999, bleed: -3 });
    expect(s.pages).toBe(MIN_PAGES); expect(s.trimW).toBe(16); expect(s.bleed).toBe(0);
    expect(sanitizeSpec({ pages: 50 }).pages % 4).toBe(0);
  });
  it('spine grows with page count', () => { expect(spineWidth(sanitizeSpec({ pages: 64 }))).toBeGreaterThan(spineWidth(sanitizeSpec({ pages: 32 }))); });
  it('parseDesign never throws', () => {
    expect(parseDesign(null).v).toBe(1); expect(parseDesign({ v: 9 }).spec.pages).toBe(32); expect(parseDesign('x').v).toBe(1);
  });
});

describe('layout choice', () => {
  it('adapts to photo count, shape and text', () => {
    expect(chooseLayout(0, 1, 100)).toBe('text'); expect(chooseLayout(0, 1, 2500)).toBe('journal');
    expect(chooseLayout(1, 1.5, 100)).toBe('wide'); expect(chooseLayout(1, 0.8, 100)).toBe('hero');
    expect(chooseLayout(2, 1, 100)).toBe('duo'); expect(chooseLayout(3, 1, 100)).toBe('trio');
    expect(chooseLayout(7, 1, 100)).toBe('grid'); expect(chooseLayout(2, 1, 2000)).toBe('journal');
  });
});

describe('buildBook', () => {
  const counts = [1, 2, 3, 4, 0, 5, 1, 2, 6, 3, 9, 2];
  const mod = model(counts);
  const built = buildBook(mod, emptyDesign(), m);
  it('makes exactly 32 interior pages with sensible sides', () => {
    expect(built.pages).toHaveLength(32);
    built.pages.forEach((p, i) => expect(p.side).toBe(i % 2 === 0 ? 'R' : 'L'));
    expect(built.pages[0].kind).toBe('title'); expect(built.pages[31].kind).toBe('colophon');
  });
  it('gives every adventure a two-page spread (even left, odd right)', () => {
    mod.entries.forEach((e, i) => {
      const L = built.pages[3 + i * 2], R = built.pages[4 + i * 2];
      expect(L.spread).toBe(e.id); expect(R.spread).toBe(e.id); expect(L.side).toBe('L'); expect(R.side).toBe('R');
    });
  });
  it('adds pages in fours and keeps the closing sequence', () => {
    const d = emptyDesign(); d.spec.pages = 40;
    const b = buildBook(mod, d, m);
    expect(b.pages).toHaveLength(40); expect(b.pages[38].kind).toBe('closing'); expect(b.pages[39].kind).toBe('colophon');
  });
  it('lets the order and hidden photos be edited', () => {
    const d = emptyDesign(); d.order = ['a2', 'a1']; d.spreads['a2'] = { hidden: ['p1-0', 'p1-1'] };
    const b = buildBook(mod, d, m);
    expect(b.pages[3].spread).toBe('a2'); expect(b.layouts['a2']).toBe('text');
  });
  it('lets the layout be chosen only if enough photos exist', () => {
    const d = emptyDesign(); d.spreads['a1'] = { layout: 'grid' };
    expect(buildBook(mod, d, m).layouts['a1']).toBe('wide'); // grid needs 4 photos; falls back to the automatic choice
    d.spreads['a4'] = { layout: 'duo' };
    expect(buildBook(mod, d, m).layouts['a4']).toBe('duo');
  });
  it('extends full-bleed photos into the bleed and keeps text inside the safe area', () => {
    const spec = built.pages[0].w; expect(spec).toBe(10);
    for (const p of built.pages) for (const el of p.els) {
      if (el.type === 'image' && el.x <= 0 && el.cell.x === el.x) expect(el.x).toBeCloseTo(-0.125);
      if (el.type === 'text') { expect(el.x).toBeGreaterThanOrEqual(0.5 - 1e-6); expect(el.x + el.w).toBeLessThanOrEqual(10 - 0.5 + 1e-6); }
    }
  });
  it('keeps both halves of a panoramic photo aligned on the same crop', () => {
    const [a, b] = [built.pages[27], built.pages[28]].map((p) => p.els.find((e) => e.type === 'image'));
    expect(a && b).toBeTruthy();
    if (a?.type === 'image' && b?.type === 'image') { expect(a.photoId).toBe(b.photoId); expect(a.cell.w).toBeCloseTo(b.cell.w); expect(a.cell.x - 10).toBeCloseTo(b.cell.x); }
  });
  it('builds a cover as one wrap: back + spine + front', () => {
    expect(built.cover.w).toBeCloseTo(20 + spineWidth(emptyDesign().spec));
  });
  it('reports effective resolution from the original', () => {
    const pl = placements([built.cover, ...built.pages], mod);
    expect(pl.length).toBeGreaterThan(10); expect(pl.every((x) => x.dpi > 0)).toBe(true);
  });
  it('works for a book with no photos at all', () => {
    const b = buildBook(model(Array(12).fill(0)), emptyDesign(), m);
    expect(b.pages).toHaveLength(32); expect(placements(b.pages, model([])).length).toBe(0);
  });
  it('flags text that cannot fit instead of hiding it', () => {
    const big = model([1]); big.entries[0].memory = 'word '.repeat(3000);
    expect(buildBook(big, emptyDesign(), m).warnings.join(' ')).toMatch(/doesn’t fit/);
  });
});

describe('text + photos', () => {
  it('wraps long words and keeps blank lines', () => {
    expect(wrap('a\n\nb', 'body', 10, 2, m)).toEqual(['a', '', 'b']);
    expect(wrap('x'.repeat(100), 'body', 10, 1, m).length).toBeGreaterThan(1);
  });
  it('shrinks type before it overflows', () => {
    const r = fitBlocks([{ text: 'word '.repeat(60), font: 'body', size: 12, lh: 1.5, color: '#000' }], { x: 0, y: 0, w: 4, h: 1.2 }, m);
    expect(r.scale).toBeLessThan(1);
  });
  it('justified rows keep every photo inside the box', () => {
    const ph = [photo('a'), photo('b', 2000, 3000), photo('c'), photo('d'), photo('e', 2000, 3000)];
    const box = { x: 0, y: 0, w: 4, h: 4 };
    for (const { rect } of justify(ph, box, 0.1)) { expect(rect.x).toBeGreaterThanOrEqual(-1e-6); expect(rect.x + rect.w).toBeLessThanOrEqual(4 + 1e-6); expect(rect.y + rect.h).toBeLessThanOrEqual(4 + 1e-6); }
  });
});
