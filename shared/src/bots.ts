import { BOT_PERSONAS, GRID_SIZE, MAP_CENTER, type BotPersona } from './constants';
import { nearestOwnedCell } from './capture';
import type { BotState, Player } from './types';

export interface BotBrain {
  state: BotState;
  expandLeft: number; // trail cells still to lay before turning back
  loopLeft: number; // flank cells still to lay
  loopBase: number; // heading when the loop started
  loopSide: number; // +1 / -1
  loopPhase: 0 | 1;
  stuckTimer: number;
  lastCell: number;
  hunting: boolean;
}

export interface BotWorld {
  owner: Uint8Array;
  trail: Uint8Array;
  players: readonly Player[];
}

export const newBrain = (): BotBrain => ({
  state: 'EXPAND', expandLeft: 0, loopLeft: 0, loopBase: 0, loopSide: 1, loopPhase: 0,
  stuckTimer: 0, lastCell: -1, hunting: false,
});

const N = GRID_SIZE;
const DEG = Math.PI / 180;
const cellOf = (x: number, z: number) => Math.floor(z) * N + Math.floor(x);
const personaOf = (name: string): BotPersona =>
  (BOT_PERSONAS as Record<string, BotPersona>)[name] ?? BOT_PERSONAS.Pip;

/** Returns the desired heading (radians; direction = (cos, sin) in x,z). rnd() in [0,1). */
export function botThink(
  b: BotBrain, p: Player, w: BotWorld, dt: number, rnd: () => number,
): number {
  const persona = personaOf(p.name);
  const cell = cellOf(p.x, p.z);
  const trailLen = p.trailHistory.length;
  const toward = (x: number, z: number) => Math.atan2(z - p.z, x - p.x);
  const home = () => {
    const o = nearestOwnedCell(w.owner, N, p.id, p.x, p.z);
    return o ? toward(o.x, o.z) : toward(MAP_CENTER, MAP_CENTER);
  };

  // anti-stuck watchdog: 1.2 s on the same cell (stunned bots are handled by the caller)
  if (cell === b.lastCell) b.stuckTimer += dt; else { b.stuckTimer = 0; b.lastCell = cell; }
  if (b.stuckTimer >= 1.2) {
    b.stuckTimer = 0;
    b.state = 'EXPAND'; b.expandLeft = 0;
    return home();
  }

  // WALL_AVOID
  const edge = Math.min(p.x, p.z, N - p.x, N - p.z);
  if (edge < 2.5) {
    b.state = 'WALL_AVOID';
    const inward = toward(MAP_CENTER, MAP_CENTER);
    return inward + (rnd() < 0.5 ? -1 : 1) * (rnd() * 30 * DEG);
  }

  // FLEE: carrying a long trail with a rival close by
  if (trailLen >= 4) {
    for (const q of w.players) {
      if (q === p || !q.alive) continue;
      const dx = q.x - p.x, dz = q.z - p.z;
      if (dx * dx + dz * dz < persona.fleeRadius ** 2) { b.state = 'FLEE'; return home(); }
    }
  }

  // HUNT: short trail, a vulnerable rival trail close by (rolled once per hunt)
  if (trailLen < 6) {
    let best = -1, bestD = 100; // 10 cells squared
    for (const q of w.players) {
      if (q === p || !q.alive || q.invincibleTimer > 0 || q.shieldTimer > 0) continue;
      for (const idx of q.trailHistory) {
        const dx = (idx % N) + 0.5 - p.x, dz = Math.floor(idx / N) + 0.5 - p.z;
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = idx; }
      }
    }
    if (best >= 0) {
      if (!b.hunting) b.hunting = rnd() < persona.aggression;
      if (b.hunting) { b.state = 'HUNT'; return toward((best % N) + 0.5, Math.floor(best / N) + 0.5); }
    } else b.hunting = false;
  }

  // inside own land: start a fresh outing
  if (trailLen === 0) {
    if (b.state !== 'EXPAND' || b.expandLeft <= 0) {
      b.state = 'EXPAND';
      b.expandLeft = persona.expandMin + Math.floor(rnd() * (persona.expandMax - persona.expandMin + 1));
      b.loopPhase = 0;
    }
  }

  let heading = p.yaw;
  if (b.state === 'EXPAND' || b.state === 'WALL_AVOID' || b.state === 'FLEE' || b.state === 'HUNT') {
    if (b.state !== 'EXPAND') { b.state = 'EXPAND'; if (b.expandLeft <= 0) b.expandLeft = persona.expandMin; }
    if (trailLen >= b.expandLeft && trailLen > 0) {
      b.state = 'LOOP_BACK'; b.loopPhase = 0; b.loopBase = p.yaw;
      b.loopSide = rnd() < 0.5 ? -1 : 1;
      b.loopLeft = 4 + Math.floor(rnd() * 4);
    }
  }
  if (b.state === 'LOOP_BACK') {
    if (b.loopPhase === 0) {
      heading = b.loopBase + b.loopSide * 90 * DEG;
      b.loopLeft -= dt * 7; // ~cells walked at BASE_SPEED
      if (b.loopLeft <= 0) b.loopPhase = 1;
    } else heading = home();
  }

  // self-trail deflection: look 2 cells ahead
  const ax = p.x + Math.cos(heading) * 2, az = p.z + Math.sin(heading) * 2;
  if (ax >= 0 && az >= 0 && ax < N && az < N) {
    const ahead = cellOf(ax, az);
    if (w.trail[ahead] === p.id && p.trailHistory.indexOf(ahead) < trailLen - 2) heading += 65 * DEG;
  }
  return heading;
}
