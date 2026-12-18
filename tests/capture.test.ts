import { describe, expect, it } from 'vitest';
import { captureTerritory, traceCells } from '../shared/src/capture';

const N = 8;
const grid = () => ({ owner: new Uint8Array(N * N), trail: new Uint8Array(N * N) });
const at = (r: number, c: number) => r * N + c;

describe('captureTerritory', () => {
  it('captures a simple interior loop and clears the trail', () => {
    const { owner, trail } = grid();
    owner[at(2, 2)] = 1; // entry/exit anchor
    for (const [r, c] of [[2, 3], [2, 4], [3, 4], [4, 4], [4, 3], [4, 2], [3, 2]]) trail[at(r, c)] = 1;
    const res = captureTerritory(owner, trail, 1, N);
    expect(owner[at(3, 3)]).toBe(1); // interior
    expect(trail.every((v) => v === 0)).toBe(true);
    expect(res.capturedIndices).toContain(at(3, 3));
  });

  it('captures a wall-hugging corner pocket', () => {
    const { owner, trail } = grid();
    owner[at(0, 2)] = 1; owner[at(2, 0)] = 1;
    for (const [r, c] of [[1, 2], [2, 2], [2, 1]]) trail[at(r, c)] = 1;
    captureTerritory(owner, trail, 1, N);
    for (const [r, c] of [[0, 0], [0, 1], [1, 0], [1, 1]]) expect(owner[at(r, c)]).toBe(1);
    expect(owner[at(5, 5)]).toBe(0);
  });

  it('leaves disconnected islands intact', () => {
    const { owner, trail } = grid();
    owner[at(7, 7)] = 2; // enemy island far away
    owner[at(2, 2)] = 1;
    for (const [r, c] of [[2, 3], [2, 4], [3, 4], [4, 4], [4, 3], [4, 2], [3, 2]]) trail[at(r, c)] = 1;
    captureTerritory(owner, trail, 1, N);
    expect(owner[at(7, 7)]).toBe(2);
  });

  it('reports stolen cells and trapped rival trails', () => {
    const { owner, trail } = grid();
    owner[at(2, 2)] = 1; owner[at(3, 3)] = 2;
    trail[at(3, 2)] = 2; // rival trail inside the loop
    for (const [r, c] of [[2, 3], [2, 4], [3, 4], [4, 4], [4, 3], [4, 2]]) trail[at(r, c)] = 1;
    owner[at(3, 1)] = 1; trail[at(2, 1)] = 1; trail[at(4, 1)] = 1;
    const res = captureTerritory(owner, trail, 1, N);
    expect(res.stolenByVictim.get(2)).toBe(1);
    expect(res.trappedVictims).toEqual([2]);
  });
});

describe('traceCells', () => {
  it('is 4-connected for diagonal moves (no corner leaks)', () => {
    const cells = traceCells(0, 2, 2, 0, N);
    expect(cells).toHaveLength(4);
    let prev = at(0, 2);
    for (const c of cells) {
      const d = Math.abs((c % N) - (prev % N)) + Math.abs(Math.floor(c / N) - Math.floor(prev / N));
      expect(d).toBe(1);
      prev = c;
    }
    expect(prev).toBe(at(2, 0));
  });
});
