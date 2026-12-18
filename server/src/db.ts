import { DatabaseSync } from 'node:sqlite';

export interface ScoreRow { name: string; pct: number; kos: number; mode: string; won: number; at: number }

/** SQLite via Node's built-in driver (no dependency). Pass ':memory:' in tests. */
export function openDb(path: string) {
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS scores (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, pct REAL NOT NULL, kos INTEGER NOT NULL,
    mode TEXT NOT NULL, won INTEGER NOT NULL, at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS scores_pct ON scores(pct DESC);`);
  const ins = db.prepare('INSERT INTO scores (name, pct, kos, mode, won, at) VALUES (?, ?, ?, ?, ?, ?)');
  const top = db.prepare('SELECT name, pct, kos, mode, won, at FROM scores ORDER BY pct DESC, at ASC LIMIT ?');
  return {
    /** Validates at the trust boundary; returns false for junk. */
    add(b: unknown): boolean {
      const o = b as Record<string, unknown> | null;
      if (!o || typeof o.name !== 'string' || typeof o.pct !== 'number' || typeof o.kos !== 'number') return false;
      const name = o.name.trim().slice(0, 12);
      if (!name || !(o.pct >= 0 && o.pct <= 100) || !(o.kos >= 0 && o.kos <= 50)) return false;
      const mode = o.mode === 'classic' ? 'classic' : 'express';
      ins.run(name, Math.round(o.pct * 10) / 10, Math.floor(o.kos), mode, o.won ? 1 : 0, Date.now());
      return true;
    },
    top: (n = 10) => top.all(Math.min(Math.max(n | 0, 1), 50)) as unknown as ScoreRow[],
    close: () => db.close(),
  };
}
