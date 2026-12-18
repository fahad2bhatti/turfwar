import { expect, test } from 'vitest';
import { Room } from '../server/src/room';

test('room fills with bots, ticks to game over, hands leavers to AI', () => {
  const log: string[] = [];
  let closed = 0;
  const room = new Room('ABCD', 'classic', true, (to, name) => log.push(`${to ?? '*'}:${name}`), () => closed++);
  expect(room.join('a', 'Ali', 'crown')).toBe(true);
  expect(room.join('b', '  ', 'bogus')).toBe(true);
  room.start();
  expect(log).toContain('a:room:snapshot');
  expect(room.sim!.players.map((p) => p.isBot)).toEqual([false, false, true, true, true, true]);
  expect(room.sim!.players[1].name).toBe('Player');
  expect(room.sim!.players[1].skinId).toBe('dome');
  expect(room.join('c', 'Late', 'dome')).toBe(false); // already started
  room.leave('b');
  expect(room.sim!.players[1].isBot).toBe(true);
  for (let i = 0; i < 20 * 400 && !room.sim!.over; i++) room.tick();
  expect(room.sim!.over).toBeTruthy();
  expect(log).toContain('*:match:over');
  expect(closed).toBe(1);
});
