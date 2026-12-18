import {
  BOT_PERSONAS, GameSimulation, SKINS, TICK_DT, type Mode, type RoomSnapshot, type SimSlot, type SkinId,
} from '@turfwar/shared';

export const MAX_PLAYERS = 6;
const skinOk = (s: unknown): s is SkinId => SKINS.some((k) => k.id === s);
export const cleanName = (n: unknown) => (typeof n === 'string' ? n.trim().slice(0, 12) : '') || 'Player';

interface Member { id: string; name: string; skinId: SkinId; slot: number }
export type Emit = (to: string | null, name: string, data: unknown) => void; // to = socket id, or null = whole room

/** One online match: lobby -> authoritative 20 Hz sim with bots filling empty slots. */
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
    this.emit(null, 'room:player_notice', { text: `${this.members.length}/${MAX_PLAYERS} players in room ${this.isPrivate ? this.code : ''}` });
    if (this.members.length === MAX_PLAYERS) this.start();
    else if (!this.lobbyTimer) this.lobbyTimer = setTimeout(() => this.start(), this.isPrivate ? 20000 : 8000);
    return true;
  }

  start(): void {
    if (this.sim || !this.members.length) return;
    if (this.lobbyTimer) clearTimeout(this.lobbyTimer);
    const bots = Object.keys(BOT_PERSONAS);
    const slots: SimSlot[] = this.members.map((m) => ({ name: m.name, skinId: m.skinId, isBot: false }));
    while (slots.length < MAX_PLAYERS) slots.push({ name: bots[slots.length - this.members.length], skinId: 'dome', isBot: true });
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
    if (this.sim) { this.sim.makeBot(m.slot); m.id = ''; } else this.members = this.members.filter((x) => x !== m);
    if (!this.members.some((x) => x.id)) this.close();
  }

  close(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.lobbyTimer) clearTimeout(this.lobbyTimer);
    this.timer = this.lobbyTimer = null;
    this.onEmpty();
  }
}
