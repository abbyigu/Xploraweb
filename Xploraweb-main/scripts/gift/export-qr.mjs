// Generates print-ready QR codes for the gift cards (24 + the parents' 12 once loaded).
//
// 1. In Supabase → SQL editor, run query 1 of supabase/gift/003_gift_admin_queries.sql
//    and download the result as CSV to gift-data/private/cards-export.csv
// 2. node scripts/gift/export-qr.mjs
//
// Output (git-ignored — the repo is public and these are private links):
//   gift-data/private/qr/<ID>.svg and <ID>.png (1200px, 4-module quiet zone, black on white)
//   gift-data/private/qr/cross-check.csv and cross-check.html (ID, title, final URL, QR preview)
//
// Refuses to write anything unless every catalog ID is present exactly once, every
// URL is a production https://www.goxplora.ca/g/<32-hex token>, and titles
// match the canonical catalog. Scan-test every card on a phone before printing.
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import QRCode from 'qrcode';
import { validateCatalog, loadCatalog, ALL_IDS } from './catalog.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PRIVATE = join(ROOT, 'gift-data/private');
const URL_RE = /^https:\/\/www\.goxplora\.ca\/g\/[0-9a-f]{32}$/;

const catalog = loadCatalog(PRIVATE);
// Optional: `node scripts/gift/export-qr.mjs --only G` writes just the cards whose ID starts with G
// (e.g. the parents' set) and leaves the already-printed M/T files untouched.
const onlyArg = process.argv.find((a) => a.startsWith('--only'));
const only = onlyArg ? (onlyArg.includes('=') ? onlyArg.split('=')[1] : process.argv[process.argv.indexOf(onlyArg) + 1]) : '';
validateCatalog(catalog);
const titles = Object.fromEntries(catalog.collections.flatMap((c) => c.adventures.map((a) => [a.id, a.title])));

function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((c) => c.trim()));
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

const rows = parseCsv(readFileSync(join(PRIVATE, 'cards-export.csv'), 'utf-8'));
const problems = [];
const byId = new Map();
for (const r of rows) {
  if (byId.has(r.adventure_id)) problems.push(`${r.adventure_id}: listed twice`);
  byId.set(r.adventure_id, r);
  if (!URL_RE.test(r.url)) problems.push(`${r.adventure_id}: URL is not a production gift link (${r.url})`);
  if (titles[r.adventure_id] !== r.title) problems.push(`${r.adventure_id}: title "${r.title}" ≠ catalog "${titles[r.adventure_id]}"`);
}
const inCatalog = new Set(Object.keys(titles));
const wantAll = ALL_IDS.filter((id) => inCatalog.has(id));
const want = only ? wantAll.filter((id) => id.startsWith(only)) : wantAll;
if (!want.length) problems.push(`No cards in the catalog match "${only}"`);
for (const id of want) if (!byId.has(id)) problems.push(`${id}: missing`);
for (const id of byId.keys()) if (!wantAll.includes(id)) problems.push(`${id}: not part of this gift`);
if (problems.length) { console.error('Refusing to generate QR codes:\n  ' + problems.join('\n  ')); process.exit(1); }

const OUT = join(PRIVATE, only ? `qr-${only}` : 'qr');
mkdirSync(OUT, { recursive: true });
const opts = { errorCorrectionLevel: 'M', margin: 4, color: { dark: '#000000', light: '#ffffff' } };
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let csv = 'adventure_id,title,url,svg,png\n';
let html = '<!doctype html><meta charset="utf-8"><title>Gift QR cross-check</title><style>body{font-family:system-ui;margin:2rem}td{padding:.4rem .8rem;border-bottom:1px solid #ddd;vertical-align:middle}img{width:110px}</style><h1>Gift QR cross-check (private)</h1><table><tr><th>ID</th><th>Title</th><th>URL</th><th>QR</th></tr>';
for (const id of want) {
  const { title, url } = byId.get(id);
  const svg = await QRCode.toString(url, { ...opts, type: 'svg' });
  writeFileSync(join(OUT, `${id}.svg`), svg);
  await QRCode.toFile(join(OUT, `${id}.png`), url, { ...opts, width: 1200 });
  csv += `${id},"${title.replace(/"/g, '""')}",${url},${id}.svg,${id}.png\n`;
  html += `<tr><td><b>${id}</b></td><td>${esc(title)}</td><td><code>${esc(url)}</code></td><td><img src="${id}.png" alt="QR ${id}"></td></tr>`;
}
writeFileSync(join(OUT, 'cross-check.csv'), csv);
writeFileSync(join(OUT, 'cross-check.html'), html + '</table>');
console.log(`Wrote ${want.length} SVG + ${want.length} PNG QR codes and cross-check files to ${OUT.replace(ROOT + '/', '')}/`);
