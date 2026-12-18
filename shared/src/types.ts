import type { BOT_PERSONAS, SKINS } from './constants';

export type SkinId = (typeof SKINS)[number]['id'];
export type PersonaName = keyof typeof BOT_PERSONAS;

export type Mode = 'express' | 'classic'; // express = Load-Shedding Blackout on
export type MatchPhase = 'COUNTDOWN' | 'PLAYING' | 'OVERTIME' | 'GAME_OVER';
/** Client app states (superset of MatchPhase). */
export type AppState =
  | 'MENU' | 'LOBBY' | MatchPhase | 'PAUSED' | 'RECONNECTING';
export type BlackoutState = 'off' | 'warning' | 'active';
export type PowerupType = 'speed' | 'shield' | 'coin';
export type BonkType = 'cut' | 'self';
export type BotState = 'WALL_AVOID' | 'FLEE' | 'HUNT' | 'EXPAND' | 'LOOP_BACK';
export type GameOverReason = 'timer' | 'dominance' | 'ko' | 'abandoned';

export interface Player {
  slot: number; // 0-based; owner/trail grid value is slot + 1 (0 = neutral)
  id: number; // slot + 1
  name: string;
  skinId: SkinId;
  isBot: boolean;
  x: number;
  z: number;
  yaw: number;
  targetYaw: number;
  alive: boolean;
  ownedCount: number;
  trailHistory: number[]; // cell indices, oldest first
  stunTimer: number;
  invincibleTimer: number;
  speedBoostTimer: number;
  shieldTimer: number;
  score: number;
  coins: number;
  kos: number;
  totalCaptured: number;
  combo: number;
  milestonesHit: number; // count of MILESTONES already awarded
}

export interface Powerup {
  id: number;
  type: PowerupType;
  x: number;
  z: number;
}

export interface Ranking {
  slot: number;
  name: string;
  pct: number;
  kos: number;
  coins: number;
}

/** [slot, x, z, yaw, flags, ownedCount, score] — flags bit0 stunned, bit1 invincible, bit2 shield, bit3 boost, bit4 ko */
export type PlayerTuple = [number, number, number, number, number, number, number];

export interface SnapshotPlayer {
  slot: number;
  name: string;
  skinId: SkinId;
  isBot: boolean;
}

export interface TickUpdate {
  t: number;
  timer: number;
  phase: MatchPhase;
  blackoutState: BlackoutState;
  players: PlayerTuple[];
  ownerDiffs: [number, number][];
  trailDiffs: [number, number][];
  powerups: Powerup[];
}

export interface RoomSnapshot {
  roomCode: string;
  yourSlot: number;
  sessionToken: string;
  gridOwner: Uint8Array;
  gridTrail: Uint8Array;
  players: SnapshotPlayer[];
  powerups: Powerup[];
  timer: number;
  phase: MatchPhase;
  mode: Mode;
  blackoutState: BlackoutState;
}

type Ack<T = object> = (res: ({ ok: true } & T) | { ok: false; error: string }) => void;

export interface ClientToServerEvents {
  'room:quickjoin': (p: { name: string; skinId: SkinId; mode: Mode; sessionToken?: string }) => void;
  'room:create': (p: { name: string; skinId: SkinId; mode: Mode; roomCode?: string }, ack: Ack<{ roomCode: string }>) => void;
  'room:join': (p: { roomCode: string; name: string; skinId: SkinId; sessionToken?: string }, ack: Ack) => void;
  'player:input': (p: { angle: number; seq: number }) => void;
  'match:rematch': () => void;
}

export interface ServerToClientEvents {
  'room:snapshot': (s: RoomSnapshot) => void;
  'tick:update': (u: TickUpdate) => void;
  'event:bonk': (e: { victimSlot: number; attackerSlot: number; type: BonkType }) => void;
  'event:shield_break': (e: { slot: number }) => void;
  'event:capture': (e: { slot: number; gainedPct: number; cellsCount: number; combo: number; stolenTotal: number }) => void;
  'event:milestone': (e: { slot: number; pct: number; coins: number }) => void;
  'event:ko': (e: { victimSlot: number; bySlot: number }) => void;
  'event:powerup': (e: { slot: number; type: PowerupType }) => void;
  'event:blackout': (e: { state: BlackoutState }) => void;
  'room:player_notice': (e: { text: string }) => void;
  'match:over': (e: { rankings: Ranking[]; reason: GameOverReason }) => void;
}

/** Persisted under localStorage key `tw98_v1`. */
export interface SaveData {
  bestPct: number;
  coins: number;
  totalWins: number;
  streak: number;
  ownedSkins: SkinId[];
  equippedSkin: SkinId;
  playerName: string;
  muted: boolean;
  mode: Mode;
  mapId: string;
}
