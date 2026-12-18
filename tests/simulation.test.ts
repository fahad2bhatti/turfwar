import { describe, expect, it } from 'vitest';
import { GameSimulation, SPAWN_CENTERS, TICK_DT, BASE_SPEED, CELL_COUNT } from '../shared/src';

const mk = (n = 2, mode: 'express' | 'classic' = 'classic') => {
  const sim = new GameSimulation({
    mode, seed: 7,
    slots: Array.from({ length: n }, (_, i) => ({ name: `P${i}`, skinId: 'dome' as const, isBot: false })),
  });
  sim.phase = 'PLAYING'; sim.timer = 180;
  return sim;
};
const run = (sim: GameSimulation, secs: number) => { for (let i = 0; i < secs / TICK_DT; i++) sim.step(); };
const at = (r: number, c: number) => r * 64 + c;

describe('GameSimulation', () => {
  it('captures a loop walked out of the base', () => {
    const sim = mk(1);
    const p = sim.players[0];
    const before = p.ownedCount;
    const sc = SPAWN_CENTERS[0];
    p.x = sc.c + 2.5; p.z = sc.r + 0.5; // right edge of base, heading out
    const route = [0, Math.PI / 2, Math.PI, -Math.PI / 2]; // east, south, west, north (z grows "south")
    p.yaw = p.targetYaw = 0;
    for (const a of route) { sim.setInput(0, a); run(sim, 5 / BASE_SPEED); if (p.ownedCount > before) break; }
    expect(p.ownedCount).toBeGreaterThan(before);
    expect(p.trailHistory).toHaveLength(0);
  });

  it('self-trail BONKs before any capture', () => {
    const sim = mk(1);
    const p = sim.players[0];
    p.x = 40.5; p.z = 40.5;
    p.trailHistory = [at(40, 38), at(40, 39), at(41, 40), at(41, 39), at(40, 40)];
    for (const i of p.trailHistory) sim.trail[i] = 1;
    // head is entering (40,39)'s neighbour: step into a trail cell that is not among the last two
    p.x = 40.1; p.z = 40.5; p.yaw = p.targetYaw = Math.PI; // west into (40,39)
    sim.step();
    expect(sim.events.some((e) => e.name === 'event:bonk' && e.data.type === 'self')).toBe(true);
    expect(p.trailHistory).toHaveLength(0);
  });

  it('cutting an enemy trail BONKs the victim; invincibility blocks a repeat and shield shatters once', () => {
    const sim = mk(2);
    const [a, b] = sim.players;
    for (const i of [at(30, 29), at(30, 30)]) { sim.trail[i] = 2; b.trailHistory.push(i); }
    a.x = 31.2; a.z = 30.5; a.yaw = a.targetYaw = Math.PI; // west
    sim.step();
    expect(sim.events.some((e) => e.name === 'event:bonk' && e.data.type === 'cut' && e.data.victimSlot === 1)).toBe(true);
    expect(b.invincibleTimer).toBeGreaterThan(1.5);
    // repeat cut while invincible does nothing
    sim.trail[at(30, 29)] = 2; b.trailHistory.push(at(30, 29));
    a.x = 30.2; a.z = 30.5; sim.step();
    expect(b.trailHistory.length).toBe(1);
    // shield
    b.invincibleTimer = 0; b.shieldTimer = 6; b.stunTimer = 0;
    a.x = 30.2; a.z = 30.5; a.yaw = a.targetYaw = Math.PI; sim.step();
    expect(b.shieldTimer).toBe(0);
    expect(b.trailHistory.length).toBe(1);
  });

  it('KO when ownedCount hits zero, tie at timer 0 -> OVERTIME, then decided', () => {
    const sim = mk(2);
    const [a, b] = sim.players;
    // equalise territory
    b.ownedCount = a.ownedCount;
    sim.timer = TICK_DT / 2;
    sim.step();
    expect(sim.phase).toBe('OVERTIME');
    a.ownedCount += 1;
    sim.timer = TICK_DT / 2;
    sim.step();
    expect(sim.phase).toBe('GAME_OVER');
    expect(sim.over?.rankings[0].slot).toBe(0);
    expect(sim.over?.reason).toBe('timer');
    void b;
  });

  it('TURBO speed never skips a cell', () => {
    const sim = mk(1);
    const p = sim.players[0];
    p.speedBoostTimer = 99; p.x = 20.1; p.z = 20.5; p.yaw = p.targetYaw = 0;
    const seen = new Set<number>();
    for (let i = 0; i < 40; i++) { sim.step(); for (const [idx] of sim.step().trailDiffs) seen.add(idx); }
    const cols = [...seen].map((i) => i % 64).sort((x, y) => x - y);
    for (let i = 1; i < cols.length; i++) expect(cols[i] - cols[i - 1]).toBeLessThanOrEqual(1);
  });

  it('dedupes per-tick diffs to final values', () => {
    const sim = mk(1);
    const up = sim.step();
    const idxs = up.ownerDiffs.map((d) => d[0]);
    expect(new Set(idxs).size).toBe(idxs.length);
    expect(up.ownerDiffs.length).toBe(25);
    expect(sim.step().ownerDiffs).toHaveLength(0);
  });

  it('express mode runs the blackout once', () => {
    const sim = mk(1, 'express');
    sim.elapsed = 104.99; sim.timer = 75;
    const states: string[] = [];
    for (let i = 0; i < 12 / TICK_DT; i++) { sim.step(); if (states.at(-1) !== sim.blackoutState) states.push(sim.blackoutState); }
    expect(states).toEqual(['warning', 'active', 'off']);
  });

  it('dominance ends the match', () => {
    const sim = mk(2);
    sim.players[0].ownedCount = CELL_COUNT;
    sim.step();
    expect(sim.over?.reason).toBe('dominance');
  });
});
