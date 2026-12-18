import { describe, expect, it } from 'vitest';
import { GameSimulation, botThink, newBrain, TICK_DT, nearestOwnedCell } from '../shared/src';

const sim = () => {
  const s = new GameSimulation({
    mode: 'classic', seed: 3,
    slots: [{ name: 'Pip', skinId: 'dome', isBot: true }, { name: 'Rocket', skinId: 'dome', isBot: true }],
  });
  s.phase = 'PLAYING'; s.timer = 180;
  return s;
};

describe('bots', () => {
  it('anti-stuck watchdog heads back to the nearest owned tile after 1.2 s', () => {
    const s = sim();
    const p = s.players[0];
    p.x = 35.5; p.z = 35.5;
    const b = newBrain();
    const w = { owner: s.owner, trail: s.trail, players: s.players };
    let angle = 0;
    for (let i = 0; i < 40; i++) { angle = botThink(b, p, w, TICK_DT, () => 0.5); if (i > 0 && b.stuckTimer === 0) break; }
    const o = nearestOwnedCell(s.owner, 64, p.id, p.x, p.z)!;
    expect(angle).toBeCloseTo(Math.atan2(o.z - p.z, o.x - p.x), 5);
  });

  it('wall avoidance turns inward', () => {
    const s = sim();
    const p = s.players[0];
    p.x = 1; p.z = 32;
    const a = botThink(newBrain(), p, { owner: s.owner, trail: s.trail, players: s.players }, TICK_DT, () => 0.5);
    expect(Math.cos(a)).toBeGreaterThan(0.5); // heading east, away from x=0
  });

  it('full bot match stays valid and finishes', () => {
    const s = new GameSimulation({
      mode: 'express', seed: 11,
      slots: ['Pip', 'Bubbles', 'Jelly', 'Zippy', 'Rocket', 'Pip'].map((name) => ({ name, skinId: 'dome' as const, isBot: true })),
    });
    for (let i = 0; i < (3 + 200) / TICK_DT && s.phase !== 'GAME_OVER'; i++) s.step();
    expect(s.phase).toBe('GAME_OVER');
    const owned = s.players.map((p) => p.ownedCount);
    const actual = new Array(7).fill(0);
    for (const v of s.owner) actual[v]++;
    s.players.forEach((p, i) => expect(p.ownedCount).toBe(actual[i + 1]));
    expect(owned.some((n) => n > 25)).toBe(true); // bots actually expanded
  });
});
