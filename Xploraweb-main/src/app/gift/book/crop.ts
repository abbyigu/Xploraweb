import { DEFAULT_CROP, type Crop } from './spec';

export interface Win { u: number; v: number; uw: number; vh: number }
export interface Rect { x: number; y: number; w: number; h: number }

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** The part of a photo (as 0–1 fractions) that fills a cell of the given
 * aspect ratio: "cover" fit, then zoomed in around the focal point. */
export function cropWindow(photoAspect: number, cellAspect: number, crop: Crop = DEFAULT_CROP): Win {
  let uw = 1, vh = 1;
  if (photoAspect > cellAspect) uw = cellAspect / photoAspect; else vh = photoAspect / cellAspect;
  const z = clamp(crop.zoom || 1, 1, 4);
  uw /= z; vh /= z;
  const cx = clamp(crop.fx ?? 0.5, uw / 2, 1 - uw / 2);
  const cy = clamp(crop.fy ?? 0.5, vh / 2, 1 - vh / 2);
  return { u: cx - uw / 2, v: cy - vh / 2, uw, vh };
}

/** Sub-window visible through `clip` when the whole `cell` shows `win`. */
export function clipWindow(win: Win, cell: Rect, clip: Rect): Win {
  const u0 = (clip.x - cell.x) / cell.w, u1 = (clip.x + clip.w - cell.x) / cell.w;
  const v0 = (clip.y - cell.y) / cell.h, v1 = (clip.y + clip.h - cell.y) / cell.h;
  return { u: win.u + u0 * win.uw, v: win.v + v0 * win.vh, uw: (u1 - u0) * win.uw, vh: (v1 - v0) * win.vh };
}

/** Effective print resolution of a photo in a cell, from the pixels it really has. */
export function effectiveDpi(pxW: number, pxH: number, cell: Rect, crop: Crop = DEFAULT_CROP): number {
  const win = cropWindow(pxW / pxH, cell.w / cell.h, crop);
  return Math.min((win.uw * pxW) / cell.w, (win.vh * pxH) / cell.h);
}
