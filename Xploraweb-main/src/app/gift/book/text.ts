// Text measuring, wrapping and fitting. The browser measures with the real
// fonts (canvas); tests pass a simple stand-in. Line breaks are decided once
// here and reused by both the on-screen preview and the PDF, so they match.

export type FontKey = 'display' | 'displayItalic' | 'body' | 'bodyBold';
export type Measure = (text: string, font: FontKey, sizePt: number) => number; // inches

export const FONT_CSS: Record<FontKey, { family: string; weight: number; style: 'normal' | 'italic' }> = {
  display: { family: 'Fraunces', weight: 600, style: 'normal' },
  displayItalic: { family: 'Fraunces', weight: 400, style: 'italic' },
  body: { family: 'Inter', weight: 400, style: 'normal' },
  bodyBold: { family: 'Inter', weight: 600, style: 'normal' },
};

export interface TextEl {
  type: 'text';
  lines: string[];
  x: number; y: number; w: number;       // y = top of the first line box
  font: FontKey; size: number; lh: number; // size in pt, lh = line-height multiple
  color: string;
  align: 'left' | 'center' | 'right';
  track?: number;                          // letter-spacing in em (caps labels)
  rotate?: number;                         // degrees, around (x, y)
}

export const lineHeightIn = (size: number, lh: number) => (size * lh) / 72;
/** Baseline of line i, measured from the element's y. */
export const baselineOffset = (size: number, lh: number, i: number) =>
  i * lineHeightIn(size, lh) + (lineHeightIn(size, lh) - size / 72) / 2 + (size / 72) * 0.8;

export function wrap(text: string, font: FontKey, size: number, width: number, m: Measure, track = 0): string[] {
  const out: string[] = [];
  const w = (s: string) => m(s, font, size) + (track ? (s.length * track * size) / 72 : 0);
  for (const para of String(text ?? '').replace(/\r/g, '').split('\n')) {
    if (!para.trim()) { out.push(''); continue; }
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (w(next) <= width) { line = next; continue; }
      if (line) { out.push(line); line = ''; }
      if (w(word) <= width) { line = word; continue; }
      // a single very long word: break it by characters
      let chunk = '';
      for (const ch of word) {
        if (w(chunk + ch) > width && chunk) { out.push(chunk); chunk = ch; } else chunk += ch;
      }
      line = chunk;
    }
    if (line) out.push(line);
  }
  while (out.length && out[out.length - 1] === '') out.pop();
  return out;
}

export interface Block {
  text: string; font: FontKey; size: number; lh: number; color: string;
  /** Space above this block (inches), ignored for the first block. */
  gap?: number; track?: number; upper?: boolean; align?: TextEl['align'];
}

export interface Fitted { els: TextEl[]; height: number; overflow: boolean; scale: number }

/** Lays blocks out top-to-bottom in a box, shrinking type (down to 72 %) until it fits. */
export function fitBlocks(blocks: Block[], box: { x: number; y: number; w: number; h: number }, m: Measure, minScale = 0.72): Fitted {
  const live = blocks.filter((b) => b.text && b.text.trim());
  const run = (scale: number) => {
    let y = box.y; const els: TextEl[] = [];
    live.forEach((b, i) => {
      if (i) y += (b.gap ?? 0.12) * scale;
      const size = b.size * scale;
      const txt = b.upper ? b.text.toUpperCase() : b.text;
      const lines = wrap(txt, b.font, size, box.w, m, b.track ?? 0);
      els.push({ type: 'text', lines, x: box.x, y, w: box.w, font: b.font, size, lh: b.lh, color: b.color, align: b.align ?? 'left', track: b.track });
      y += lines.length * lineHeightIn(size, b.lh);
    });
    return { els, height: y - box.y };
  };
  let scale = 1;
  let r = run(scale);
  while (r.height > box.h && scale > minScale + 1e-9) { scale = Math.max(minScale, +(scale - 0.04).toFixed(2)); r = run(scale); }
  return { ...r, overflow: r.height > box.h + 1e-6, scale };
}

/** Browser measurer using the loaded web fonts. */
export function canvasMeasure(): Measure {
  const ctx = document.createElement('canvas').getContext('2d')!;
  const cache = new Map<string, number>();
  return (text, font, size) => {
    const f = FONT_CSS[font];
    const key = `${font}|${size}|${text}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    ctx.font = `${f.style} ${f.weight} 100px ${f.family}, Georgia, serif`;
    const px = ctx.measureText(text).width; // at 100px
    const inches = (px / 100) * (size / 72);
    if (cache.size > 20000) cache.clear();
    cache.set(key, inches);
    return inches;
  };
}
