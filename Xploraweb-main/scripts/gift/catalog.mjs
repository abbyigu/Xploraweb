// Shared catalog rules for the Christmas 2026 gift (used by the seed builder,
// the QR export script and the unit tests).

export const COLLECTION_THEMES = {
  'montreal-for-two': 'plum',
  'townships-montreal-for-two': 'olive',
};

export const EXPECTED_IDS = {
  'montreal-for-two': Array.from({ length: 12 }, (_, i) => `M${String(i + 1).padStart(2, '0')}`),
  'townships-montreal-for-two': Array.from({ length: 12 }, (_, i) => `T${String(i + 1).padStart(2, '0')}`),
};

const REQUIRED_TEXT = [
  'id', 'title', 'area', 'category', 'envelope_clue', 'best_season', 'duration_estimate',
  'budget_cad_for_two_estimate', 'transport', 'couple_challenge', 'memory_prompt', 'check_before_leaving',
];

/** Throws with a readable message if the catalog isn't exactly the approved 2 × 12. */
export function validateCatalog(catalog) {
  const problems = [];
  const keys = catalog.collections.map((c) => c.id);
  if (keys.length !== 2 || !keys.every((k) => k in EXPECTED_IDS)) {
    problems.push(`Expected collections ${Object.keys(EXPECTED_IDS).join(', ')}; got ${keys.join(', ')}`);
  }
  for (const c of catalog.collections) {
    const ids = c.adventures.map((a) => a.id);
    const expected = EXPECTED_IDS[c.id] ?? [];
    if (JSON.stringify(ids) !== JSON.stringify(expected)) {
      problems.push(`${c.id}: IDs ${ids.join(',')} ≠ ${expected.join(',')}`);
    }
    c.adventures.forEach((a, i) => {
      for (const f of REQUIRED_TEXT) {
        if (typeof a[f] !== 'string' || !a[f].trim()) problems.push(`${a.id}: missing ${f}`);
      }
      if (a.number !== i + 1) problems.push(`${a.id}: number ${a.number} ≠ ${i + 1}`);
      if (!Array.isArray(a.route) || a.route.length !== 4) problems.push(`${a.id}: route must have 4 stops`);
      if (!Array.isArray(a.sources)) problems.push(`${a.id}: sources must be an array`);
      for (const s of a.sources ?? []) {
        if (!/^https:\/\//.test(s)) problems.push(`${a.id}: non-https source ${s}`);
      }
    });
  }
  if (problems.length) throw new Error(`Gift catalog invalid:\n  ${problems.join('\n  ')}`);
  return true;
}
