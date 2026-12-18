export interface Row { name: string; pct: number; kos: number }
const BASE = import.meta.env.VITE_SERVER_URL as string | undefined;

/** Best-effort: the game works offline, so failures are swallowed. */
export async function postScore(body: { name: string; pct: number; kos: number; mode: string; won: boolean }): Promise<void> {
  if (!BASE) return;
  try { await fetch(`${BASE}/scores`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); } catch { /* offline */ }
}

export async function getLeaderboard(): Promise<Row[]> {
  if (!BASE) return [];
  try { return await (await fetch(`${BASE}/leaderboard`)).json() as Row[]; } catch { return []; }
}
