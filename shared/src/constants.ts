export const GAME_TITLE = 'TURF WAR';
export const GAME_SUBTITLE = 'Coach 98 \u2022 Qabza Karo!';

export const GRID_SIZE = 64;
export const CELL_COUNT = GRID_SIZE * GRID_SIZE; // 4096
export const TILE_SIZE = 1.0;
export const MAP_CENTER = 31.5;
export const WORLD_MIN = 0.4;
export const WORLD_MAX = 63.6;

export const PLAYER_SLOTS = 6;
export const BASE_RADIUS = 2; // 5x5 = 25 cells = 0.61% of map

export interface Cell { readonly r: number; readonly c: number }

export const SPAWN_CENTERS: readonly Cell[] = [
  { r: 42, c: 50 },
  { r: 52, c: 32 },
  { r: 42, c: 13 },
  { r: 21, c: 13 },
  { r: 11, c: 32 },
  { r: 21, c: 50 },
];

/** Initial facing for each slot: points toward arena centre. */
export const SPAWN_YAW: readonly number[] = SPAWN_CENTERS.map((s) =>
  Math.atan2(MAP_CENTER - s.r, MAP_CENTER - s.c),
);

export const TICK_HZ = 20;
export const TICK_DT = 1 / TICK_HZ; // 0.05
export const BASE_SPEED = 7.0; // cells/s (0.350 cells/tick)
export const SPEED_BOOST_MULT = 1.45; // 10.15 cells/s
export const TURN_RATE_RAD = 9.5; // rad/s

export const MATCH_DURATION_S = 180;
export const OVERTIME_DURATION_S = 20;
export const COUNTDOWN_S = 3;

export const BONK_STUN_S = 0.9;
export const BONK_SHIELD_S = 1.5;

export const POWERUP_SHIELD_S = 6.0;
export const POWERUP_SPEED_S = 5.0;
export const POWERUP_SPAWN_INTERVAL_S = 12.0;
export const MAX_ACTIVE_POWERUPS = 3;
export const POWERUP_PICKUP_RADIUS = 1.0;
export const POWERUP_WEIGHTS = { speed: 0.4, shield: 0.35, coin: 0.25 } as const;

export const HEAD_ON_RADIUS = 0.72;

export const BLACKOUT_TRIGGER_ELAPSED_S = 105;
export const BLACKOUT_WARN_S = 2.0;
export const BLACKOUT_DURATION_S = 8.0;

export const MILESTONES = [
  { pct: 5, coins: 10 },
  { pct: 10, coins: 20 },
  { pct: 20, coins: 35 },
  { pct: 35, coins: 50 },
  { pct: 50, coins: 100 },
] as const;

export const CUT_SCORE = 100;
export const CUT_COINS = 3;
export const KO_SCORE = 250;
export const KO_COINS = 15;
export const COIN_PICKUP_VALUE = 5;
export const DOMINANCE_COINS = 100; // 100% territory

export const RECONNECT_GRACE_MS = 10_000;
export const QUICK_CONNECT_TIMEOUT_MS = 2500;
export const MAX_ROOMS = 20;
export const ROOM_IDLE_TTL_MS = 300_000;
export const MAX_INPUT_RATE_HZ = 30;
export const MAX_NAME_LENGTH = 12;

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no ambiguous chars
export const ROOM_CODE_LENGTH = 4;

export interface PaletteEntry {
  readonly name: string;
  readonly color: string;
  readonly dark: string;
  readonly trail: string;
}

export const PLAYER_PALETTE: readonly PaletteEntry[] = [
  { name: 'You', color: '#FFD426', dark: '#D69E00', trail: '#FFF4B8' },
  { name: 'Bubbles', color: '#16C64F', dark: '#0B8F36', trail: '#B5F8C5' }, // contrast vs lime grass
  { name: 'Rocket', color: '#FF7A2F', dark: '#C9500C', trail: '#FFD0B0' },
  { name: 'Zippy', color: '#8B5CF6', dark: '#5B2EC9', trail: '#D8C7FF' },
  { name: 'Jelly', color: '#FF3B6B', dark: '#C91645', trail: '#FFB5C8' },
  { name: 'Pip', color: '#06B6D4', dark: '#02849C', trail: '#B8F2FF' }, // backup name: Biscuit #EF4444
];

export interface BotPersona {
  readonly aggression: number;
  readonly expandMin: number;
  readonly expandMax: number;
  readonly fleeRadius: number;
}

export const BOT_PERSONAS = {
  Pip: { aggression: 0.15, expandMin: 4, expandMax: 7, fleeRadius: 8.0 },
  Bubbles: { aggression: 0.3, expandMin: 5, expandMax: 8, fleeRadius: 7.5 },
  Jelly: { aggression: 0.25, expandMin: 6, expandMax: 10, fleeRadius: 8.0 },
  Zippy: { aggression: 0.42, expandMin: 4, expandMax: 7, fleeRadius: 6.5 },
  Rocket: { aggression: 0.55, expandMin: 5, expandMax: 9, fleeRadius: 6.0 },
} as const satisfies Record<string, BotPersona>;

export const SKINS = [
  { id: 'dome', name: 'Dome Cap', cost: 0 },
  { id: 'topi', name: 'Desi Topi', cost: 30 },
  { id: 'headphones', name: 'Neon Phones', cost: 50 },
  { id: 'aviators', name: 'Aviators', cost: 75 },
  { id: 'rickshaw', name: 'Rickshaw Cap', cost: 110 },
  { id: 'crown', name: 'Gold Crown', cost: 180 },
  { id: 'cat', name: 'Neko Cat', cost: 60 },
  { id: 'robot', name: 'Robo Antenna', cost: 90 },
  { id: 'wizard', name: 'Wizard Hat', cost: 120 },
  { id: 'viking', name: 'Viking Horns', cost: 140 },
  { id: 'ninja', name: 'Ninja Band', cost: 100 },
  { id: 'astro', name: 'Astro Helmet', cost: 200 },
] as const;

/** Visual themes (same 64x64 rules on every map). */
export const MAPS = [
  { id: 'grass', name: 'Cricket Ground', a: '#86dc4a', b: '#7ed343', sky: '#6BC8FF', ground: '#4f8f2a' },
  { id: 'desert', name: 'Thar Desert', a: '#f2d089', b: '#e8c277', sky: '#ffcf8a', ground: '#b58a4a' },
  { id: 'snow', name: 'Northern Snow', a: '#f4fbff', b: '#dcecf7', sky: '#a9d6f5', ground: '#9fb8cc' },
  { id: 'candy', name: 'Candy Land', a: '#ffc8e6', b: '#ffb0d8', sky: '#d9b8ff', ground: '#c77fb0' },
] as const;
export type MapId = (typeof MAPS)[number]['id'];
