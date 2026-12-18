import type { SaveData } from '@turfwar/shared';

const KEY = 'tw98_v1';
const DEFAULTS: SaveData = {
  bestPct: 0, coins: 0, totalWins: 0, streak: 0, ownedSkins: ['dome'], equippedSkin: 'dome',
  playerName: 'You', muted: false, mode: 'express', mapId: 'grass',
};

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS }; // private mode / corrupt JSON: play on with defaults
  }
}

export function writeSave(s: SaveData): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or blocked */ }
}
