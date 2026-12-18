import { expect, test } from 'vitest';
import { openDb } from '../server/src/db';

test('stores valid scores, ranks by pct, rejects junk', () => {
  const db = openDb(':memory:');
  expect(db.add({ name: 'Ali', pct: 40.04, kos: 2, won: true })).toBe(true);
  expect(db.add({ name: ' Bo ', pct: 55, kos: 0 })).toBe(true);
  for (const bad of [null, { name: '', pct: 5, kos: 0 }, { name: 'x', pct: 101, kos: 0 }, { name: 'x', pct: NaN, kos: 0 }, { name: 'x', pct: '9', kos: 0 }])
    expect(db.add(bad)).toBe(false);
  expect(db.top().map((r) => r.name)).toEqual(['Bo', 'Ali']);
  expect(db.top()[1].pct).toBe(40);
});
