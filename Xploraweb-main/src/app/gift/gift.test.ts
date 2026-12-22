import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
// @ts-expect-error — plain .mjs helper shared with the seed/QR scripts
import { validateCatalog, EXPECTED_IDS } from '../../../scripts/gift/catalog.mjs';
import { isGiftPath, redactGiftUrl } from './giftPaths';

const ROOT = join(__dirname, '..', '..', '..');
// The catalog lives in git-ignored gift-data/private/ (public repo — no spoilers),
// so these checks run locally and are skipped in CI.
const CATALOG = join(ROOT, 'gift-data/private/GoXplora_24_Adventures.json');
const hasCatalog = existsSync(CATALOG);
const sortKeys = (v: any): any => Array.isArray(v) ? v.map(sortKeys)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v;
const catalog = hasCatalog ? JSON.parse(readFileSync(CATALOG, 'utf-8')) : null;

describe.skipIf(!hasCatalog)('Christmas 2026 gift catalog', () => {
  it('is exactly two collections of twelve with the approved IDs', () => {
    expect(validateCatalog(catalog)).toBe(true);
    const ids = catalog.collections.flatMap((c: any) => c.adventures.map((a: any) => a.id));
    expect(ids).toEqual([...EXPECTED_IDS['montreal-for-two'], ...EXPECTED_IDS['townships-montreal-for-two']]);
    expect(new Set(ids).size).toBe(24);
  });

  it('has no parents’ collection', () => {
    const text = JSON.stringify(catalog).toLowerCase();
    expect(text).not.toMatch(/hudson|québec city collection|quebec city collection/);
  });

  it('is byte-for-byte the approved catalog, rebuilt 2026-12-21 (no editorial drift)', () => {
    // sha256 of the canonical JSON (sorted keys). Titles aren't spelled out here: public repo.
    // {{Place}} / {{Shown|Search}} markers only add maps links to route stops (see
    // routeStops.ts); they are not editorial changes, so they are stripped before hashing.
    const canon = JSON.stringify(sortKeys(catalog)).replace(/\{\{([^{}|]+?)(?:\|[^{}]+?)?\}\}/g, '$1');
    expect(createHash('sha256').update(canon).digest('hex')).toBe('8214ff7a169093224fa8e5e0abf768705195772bb118d5ad43d0754785993c1f');
  });

  it('seed SQL is regenerated from the JSON (no drift)', () => {
    const seedPath = join(ROOT, 'gift-data/private/002_gift_seed.sql');
    const before = readFileSync(seedPath, 'utf-8');
    execFileSync(process.execPath, [join(ROOT, 'scripts/gift/build-seed.mjs')]);
    expect(readFileSync(seedPath, 'utf-8')).toBe(before);
    for (const id of [...EXPECTED_IDS['montreal-for-two'], ...EXPECTED_IDS['townships-montreal-for-two']]) {
      expect(before).toContain(`"id":"${id}"`);
    }
  });
});

describe('gift paths', () => {
  it('recognises gift routes only', () => {
    expect(isGiftPath('/g/abc')).toBe(true);
    expect(isGiftPath('/gift')).toBe(true);
    expect(isGiftPath('/gift/join/x')).toBe(true);
    expect(isGiftPath('/gifts')).toBe(false);
    expect(isGiftPath('/neighbourhoods')).toBe(false);
  });

  it('redacts tokens, invites and collection ids before analytics', () => {
    expect(redactGiftUrl('https://www.goxplora.ca/g/0123456789abcdef0123456789abcdef'))
      .toBe('https://www.goxplora.ca/g/:token');
    expect(redactGiftUrl('/gift/join/deadbeefdeadbeefdeadbeefdeadbeef')).toBe('/gift/join/:invite');
    expect(redactGiftUrl('/gift/3f1c2a7e-1111-4222-8333-944445555666/journal/M07'))
      .toBe('/gift/:collection/journal/M07');
    expect(redactGiftUrl('/neighbourhoods/limoilou')).toBe('/neighbourhoods/limoilou');
  });
});
