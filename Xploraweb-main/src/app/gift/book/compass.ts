// The GoXplora compass mark as plain shapes (inches), so the preview and the PDF draw it identically.
export interface CompassPrims {
  ring: { cx: number; cy: number; r: number; width: number };
  ticks: Array<[number, number, number, number]>;
  top: Array<[number, number]>;      // filled in the brand colour
  bottom: Array<[number, number]>;   // same colour at half strength
  dot: { cx: number; cy: number; r: number };
  tickWidth: number;
}
export function compassPrims(cx: number, cy: number, r: number): CompassPrims {
  const u = r / 24;
  return {
    ring: { cx, cy, r: 18.5 * u, width: 1.3 * u },
    ticks: [[cx, cy - 20.5 * u, cx, cy - 16.5 * u], [cx, cy + 16.5 * u, cx, cy + 20.5 * u], [cx - 20.5 * u, cy, cx - 16.5 * u, cy], [cx + 16.5 * u, cy, cx + 20.5 * u, cy]],
    top: [[cx, cy - 13.5 * u], [cx + 4.6 * u, cy], [cx - 4.6 * u, cy]],
    bottom: [[cx, cy + 13.5 * u], [cx + 4.6 * u, cy], [cx - 4.6 * u, cy]],
    dot: { cx, cy, r: 2 * u },
    tickWidth: 1.3 * u,
  };
}
