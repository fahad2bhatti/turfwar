import { GRID_SIZE } from './constants';

export interface CaptureResult {
  /** Every cell that became `playerId`'s (committed trail + enclosed area). */
  capturedIndices: number[];
  /** victim player id -> number of that victim's owned cells taken. */
  stolenByVictim: Map<number, number>;
  /** rival ids whose trail lies inside the captured area (caller BONKs them). */
  trappedVictims: number[];
}

/**
 * All 4-connected cells from (r0,c0) (exclusive) to (r1,c1) (inclusive), flat indices.
 * Cardinal-only supercover so a diagonal move never leaves a 1-tile corner leak.
 */
export function traceCells(r0: number, c0: number, r1: number, c1: number, n = GRID_SIZE): number[] {
  const nr = Math.abs(r1 - r0);
  const nc = Math.abs(c1 - c0);
  const sr = Math.sign(r1 - r0);
  const sc = Math.sign(c1 - c0);
  const out: number[] = [];
  let r = r0, c = c0, ir = 0, ic = 0;
  for (let i = 0; i < nr + nc; i++) {
    // compare (ic+.5)/nc with (ir+.5)/nr; ties step along the column first
    if ((1 + 2 * ic) * nr - (1 + 2 * ir) * nc <= 0) { c += sc; ic++; } else { r += sr; ir++; }
    out.push(r * n + c);
  }
  return out;
}

/** Nearest cell owned by `id` to world point (x,z); returns its centre, or null if none. */
export function nearestOwnedCell(
  owner: Uint8Array, n: number, id: number, x: number, z: number,
): { x: number; z: number } | null {
  let best = -1, bestD = Infinity;
  for (let i = 0; i < n * n; i++) {
    if (owner[i] !== id) continue;
    const dx = (i % n) + 0.5 - x, dz = Math.floor(i / n) + 0.5 - z;
    const d = dx * dx + dz * dz;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best < 0 ? null : { x: (best % n) + 0.5, z: Math.floor(best / n) + 0.5 };
}

// Reused buffers: zero per-capture allocation for the 64x64 BFS.
let bufCells = 0;
let compId = new Int32Array(0);
let queue = new Int32Array(0);
let compSize = new Int32Array(0);
let compEnemy = new Int32Array(0);
let compBorder = new Uint8Array(0);

function ensureBuffers(cells: number): void {
  if (bufCells === cells) return;
  bufCells = cells;
  compId = new Int32Array(cells);
  queue = new Int32Array(cells);
  compSize = new Int32Array(cells + 1);
  compEnemy = new Int32Array(cells + 1);
  compBorder = new Uint8Array(cells + 1);
}

/**
 * Connected-component exterior BFS capture.
 * 1 commit trail -> owner; 2 label 4-connected non-owned components; 3 pick the exterior
 * (largest border-touching, tie: most enemy cells; none touch -> largest overall);
 * 4 every other component becomes owned; 5 report trapped rival trails.
 */
export function captureTerritory(
  owner: Uint8Array, trail: Uint8Array, playerId: number, n = GRID_SIZE,
): CaptureResult {
  const cells = n * n;
  ensureBuffers(cells);
  const capturedIndices: number[] = [];
  const stolenByVictim = new Map<number, number>();

  for (let i = 0; i < cells; i++) {
    if (trail[i] !== playerId) continue;
    const prev = owner[i];
    if (prev !== 0 && prev !== playerId) stolenByVictim.set(prev, (stolenByVictim.get(prev) ?? 0) + 1);
    owner[i] = playerId;
    trail[i] = 0;
    capturedIndices.push(i);
  }

  compId.fill(0);
  let comps = 0;
  for (let start = 0; start < cells; start++) {
    if (owner[start] === playerId || compId[start] !== 0) continue;
    const id = ++comps;
    let head = 0, tail = 0, size = 0, enemy = 0, border = 0;
    queue[tail++] = start;
    compId[start] = id;
    while (head < tail) {
      const cur = queue[head++];
      const r = (cur / n) | 0, c = cur - r * n;
      size++;
      if (owner[cur] !== 0) enemy++;
      if (r === 0 || c === 0 || r === n - 1 || c === n - 1) border = 1;
      if (r > 0) { const k = cur - n; if (owner[k] !== playerId && compId[k] === 0) { compId[k] = id; queue[tail++] = k; } }
      if (r < n - 1) { const k = cur + n; if (owner[k] !== playerId && compId[k] === 0) { compId[k] = id; queue[tail++] = k; } }
      if (c > 0) { const k = cur - 1; if (owner[k] !== playerId && compId[k] === 0) { compId[k] = id; queue[tail++] = k; } }
      if (c < n - 1) { const k = cur + 1; if (owner[k] !== playerId && compId[k] === 0) { compId[k] = id; queue[tail++] = k; } }
    }
    compSize[id] = size; compEnemy[id] = enemy; compBorder[id] = border;
  }

  let exterior = 0, anyBorder = false;
  for (let id = 1; id <= comps; id++) if (compBorder[id]) { anyBorder = true; break; }
  for (let id = 1; id <= comps; id++) {
    if (anyBorder && !compBorder[id]) continue;
    if (exterior === 0 || compSize[id] > compSize[exterior] ||
        (compSize[id] === compSize[exterior] && compEnemy[id] > compEnemy[exterior])) exterior = id;
  }

  for (let i = 0; i < cells; i++) {
    const cid = compId[i];
    if (cid === 0 || cid === exterior) continue;
    const prev = owner[i];
    if (prev !== 0) stolenByVictim.set(prev, (stolenByVictim.get(prev) ?? 0) + 1);
    owner[i] = playerId;
    capturedIndices.push(i);
  }

  const trapped = new Set<number>();
  for (let k = 0; k < capturedIndices.length; k++) {
    const t = trail[capturedIndices[k]];
    if (t !== 0 && t !== playerId) trapped.add(t);
  }
  return { capturedIndices, stolenByVictim, trappedVictims: [...trapped] };
}
