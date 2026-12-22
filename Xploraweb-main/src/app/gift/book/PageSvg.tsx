import { memo } from 'react';
import logoUrl from '../assets/goxplora-logo.png';
import { clipWindow, cropWindow } from './crop';
import { compassPrims } from './compass';
import { C, type BookPhoto, type El, type ImageEl, type Page } from './layout';
import { baselineOffset, FONT_CSS } from './text';
import type { PrintSpec } from './spec';

const pts = (a: Array<[number, number]>) => a.map((p) => p.join(',')).join(' ');

function Compass({ cx, cy, r, color }: { cx: number; cy: number; r: number; color: string }) {
  const c = compassPrims(cx, cy, r);
  return (
    <g>
      <circle cx={c.ring.cx} cy={c.ring.cy} r={c.ring.r} fill="none" stroke={color} strokeWidth={c.ring.width} opacity={0.75} />
      {c.ticks.map((t, i) => <line key={i} x1={t[0]} y1={t[1]} x2={t[2]} y2={t[3]} stroke={color} strokeWidth={c.tickWidth} strokeLinecap="round" opacity={0.9} />)}
      <polygon points={pts(c.bottom)} fill={color} opacity={0.5} />
      <polygon points={pts(c.top)} fill={color} />
      <circle cx={c.dot.cx} cy={c.dot.cy} r={c.dot.r} fill={C.deep} stroke={color} strokeWidth={c.tickWidth * 0.7} />
    </g>
  );
}

function Img({ el, photo, url, selected, onPick }: { el: ImageEl; photo?: BookPhoto; url?: string; selected: boolean; onPick?: (el: ImageEl) => void }) {
  if (!photo) return <rect x={el.x} y={el.y} width={el.w} height={el.h} fill="#D9E5E7" />;
  const win = cropWindow(photo.w / photo.h, el.cell.w / el.cell.h, el.crop);
  const full = { x: el.cell.x - (win.u * el.cell.w) / win.uw, y: el.cell.y - (win.v * el.cell.h) / win.vh, w: el.cell.w / win.uw, h: el.cell.h / win.vh };
  void clipWindow;
  const id = `clip-${el.photoId.replace(/[^a-z0-9]/gi, '')}-${el.x.toFixed(3)}-${el.y.toFixed(3)}-${el.w.toFixed(3)}`;
  return (
    <g onClick={onPick ? () => onPick(el) : undefined} style={onPick ? { cursor: 'pointer' } : undefined}>
      <clipPath id={id}><rect x={el.x} y={el.y} width={el.w} height={el.h} /></clipPath>
      <g clipPath={`url(#${id})`}>
        {url ? <image href={url} x={full.x} y={full.y} width={full.w} height={full.h} preserveAspectRatio="none" /> : <rect x={el.x} y={el.y} width={el.w} height={el.h} fill="#D9E5E7" />}
      </g>
      {selected && <rect x={el.x} y={el.y} width={el.w} height={el.h} fill="none" stroke={C.teal} strokeWidth={0.05} />}
    </g>
  );
}

function Element({ el, photos, urls, selectedPhoto, onPick }: { el: El; photos: Map<string, BookPhoto>; urls: Record<string, string>; selectedPhoto?: string | null; onPick?: (el: ImageEl) => void }) {
  switch (el.type) {
    case 'rect': return <rect x={el.x} y={el.y} width={el.w} height={el.h} fill={el.fill} opacity={el.opacity} />;
    case 'line': return <line x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2} stroke={el.stroke} strokeWidth={el.width / 72} />;
    case 'compass': return <Compass cx={el.cx} cy={el.cy} r={el.r} color={el.color} />;
    case 'logo': return <image href={logoUrl} x={el.x} y={el.y} width={el.w} height={el.h} preserveAspectRatio="xMidYMid meet" />;
    case 'image': return <Img el={el} photo={photos.get(el.photoId)} url={urls[el.photoId]} selected={selectedPhoto === el.photoId} onPick={onPick} />;
    case 'text': {
      const f = FONT_CSS[el.font];
      const anchor = el.align === 'center' ? 'middle' : el.align === 'right' ? 'end' : 'start';
      const x = el.align === 'center' ? el.x + el.w / 2 : el.align === 'right' ? el.x + el.w : el.x;
      return (
        <g transform={el.rotate ? `rotate(${el.rotate} ${el.x} ${el.y})` : undefined}>
          {el.lines.map((ln, i) => ln && (
            <text key={i} x={x} y={el.y + baselineOffset(el.size, el.lh, i)} fontSize={el.size / 72} fontFamily={`${f.family}, Georgia, serif`} fontWeight={f.weight} fontStyle={f.style}
              fill={el.color} textAnchor={anchor} letterSpacing={el.track ? `${el.track}em` : undefined}>{ln}</text>
          ))}
        </g>
      );
    }
  }
}

interface Props {
  page: Page; spec: PrintSpec; photos: Map<string, BookPhoto>; urls: Record<string, string>;
  guides?: boolean; selectedPhoto?: string | null; onPick?: (el: ImageEl) => void;
}

/** One page (or the cover wrap) as an inch-based SVG with the bleed drawn around it. */
export const PageSvg = memo(function PageSvg({ page, spec, photos, urls, guides, selectedPhoto, onPick }: Props) {
  const b = spec.bleed;
  return (
    <svg className="bk-page" viewBox={`${-b} ${-b} ${page.w + 2 * b} ${page.h + 2 * b}`} role="img" aria-label={page.label}>
      <clipPath id={`bleed-${page.id}`}><rect x={-b} y={-b} width={page.w + 2 * b} height={page.h + 2 * b} /></clipPath>
      <g clipPath={`url(#bleed-${page.id})`}>
        <rect x={-b} y={-b} width={page.w + 2 * b} height={page.h + 2 * b} fill={page.bg} />
        {page.els.map((el, i) => <Element key={i} el={el} photos={photos} urls={urls} selectedPhoto={selectedPhoto} onPick={onPick} />)}
      </g>
      {guides && (
        <g fill="none" pointerEvents="none">
          <rect x={-b} y={-b} width={page.w + 2 * b} height={page.h + 2 * b} stroke="#E0457B" strokeWidth={0.015} strokeDasharray="0.08 0.06" />
          <rect x={0} y={0} width={page.w} height={page.h} stroke="#119FB3" strokeWidth={0.02} />
          {page.side === 'C' ? (
            <rect x={spec.coverWrap + spec.safe} y={spec.coverWrap + spec.safe} width={page.w - 2 * (spec.coverWrap + spec.safe)} height={page.h - 2 * (spec.coverWrap + spec.safe)} stroke="#33C0A3" strokeWidth={0.015} strokeDasharray="0.1 0.06" />
          ) : (
            <rect x={page.side === 'L' ? spec.safe : spec.safe + spec.gutter} y={spec.safe} width={page.w - 2 * spec.safe - spec.gutter} height={page.h - 2 * spec.safe} stroke="#33C0A3" strokeWidth={0.015} strokeDasharray="0.1 0.06" />
          )}
        </g>
      )}
    </svg>
  );
});
