// Print-ready PDF export. Loaded on demand (pdf-lib + fontkit are large).
// Each page is drawn from the same element list the preview uses. Photos are
// cropped from the full-resolution originals (when kept) and downsampled to the
// target dpi. Fonts are embedded (subset). Colour is RGB.

import { clipWindow, cropWindow } from './crop';
import { compassPrims } from './compass';
import { baselineOffset, type FontKey, type TextEl } from './text';
import type { BookPhoto, ImageEl, Page } from './layout';
import type { PrintSpec } from './spec';

import fraunces600 from '@fontsource/fraunces/files/fraunces-latin-600-normal.woff?url';
import frauncesItalic from '@fontsource/fraunces/files/fraunces-latin-400-italic.woff?url';
import inter400 from '@fontsource/inter/files/inter-latin-400-normal.woff?url';
import inter600 from '@fontsource/inter/files/inter-latin-600-normal.woff?url';
import logoUrl from '../assets/goxplora-logo.png';

const FONT_FILES: Record<FontKey, string> = { display: fraunces600, displayItalic: frauncesItalic, body: inter400, bodyBold: inter600 };

export interface PhotoSource { blob: Blob }
/** Supplies the best available image for a photo (the original if kept, else the web copy). */
export type PhotoLoader = (photo: BookPhoto) => Promise<PhotoSource>;

const hex = (h: string) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255] as const;

async function bytes(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not load ${url}`);
  return new Uint8Array(await r.arrayBuffer());
}

export interface ExportOptions {
  pages: Page[]; spec: PrintSpec; photos: Map<string, BookPhoto>; loadPhoto: PhotoLoader;
  onProgress?: (done: number, total: number) => void;
}

async function jpegFromWindow(bmp: ImageBitmap, win: { u: number; v: number; uw: number; vh: number }, outW: number, outH: number): Promise<Uint8Array> {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(outW)); c.height = Math.max(1, Math.round(outH));
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, win.u * bmp.width, win.v * bmp.height, win.uw * bmp.width, win.vh * bmp.height, 0, 0, c.width, c.height);
  const blob: Blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode a photo'))), 'image/jpeg', 0.92));
  c.width = c.height = 0;
  return new Uint8Array(await blob.arrayBuffer());
}

export async function exportPdf({ pages, spec, photos, loadPhoto, onProgress }: ExportOptions): Promise<Uint8Array> {
  const { PDFDocument, rgb, degrees, StandardFonts } = await import('pdf-lib');
  const fontkit = (await import('@pdf-lib/fontkit')).default;
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(pages[0]?.kind === 'cover' ? 'Memory book cover' : 'Memory book interior');
  doc.setProducer('GoXplora'); doc.setCreator('GoXplora memory book');

  const fonts = {} as Record<FontKey, Awaited<ReturnType<typeof doc.embedFont>>>;
  const charsets = {} as Record<FontKey, Set<number>>;
  for (const k of Object.keys(FONT_FILES) as FontKey[]) {
    fonts[k] = await doc.embedFont(await bytes(FONT_FILES[k]), { subset: true });
    charsets[k] = new Set(fonts[k].getCharacterSet());
  }
  const logo = await doc.embedPng(await bytes(logoUrl));
  void StandardFonts;

  const cache = new Map<string, ImageBitmap>();
  const getBitmap = async (photo: BookPhoto) => {
    const hit = cache.get(photo.id);
    if (hit) { cache.delete(photo.id); cache.set(photo.id, hit); return hit; }
    const src = await loadPhoto(photo);
    const bmp = await createImageBitmap(src.blob, { imageOrientation: 'from-image' });
    cache.set(photo.id, bmp);
    while (cache.size > 3) { const first = cache.keys().next().value as string; cache.get(first)?.close(); cache.delete(first); }
    return bmp;
  };

  const b = spec.bleed;
  let n = 0;
  for (const pg of pages) {
    const pw = (pg.w + 2 * b) * 72, ph = (pg.h + 2 * b) * 72;
    const page = doc.addPage([pw, ph]);
    page.setTrimBox(b * 72, b * 72, pg.w * 72, pg.h * 72);
    page.setBleedBox(0, 0, pw, ph);
    page.setCropBox(0, 0, pw, ph);
    const X = (x: number) => (x + b) * 72;
    const Y = (y: number) => (pg.h + b - y) * 72;
    const col = (h: string) => { const [r, g, bl] = hex(h); return rgb(r, g, bl); };

    page.drawRectangle({ x: 0, y: 0, width: pw, height: ph, color: col(pg.bg) });

    for (const el of pg.els) {
      if (el.type === 'rect') {
        page.drawRectangle({ x: X(el.x), y: Y(el.y + el.h), width: el.w * 72, height: el.h * 72, color: col(el.fill), opacity: el.opacity ?? 1 });
      } else if (el.type === 'line') {
        page.drawLine({ start: { x: X(el.x1), y: Y(el.y1) }, end: { x: X(el.x2), y: Y(el.y2) }, thickness: el.width, color: col(el.stroke) });
      } else if (el.type === 'logo') {
        page.drawImage(logo, { x: X(el.x), y: Y(el.y + el.h), width: el.w * 72, height: el.h * 72 });
      } else if (el.type === 'compass') {
        const c = compassPrims(el.cx, el.cy, el.r); const color = col(el.color);
        page.drawCircle({ x: X(c.ring.cx), y: Y(c.ring.cy), size: c.ring.r * 72, borderColor: color, borderWidth: c.ring.width * 72, borderOpacity: 0.75 });
        for (const t of c.ticks) page.drawLine({ start: { x: X(t[0]), y: Y(t[1]) }, end: { x: X(t[2]), y: Y(t[3]) }, thickness: c.tickWidth * 72, color, opacity: 0.9 });
        const poly = (pts: Array<[number, number]>) => 'M' + pts.map(([px, py]) => `${(px * 72).toFixed(2)},${(py * 72).toFixed(2)}`).join(' L') + ' Z';
        page.drawSvgPath(poly(c.bottom), { x: b * 72, y: ph - b * 72, color, opacity: 0.5 });
        page.drawSvgPath(poly(c.top), { x: b * 72, y: ph - b * 72, color });
        page.drawCircle({ x: X(c.dot.cx), y: Y(c.dot.cy), size: c.dot.r * 72, color: col('#12343B'), borderColor: color, borderWidth: c.tickWidth * 0.7 * 72 });
      } else if (el.type === 'image') {
        await drawImage(el);
      } else if (el.type === 'text') {
        drawText(el);
      }
    }
    onProgress?.(++n, pages.length);
    await new Promise((r) => setTimeout(r)); // let the browser breathe between pages

    // --- helpers (closures over the current page) ---
    async function drawImage(el: ImageEl) {
      const photo = photos.get(el.photoId);
      if (!photo) throw new Error('A photo in the book could not be found.');
      const bmp = await getBitmap(photo);
      const win = cropWindow(bmp.width / bmp.height, el.cell.w / el.cell.h, el.crop);
      const vis = clipWindow(win, el.cell, { x: el.x, y: el.y, w: el.w, h: el.h });
      const wantW = Math.min(vis.uw * bmp.width, el.w * spec.targetDpi);
      const wantH = Math.min(vis.vh * bmp.height, el.h * spec.targetDpi);
      const jpg = await jpegFromWindow(bmp, vis, wantW, wantH);
      const img = await doc.embedJpg(jpg);
      page.drawImage(img, { x: X(el.x), y: Y(el.y + el.h), width: el.w * 72, height: el.h * 72 });
    }
    function drawText(el: TextEl) {
      const font = fonts[el.font]; const set = charsets[el.font];
      const color = col(el.color);
      el.lines.forEach((raw, i) => {
        const line = Array.from(raw).filter((ch) => set.has(ch.codePointAt(0)!)).join('');
        if (!line) return;
        const track = (el.track ?? 0) * el.size;
        const width = font.widthOfTextAtSize(line, el.size) + track * Math.max(0, line.length - 1);
        const off = el.align === 'center' ? (el.w * 72 - width) / 2 : el.align === 'right' ? el.w * 72 - width : 0;
        const baseY = el.y + baselineOffset(el.size, el.lh, i);
        if (el.rotate) {
          // rotated about (el.x, el.y): clockwise by `rotate` degrees on the page
          const rad = (el.rotate * Math.PI) / 180;
          const lx = off, ly = (baseY - el.y) * 72;           // local offset (pt, y down)
          const dx = lx * Math.cos(rad) - ly * Math.sin(rad), dy = lx * Math.sin(rad) + ly * Math.cos(rad);
          page.drawText(line, { x: X(el.x) + dx, y: Y(el.y) - dy, size: el.size, font, color, rotate: degrees(-el.rotate) });
        } else if (track) {
          let x = X(el.x) + off;
          for (const ch of Array.from(line)) { page.drawText(ch, { x, y: Y(baseY), size: el.size, font, color }); x += font.widthOfTextAtSize(ch, el.size) + track; }
        } else {
          page.drawText(line, { x: X(el.x) + off, y: Y(baseY), size: el.size, font, color });
        }
      });
    }
  }
  cache.forEach((v) => v.close());
  return doc.save();
}
