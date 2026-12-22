// Route stops are free text. A stop can mark a destination with {{Place}} (or
// {{Shown text|Search for}}); the marked name becomes a link that opens a maps
// search. Unmarked text, and stops with no marker, stay plain: we never guess.

export type StopPart = { text: string; query?: string };

const MARK = /\{\{([^{}|]+?)(?:\|([^{}]+?))?\}\}/g;

export function splitStop(stop: string): StopPart[] {
  const parts: StopPart[] = [];
  let last = 0;
  for (const m of stop.matchAll(MARK)) {
    const idx = m.index ?? 0;
    if (idx > last) parts.push({ text: stop.slice(last, idx) });
    parts.push({ text: m[1].trim(), query: (m[2] ?? m[1]).trim() });
    last = idx + m[0].length;
  }
  if (last < stop.length) parts.push({ text: stop.slice(last) });
  return parts.length ? parts : [{ text: stop }];
}

/** Plain text of a stop (markers removed), for searches and text exports. */
export const stopText = (stop: string) => splitStop(stop).map((p) => p.text).join('');

/** A maps search for the place within the card's area, e.g. "Example Bakery, Sampleville, Old Quarter". */
export function mapsUrl(query: string, area: string): string {
  const where = area.split('•').map((s) => s.trim()).filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${query}, ${where}`)}`;
}
