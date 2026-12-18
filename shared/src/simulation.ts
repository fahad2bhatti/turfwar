import {
  BASE_RADIUS, BASE_SPEED, BLACKOUT_DURATION_S, BLACKOUT_TRIGGER_ELAPSED_S, BLACKOUT_WARN_S,
  BONK_SHIELD_S, BONK_STUN_S, CELL_COUNT, COIN_PICKUP_VALUE, COUNTDOWN_S, CUT_COINS, CUT_SCORE,
  DOMINANCE_COINS, GRID_SIZE as N, HEAD_ON_RADIUS, KO_COINS, KO_SCORE, MATCH_DURATION_S,
  MAX_ACTIVE_POWERUPS, MILESTONES, OVERTIME_DURATION_S, POWERUP_PICKUP_RADIUS, POWERUP_SHIELD_S,
  POWERUP_SPAWN_INTERVAL_S, POWERUP_SPEED_S, POWERUP_WEIGHTS, SPAWN_CENTERS, SPAWN_YAW,
  SPEED_BOOST_MULT, TICK_DT, TURN_RATE_RAD, WORLD_MAX, WORLD_MIN,
} from './constants';
import { captureTerritory, nearestOwnedCell, traceCells } from './capture';
import { botThink, newBrain, type BotBrain } from './bots';
import type {
  BlackoutState, BonkType, GameOverReason, MatchPhase, Mode, Player, Powerup, PowerupType,
  Ranking, ServerToClientEvents, SkinId, TickUpdate,
} from './types';

type EventName =
  | 'event:bonk' | 'event:shield_break' | 'event:capture' | 'event:milestone' | 'event:ko'
  | 'event:powerup' | 'event:blackout' | 'match:over';
export type SimEvent = {
  [K in EventName]: { name: K; data: Parameters<ServerToClientEvents[K]>[0] };
}[EventName];

export interface SimSlot { name: string; skinId: SkinId; isBot: boolean }
export interface SimConfig { slots: SimSlot[]; mode: Mode; seed?: number }

const TAU = Math.PI * 2;
const wrap = (a: number) => ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
const cellOf = (x: number, z: number) => Math.floor(z) * N + Math.floor(x);

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class GameSimulation {
  readonly players: Player[] = [];
  readonly owner = new Uint8Array(CELL_COUNT);
  readonly trail = new Uint8Array(CELL_COUNT);
  powerups: Powerup[] = [];
  phase: MatchPhase = 'COUNTDOWN';
  timer = COUNTDOWN_S; // countdown left, then match time left
  elapsed = 0; // seconds of PLAYING time
  blackoutState: BlackoutState = 'off';
  events: SimEvent[] = [];
  over: { rankings: Ranking[]; reason: GameOverReason } | null = null;
  readonly mode: Mode;

  private rnd: () => number;
  private brains = new Map<number, BotBrain>();
  private dirtyOwner = new Set<number>();
  private dirtyTrail = new Set<number>();
  private spawnTimer = 0;
  private blackoutClock = 0;
  private blackoutDone = false;
  private nextPowerupId = 1;
  private tickCount = 0;

  constructor(cfg: SimConfig) {
    this.mode = cfg.mode;
    this.rnd = mulberry32(cfg.seed ?? 1);
    cfg.slots.forEach((s, slot) => {
      const sc = SPAWN_CENTERS[slot];
      const p: Player = {
        slot, id: slot + 1, name: s.name, skinId: s.skinId, isBot: s.isBot,
        x: sc.c + 0.5, z: sc.r + 0.5, yaw: SPAWN_YAW[slot], targetYaw: SPAWN_YAW[slot],
        alive: true, ownedCount: 0, trailHistory: [], stunTimer: 0, invincibleTimer: 0,
        speedBoostTimer: 0, shieldTimer: 0, score: 0, coins: 0, kos: 0, totalCaptured: 0,
        combo: 0, milestonesHit: 0,
      };
      for (let r = sc.r - BASE_RADIUS; r <= sc.r + BASE_RADIUS; r++) {
        for (let c = sc.c - BASE_RADIUS; c <= sc.c + BASE_RADIUS; c++) {
          this.owner[r * N + c] = p.id; p.ownedCount++; this.dirtyOwner.add(r * N + c);
        }
      }
      this.players.push(p);
      if (s.isBot) this.brains.set(slot, newBrain());
    });
  }

  /** A human left: the AI takes over their slot. */
  makeBot(slot: number): void {
    const p = this.players[slot];
    if (p && !p.isBot) { p.isBot = true; this.brains.set(slot, newBrain()); }
  }

  setInput(slot: number, angle: number): void {
    const p = this.players[slot];
    if (p && Number.isFinite(angle)) p.targetYaw = angle;
  }

  /** Advance one tick; returns the wire update (diffs deduped, final values). */
  step(dt: number = TICK_DT): TickUpdate {
    this.events = [];
    if (this.phase === 'COUNTDOWN') {
      this.timer -= dt;
      if (this.timer <= 0) { this.phase = 'PLAYING'; this.timer = MATCH_DURATION_S; }
    } else if (this.phase !== 'GAME_OVER') {
      this.stepPlay(dt);
    }
    return this.flush();
  }

  private stepPlay(dt: number): void {
    this.elapsed += dt;
    this.stepBlackout(dt);

    this.spawnTimer += dt;
    if (this.spawnTimer >= POWERUP_SPAWN_INTERVAL_S) {
      this.spawnTimer = 0;
      if (this.powerups.length < MAX_ACTIVE_POWERUPS) this.spawnPowerup();
    }

    const world = { owner: this.owner, trail: this.trail, players: this.players };
    for (const p of this.players) {
      if (!p.alive) continue;
      p.stunTimer = Math.max(0, p.stunTimer - dt);
      p.invincibleTimer = Math.max(0, p.invincibleTimer - dt);
      p.speedBoostTimer = Math.max(0, p.speedBoostTimer - dt);
      p.shieldTimer = Math.max(0, p.shieldTimer - dt);
      const brain = this.brains.get(p.slot);
      if (brain && p.stunTimer === 0) p.targetYaw = botThink(brain, p, world, dt, this.rnd);
    }
    for (const p of this.players) if (p.alive && p.stunTimer === 0) this.move(p, dt);
    this.headOn();
    this.pickups();
    this.checkEnd(dt);
  }

  private stepBlackout(dt: number): void {
    if (this.mode !== 'express' || this.blackoutDone) return;
    if (this.blackoutState === 'off' && this.elapsed >= BLACKOUT_TRIGGER_ELAPSED_S) {
      this.blackoutState = 'warning'; this.blackoutClock = 0;
      this.events.push({ name: 'event:blackout', data: { state: 'warning' } });
    } else if (this.blackoutState !== 'off') {
      this.blackoutClock += dt;
      if (this.blackoutState === 'warning' && this.blackoutClock >= BLACKOUT_WARN_S) {
        this.blackoutState = 'active';
        this.events.push({ name: 'event:blackout', data: { state: 'active' } });
      } else if (this.blackoutState === 'active' && this.blackoutClock >= BLACKOUT_WARN_S + BLACKOUT_DURATION_S) {
        this.blackoutState = 'off'; this.blackoutDone = true;
        this.events.push({ name: 'event:blackout', data: { state: 'off' } });
      }
    }
  }

  private move(p: Player, dt: number): void {
    const maxTurn = TURN_RATE_RAD * dt;
    p.yaw = wrap(p.yaw + Math.max(-maxTurn, Math.min(maxTurn, wrap(p.targetYaw - p.yaw))));
    const speed = BASE_SPEED * (p.speedBoostTimer > 0 ? SPEED_BOOST_MULT : 1);
    const r0 = Math.floor(p.z), c0 = Math.floor(p.x);
    p.x = Math.max(WORLD_MIN, Math.min(WORLD_MAX, p.x + Math.cos(p.yaw) * speed * dt));
    p.z = Math.max(WORLD_MIN, Math.min(WORLD_MAX, p.z + Math.sin(p.yaw) * speed * dt));
    const r1 = Math.floor(p.z), c1 = Math.floor(p.x);
    if (r0 === r1 && c0 === c1) return;
    for (const idx of traceCells(r0, c0, r1, c1)) if (this.enterCell(p, idx)) return;
  }

  /** Returns true if the player was bonked (stop walking this tick). */
  private enterCell(p: Player, idx: number): boolean {
    const h = p.trailHistory;
    const t = this.trail[idx];
    // 1. self-trail check comes FIRST (the last two cells are the head's own tail)
    if (t === p.id && h.indexOf(idx) < h.length - 2) { this.bonk(p, null, 'self'); return true; }
    // 2. enemy trail
    const blocked = t !== 0 && t !== p.id && !this.bonk(this.players[t - 1], p, 'cut');
    // 3. lay trail or capture
    if (this.owner[idx] === p.id) {
      if (h.length > 0) this.capture(p);
    } else if (!blocked && this.trail[idx] !== p.id) {
      this.trail[idx] = p.id; h.push(idx); this.dirtyTrail.add(idx);
    }
    return false;
  }

  /** Returns true if the bonk landed (false when blocked by invincibility/shield). */
  private bonk(victim: Player, attacker: Player | null, type: BonkType): boolean {
    if (type === 'cut') {
      if (victim.invincibleTimer > 0) return false;
      if (victim.shieldTimer > 0) {
        victim.shieldTimer = 0;
        this.events.push({ name: 'event:shield_break', data: { slot: victim.slot } });
        return false;
      }
    }
    this.clearTrail(victim);
    victim.stunTimer = BONK_STUN_S;
    victim.invincibleTimer = BONK_STUN_S + BONK_SHIELD_S;
    victim.combo = 0;
    const home = nearestOwnedCell(this.owner, N, victim.id, victim.x, victim.z);
    if (home) { victim.x = home.x; victim.z = home.z; }
    if (attacker && type === 'cut') { attacker.score += CUT_SCORE; attacker.coins += CUT_COINS; }
    this.events.push({
      name: 'event:bonk',
      data: { victimSlot: victim.slot, attackerSlot: attacker ? attacker.slot : victim.slot, type },
    });
    return true;
  }

  private clearTrail(p: Player): void {
    for (const i of p.trailHistory) { if (this.trail[i] === p.id) this.trail[i] = 0; this.dirtyTrail.add(i); }
    p.trailHistory.length = 0;
  }

  private capture(p: Player): void {
    for (const i of p.trailHistory) this.dirtyTrail.add(i);
    p.trailHistory.length = 0;
    const res = captureTerritory(this.owner, this.trail, p.id, N);
    for (const i of res.capturedIndices) this.dirtyOwner.add(i);
    const gained = res.capturedIndices.length;
    p.ownedCount += gained;
    p.totalCaptured += gained;
    p.score += gained;
    p.combo++;
    let stolenTotal = 0;
    for (const [vid, n] of res.stolenByVictim) {
      this.players[vid - 1].ownedCount -= n; stolenTotal += n;
    }
    for (const vid of res.trappedVictims) {
      const v = this.players[vid - 1];
      if (!this.bonk(v, p, 'cut')) this.clearTrail(v); // area is gone either way
    }
    this.events.push({
      name: 'event:capture',
      data: { slot: p.slot, gainedPct: (gained / CELL_COUNT) * 100, cellsCount: gained, combo: p.combo, stolenTotal },
    });
    for (const vid of res.stolenByVictim.keys()) {
      const v = this.players[vid - 1];
      if (v.alive && v.ownedCount <= 0) this.ko(v, p);
    }
    const pct = (p.ownedCount / CELL_COUNT) * 100;
    while (p.milestonesHit < MILESTONES.length && pct >= MILESTONES[p.milestonesHit].pct) {
      const m = MILESTONES[p.milestonesHit++];
      p.coins += m.coins;
      this.events.push({ name: 'event:milestone', data: { slot: p.slot, pct: m.pct, coins: m.coins } });
    }
  }

  private ko(victim: Player, by: Player): void {
    this.clearTrail(victim);
    victim.alive = false;
    by.kos++; by.score += KO_SCORE; by.coins += KO_COINS;
    this.events.push({ name: 'event:ko', data: { victimSlot: victim.slot, bySlot: by.slot } });
  }

  /** Head-on: the shorter trail loses (tie: higher slot); an empty trail is safe at home. */
  private headOn(): void {
    const ps = this.players;
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i], b = ps[j];
        if (!a.alive || !b.alive) continue;
        const dx = a.x - b.x, dz = a.z - b.z;
        if (dx * dx + dz * dz > HEAD_ON_RADIUS * HEAD_ON_RADIUS) continue;
        const [win, lose] = a.trailHistory.length > b.trailHistory.length ? [a, b] : [b, a];
        if (lose.trailHistory.length > 0) this.bonk(lose, win, 'cut');
      }
    }
  }

  private pickups(): void {
    if (this.powerups.length === 0) return;
    const r2 = POWERUP_PICKUP_RADIUS * POWERUP_PICKUP_RADIUS;
    this.powerups = this.powerups.filter((u) => {
      for (const p of this.players) {
        if (!p.alive || (p.x - u.x) ** 2 + (p.z - u.z) ** 2 > r2) continue;
        if (u.type === 'speed') p.speedBoostTimer = POWERUP_SPEED_S;
        else if (u.type === 'shield') p.shieldTimer = POWERUP_SHIELD_S;
        else p.coins += COIN_PICKUP_VALUE;
        this.events.push({ name: 'event:powerup', data: { slot: p.slot, type: u.type } });
        return false;
      }
      return true;
    });
  }

  private spawnPowerup(): void {
    const roll = this.rnd();
    const type: PowerupType = roll < POWERUP_WEIGHTS.speed ? 'speed'
      : roll < POWERUP_WEIGHTS.speed + POWERUP_WEIGHTS.shield ? 'shield' : 'coin';
    this.powerups.push({
      id: this.nextPowerupId++, type,
      x: 4 + this.rnd() * (N - 8), z: 4 + this.rnd() * (N - 8),
    });
  }

  private rankings(): Ranking[] {
    return [...this.players]
      .sort((a, b) => b.ownedCount - a.ownedCount || b.kos - a.kos
        || b.totalCaptured - a.totalCaptured || a.slot - b.slot)
      .map((p) => ({ slot: p.slot, name: p.name, pct: (p.ownedCount / CELL_COUNT) * 100, kos: p.kos, coins: p.coins }));
  }

  private finish(reason: GameOverReason): void {
    this.phase = 'GAME_OVER';
    this.timer = Math.max(0, this.timer);
    this.over = { rankings: this.rankings(), reason };
    this.events.push({ name: 'match:over', data: this.over });
  }

  private checkEnd(dt: number): void {
    this.timer -= dt;
    const full = this.players.find((p) => p.ownedCount >= CELL_COUNT);
    if (full) { full.coins += DOMINANCE_COINS; return this.finish('dominance'); }
    if (this.players.length > 1 && this.players.filter((p) => p.alive).length <= 1) return this.finish('ko');
    if (this.timer > 0) return;
    if (this.phase === 'PLAYING') {
      const [a, b] = this.rankings();
      if (b && a.pct === b.pct) { this.phase = 'OVERTIME'; this.timer = OVERTIME_DURATION_S; return; }
    }
    this.finish('timer');
  }

  private flush(): TickUpdate {
    const ownerDiffs: [number, number][] = [];
    const trailDiffs: [number, number][] = [];
    for (const i of this.dirtyOwner) ownerDiffs.push([i, this.owner[i]]);
    for (const i of this.dirtyTrail) trailDiffs.push([i, this.trail[i]]);
    this.dirtyOwner.clear(); this.dirtyTrail.clear();
    return {
      t: this.tickCount++, timer: this.timer, phase: this.phase, blackoutState: this.blackoutState,
      players: this.players.map((p) => [
        p.slot, p.x, p.z, p.yaw,
        (p.stunTimer > 0 ? 1 : 0) | (p.invincibleTimer > 0 ? 2 : 0) | (p.shieldTimer > 0 ? 4 : 0)
          | (p.speedBoostTimer > 0 ? 8 : 0) | (p.alive ? 0 : 16),
        p.ownedCount, p.score,
      ]),
      ownerDiffs, trailDiffs, powerups: this.powerups,
    };
  }
}
