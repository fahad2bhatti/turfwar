import { io, type Socket } from 'socket.io-client';
import {
  BOT_PERSONAS, CELL_COUNT, GameSimulation, TICK_DT, type Mode, type SimEvent, type SkinId, type TickUpdate,
  type ClientToServerEvents, type ServerToClientEvents, type PlayerTuple,
} from '@turfwar/shared';

export interface Handlers {
  onStart(owner: Uint8Array, trail: Uint8Array, names: string[], skins: SkinId[]): void;
  onTick(u: TickUpdate): void;
  onEvent(e: SimEvent): void;
}

export interface HudPlayer { name: string; ownedCount: number; alive: boolean }
export interface Transport {
  readonly slot: number;
  readonly players: readonly HudPlayer[];
  sendInput(angle: number): void;
  update(dt: number): void;
  close(): void;
}

/** Offline Solo transport: runs the shared simulation in-page at a fixed 20 Hz. */
export class LocalTransport implements Transport {
  readonly slot = 0;
  private sim: GameSimulation;
  private acc = 0;

  constructor(private h: Handlers, name: string, skinId: SkinId, mode: Mode) {
    const bots = Object.keys(BOT_PERSONAS);
    this.sim = new GameSimulation({
      mode, seed: (Math.random() * 2 ** 32) >>> 0,
      slots: [{ name, skinId, isBot: false }, ...bots.map((n) => ({ name: n, skinId: 'dome' as SkinId, isBot: true }))],
    });
    h.onStart(
      this.sim.owner.slice(0, CELL_COUNT), this.sim.trail.slice(0, CELL_COUNT),
      this.sim.players.map((p) => p.name), this.sim.players.map((p) => p.skinId),
    );
  }

  get players() { return this.sim.players; }
  close(): void {}
  sendInput(angle: number): void { this.sim.setInput(0, angle); }

  /** Call every frame with real dt (seconds). */
  update(dt: number): void {
    this.acc += Math.min(dt, 0.25);
    while (this.acc >= TICK_DT) {
      this.acc -= TICK_DT;
      const u = this.sim.step();
      this.h.onTick(u);
      for (const e of this.sim.events) this.h.onEvent(e);
    }
  }
}

type Join = { kind: 'quick' } | { kind: 'create'; code?: string } | { kind: 'join'; code: string };
const EVENTS = ['event:bonk', 'event:shield_break', 'event:capture', 'event:milestone', 'event:ko', 'event:powerup', 'event:blackout', 'match:over'] as const;

/** Online transport: the server owns the sim; we send our heading and render its ticks. */
export class SocketTransport implements Transport {
  slot = 0;
  players: HudPlayer[] = [];
  private sock: Socket<ServerToClientEvents, ClientToServerEvents>;
  private lastSent = 0;

  constructor(
    url: string, private h: Handlers, name: string, skinId: SkinId, mode: Mode, join: Join,
    private notice: (text: string) => void, onFail: (why: string) => void, onCode: (code: string) => void = () => {},
  ) {
    const s = (this.sock = io(url, { reconnection: false, timeout: 60000 }) as Socket<ServerToClientEvents, ClientToServerEvents>);
    s.on('connect_error', () => { s.close(); onFail('Server unreachable'); });
    s.on('disconnect', () => onFail('Disconnected'));
    s.on('connect', () => {
      if (join.kind === 'quick') s.emit('room:quickjoin', { name, skinId, mode });
      else if (join.kind === 'create') s.emit('room:create', { name, skinId, mode, roomCode: join.code }, (r) => (r.ok ? onCode(r.roomCode) : onFail(r.error)));
      else s.emit('room:join', { roomCode: join.code, name, skinId }, (r) => { if (!r.ok) onFail(r.error); });
    });
    s.on('room:player_notice', (e) => notice(e.text));
    s.on('room:snapshot', (snap) => {
      this.slot = snap.yourSlot;
      this.players = snap.players.map((p) => ({ name: p.name, ownedCount: 0, alive: true }));
      // socket.io delivers binary as ArrayBuffer in browsers (Buffer in Node): normalise
      h.onStart(new Uint8Array(snap.gridOwner), new Uint8Array(snap.gridTrail), snap.players.map((p) => p.name), snap.players.map((p) => p.skinId));
    });
    s.on('tick:update', (u) => {
      u.players.forEach((t: PlayerTuple) => { const p = this.players[t[0]]; if (p) { p.ownedCount = t[5]; p.alive = (t[4] & 16) === 0; } });
      h.onTick(u);
    });
    for (const n of EVENTS) s.on(n, ((data: never) => h.onEvent({ name: n, data } as SimEvent)) as never);
  }

  sendInput(angle: number): void {
    const now = performance.now();
    if (now - this.lastSent < 50) return; // match the 20 Hz tick
    this.lastSent = now;
    this.sock.emit('player:input', { angle, seq: 0 });
  }
  update(): void {}
  close(): void { this.sock.removeAllListeners(); this.sock.close(); }
}
