import {
  BOT_PERSONAS, GameSimulation, SKINS, TICK_DT, type Mode, type RoomSnapshot, type SimSlot, type SkinId,
} from '@turfwar/shared';

export const MAX_PLAYERS = 6;
const skinOk = (s: unknown): s is SkinId => SKINS.some((k) => k.id === s);
export const cleanName = (n: unknown) => (typeof n === 'string' ? n.trim().slice(0, 12) : '') || 'Player';

interface Member { id: string; name: string; skinId: SkinId; slot: number }
export type Emit = (to: string | null, name: string, data: unknown) => void; // to = socket id, or null = whole room

const PUBLIC_WAIT_MS = 8000;
const PRIVATE_WAIT_MS = 10000; // after the latest friend joins

/** One online match: lobby -> authoritative 20 Hz sim. Public rooms fill empty slots with bots;
 *  private rooms are friends only and need at least 2 people. */
export class Room {
  members: Member[] = [];
  sim: GameSimulation | null = null;
  timer: ReturnType<typeof setInterval> | null = null;
  lobbyTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(readonly code: string, readonly mode: Mode, readonly isPrivate: boolean, private emit: Emit, private onEmpty: () => void) {}

  get open(): boolean { return !this.sim && this.members.length < MAX_PLAYERS; }

  join(id: string, name: unknown, skin: unknown): boolean {
    if (!this.open) return false;
    this.members.push({ id, name: cleanName(name), skinId: skinOk(skin) ? skin : 'dome', slot: this.members.length });
    const n = this.members.length;
    const text = !this.isPrivate ? `${n}/${MAX_PLAYERS} players, bots fill the rest`
      : n < 2 ? 'Waiting for a friend to join...' : `${n}/${MAX_PLAYERS} friends in, starting in ${PRIVATE_WAIT_MS / 1000}s`;
    this.emit(null, 'room:player_notice', { text });
    if (n === MAX_PLAYERS) this.start();
    else if (this.isPrivate) { if (n >= 2) this.armLobby(PRIVATE_WAIT_MS); } // each join restarts the countdown
    else if (!this.lobbyTimer) this.armLobby(PUBLIC_WAIT_MS);
    return true;
  }

  private armLobby(ms: number): void {
    if (this.lobbyTimer) clearTimeout(this.lobbyTimer);
    this.lobbyTimer = setTimeout(() => this.start(), ms);
  }

  start(): void {
    if (this.sim || !this.members.length || (this.isPrivate && this.members.length < 2)) return;
    if (this.lobbyTimer) clearTimeout(this.lobbyTimer);
    this.lobbyTimer = null;
    this.members.forEach((m, i) => { m.slot = i; }); // lobby leavers leave gaps; slots must be 0..n-1
    const bots = Object.keys(BOT_PERSONAS);
    const slots: SimSlot[] = this.members.map((m) => ({ name: m.name, skinId: m.skinId, isBot: false }));
    while (!this.isPrivate && slots.length < MAX_PLAYERS) slots.push({ name: bots[slots.length - this.members.length], skinId: 'dome', isBot: true });
    const sim = (this.sim = new GameSimulation({ slots, mode: this.mode, seed: (Math.random() * 2 ** 32) >>> 0 }));
    for (const m of this.members) {
      const snap: RoomSnapshot = {
        roomCode: this.code, yourSlot: m.slot, sessionToken: '', // shortcut: no reconnect grace, add sessionToken resume if needed
        gridOwner: sim.owner.slice(), gridTrail: sim.trail.slice(),
        players: sim.players.map((p) => ({ slot: p.slot, name: p.name, skinId: p.skinId, isBot: p.isBot })),
        powerups: sim.powerups, timer: sim.timer, phase: sim.phase, mode: this.mode, blackoutState: sim.blackoutState,
      };
      this.emit(m.id, 'room:snapshot', snap);
    }
    this.timer = setInterval(() => this.tick(), TICK_DT * 1000);
  }

  tick(): void {
    const sim = this.sim;
    if (!sim) return;
    this.emit(null, 'tick:update', sim.step());
    for (const e of sim.events) this.emit(null, e.name, e.data);
    if (sim.over) this.close();
  }

  input(id: string, angle: unknown): void {
    const m = this.members.find((x) => x.id === id);
    if (m && this.sim && typeof angle === 'number') this.sim.setInput(m.slot, angle);
  }

  leave(id: string): void {
    const m = this.members.find((x) => x.id === id);
    if (!m) return;
    if (this.sim) { this.sim.makeBot(m.slot); m.id = ''; } else {
      this.members = this.members.filter((x) => x !== m);
      if (this.isPrivate && this.members.length < 2 && this.lobbyTimer) { clearTimeout(this.lobbyTimer); this.lobbyTimer = null; }
    }
    if (!this.members.some((x) => x.id)) this.close();
  }

  close(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.lobbyTimer) clearTimeout(this.lobbyTimer);
    this.timer = this.lobbyTimer = null;
    this.onEmpty();
  }
}
