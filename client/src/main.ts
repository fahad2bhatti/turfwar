import './styles.css';
import type { Mode } from '@turfwar/shared';
import { Audio } from './audio';
import { postScore } from './api';
import { Input } from './input';
import { type Handlers, LocalTransport, SocketTransport, type Transport } from './network';
import { GameScene } from './scene';
import { drawCard, shareCard } from './share';
import { loadSave, writeSave } from './storage';
import { UI } from './ui';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const game = new GameScene(canvas);
const ui = new UI();
const input = new Input(document.body);
const audio = new Audio();
const save = loadSave();
audio.setMuted(save.muted);
let net: Transport | null = null;
const SERVER = import.meta.env.VITE_SERVER_URL as string | undefined;
let phase = 'MENU';
let lastTimer = 0;
let paused = false;
let lastCount = 0;

const persist = () => writeSave(save);
const needsLogin = () => !save.playerName || save.playerName === 'You';
const login = () => ui.showLogin(save, () => { persist(); menu(); });
const menu = () => {
  net?.close(); net = null; paused = false; menuOpen = false; audio.stopMusic();
  if (needsLogin()) login(); else ui.showStart(save, play, persist, !!SERVER, login);
};

let menuOpen = false;
function setPaused(p: boolean): void {
  if (!net || phase === 'GAME_OVER') return;
  const online = !(net instanceof LocalTransport); // online sims run on the server, so only the overlay opens
  paused = p && !online;
  menuOpen = p;
  if (p) ui.showPause(audio.muted, () => setPaused(false), () => { audio.setMuted(!audio.muted); save.muted = audio.muted; persist(); return audio.muted; }, menu, online);
  else ui.hidePanel();
}
ui.onPause = () => setPaused(!menuOpen);
addEventListener('keydown', (e) => { if (e.key === 'Escape' || e.key.toLowerCase() === 'p') setPaused(!menuOpen); });
document.addEventListener('visibilitychange', () => { if (document.hidden && net instanceof LocalTransport) setPaused(true); });

/** online: undefined = solo, 'quick', 'create', a room code to join, or 're:CODE' to rematch in that room */
function play(name: string, mode: Mode, online?: string): void {
  persist();
  const re = online?.startsWith('re:') ? online.slice(3) : undefined;
  let code = re ?? (online === 'quick' || online === 'create' ? undefined : online);
  // phones: hide the browser bar; ignored where unsupported (iPhone Safari)
  if (matchMedia('(pointer: coarse)').matches) document.documentElement.requestFullscreen?.().catch(() => {});
  game.setMap(save.mapId);
  phase = 'COUNTDOWN'; lastCount = 0; paused = false; menuOpen = false;
  const handlers: Handlers = {
    onStart: (owner: Uint8Array, trail: Uint8Array, names: string[], skins: import('@turfwar/shared').SkinId[]) => { game.start(owner, trail, names, skins, net?.slot ?? 0, !!(online && SERVER) /* net is still null here in solo */); ui.beginMatch(names, net?.slot ?? 0); audio.startMusic(); },
    onTick: (u) => {
      game.applyTick(u);
      lastTimer = u.timer;
      if (u.phase === 'COUNTDOWN') {
        const c = Math.ceil(u.timer);
        ui.say(String(c));
        if (c !== lastCount) { lastCount = c; audio.beep(false); }
      }
      if (phase === 'COUNTDOWN' && u.phase === 'PLAYING') { ui.say('QABZA KARO!'); audio.beep(true); }
      phase = u.phase;
    },
    onEvent: (e) => {
      game.applyEvent(e);
      const me0 = net?.slot ?? 0;
      const mine = (s: number) => s === me0;
      if (e.name === 'event:capture') { if (mine(e.data.slot)) audio.capture(e.data.cellsCount); }
      else if (e.name === 'event:bonk') { audio.bonk(); if (mine(e.data.victimSlot)) ui.say('BONK!'); }
      else if (e.name === 'event:shield_break') audio.shield();
      else if (e.name === 'event:powerup') { if (mine(e.data.slot)) audio.powerup(); }
      else if (e.name === 'event:ko') audio.ko();
      else if (e.name === 'event:milestone') { if (mine(e.data.slot)) { ui.say(`${e.data.pct}%!`); audio.milestone(); } }
      else if (e.name === 'event:blackout') { if (e.data.state === 'warning') { ui.say('LOAD-SHEDDING!'); audio.blackout(); } }
      else if (e.name === 'match:over') {
        const { rankings, reason } = e.data;
        const me = rankings.find((r) => r.slot === me0);
        if (rankings[0].slot === me0) save.totalWins++;
        save.bestPct = Math.max(save.bestPct, me?.pct ?? 0);
        const earned = me?.coins ?? 0;
        save.coins += earned;
        persist();
        void postScore({ name: me?.name ?? 'You', pct: me?.pct ?? 0, kos: me?.kos ?? 0, mode, won: rankings[0].slot === me0 });
        net?.close();
        net = null;
        audio.stopMusic();
        const again = code ? () => play(save.playerName, save.mode, `re:${code}`) : () => play(save.playerName, save.mode, online);
        setTimeout(() => ui.showOver(rankings, reason, earned, again, menu, () => {
          void shareCard(drawCard(rankings, reason), `I got ${me?.pct.toFixed(1)}% in TURF WAR: Coach 98! Qabza Karo!`);
        }, me0, !!code), 600);
      }
    },
  };
  if (online && SERVER) {
    ui.waiting('Connecting... (a sleeping server can take ~40s to wake)', menu, code);
    net = new SocketTransport(SERVER, handlers, name, save.equippedSkin, mode,
      online === 'quick' ? { kind: 'quick' } : online === 'create' || re ? { kind: 'create', code: re } : { kind: 'join', code: online },
      (t) => ui.waiting(t, menu, code), (why) => { menu(); setTimeout(() => ui.say(why), 50); },
      (c) => { code = c; ui.waiting('Waiting for friends...', menu, c); });
  } else net = new LocalTransport(handlers, name, save.equippedSkin, mode);
}

game.setFrame((dt) => {
  if (!net || paused) return;
  net.sendInput(input.angle());
  net.update(dt);
  ui.updateHud(lastTimer, phase, net.players, net.slot, game.awayFromHome());
});
game.run();
if (SERVER) void fetch(`${SERVER}/healthz`).catch(() => {}); // wake a sleeping free-tier server early
const q = new URLSearchParams(location.search);
const invite = q.get('room')?.toUpperCase();
if (q.has('autoplay')) play(save.playerName, save.mode);
else if (invite && SERVER) {
  history.replaceState(null, '', location.pathname); // don't rejoin on refresh
  if (needsLogin()) ui.showLogin(save, () => { persist(); play(save.playerName, save.mode, invite); });
  else play(save.playerName, save.mode, invite);
} else menu();
Object.assign(window, { renderer: game.renderer, game }); // console/devtools inspection
