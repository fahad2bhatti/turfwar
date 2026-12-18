import { getLeaderboard } from './api';
import {
  CELL_COUNT, MAPS, MAX_NAME_LENGTH, PLAYER_PALETTE, ROOM_CODE_LENGTH, SKINS, type Mode, type Ranking, type SaveData,
} from '@turfwar/shared';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text; // never innerHTML with user text
  return e;
};

const set = <T extends object, K extends keyof T>(o: T, k: K, v: T[K]) => { if (o[k] !== v) o[k] = v; };
const legal = () => {
  const p = el('p', 'small legal');
  for (const [t, f] of [['Terms', 'terms'], ['Privacy', 'privacy']]) {
    const a = el('a', '', t);
    a.href = `https://fahad2bhatti.github.io/turfwar/${f}.html`; a.target = '_blank'; a.rel = 'noopener';
    p.append(a, ' ');
  }
  return p;
};
const logo = () => {
  const img = el('img', 'logo');
  img.src = '/logo.webp'; img.alt = 'TURF WAR 98'; img.width = 640; img.height = 640;
  return img;
};

export class UI {
  private root = document.getElementById('ui')!;
  private timerEl = el('div', 'timer');
  private bars = el('div', 'bars');
  private toast = el('div', 'toast');
  private barEls: HTMLElement[] = [];
  private hud = el('div', 'hud');
  private myPct = el('div', 'mypct');
  private home = el('div', 'home', 'Head home!');
  private toastT = 0;
  onPause: () => void = () => {};

  constructor() {
    const pause = el('button', 'alt pause', '\u23F8');
    pause.onclick = () => this.onPause();
    this.hud.append(this.timerEl, this.bars);
    this.hud.append(this.myPct, this.home);
    this.root.append(this.hud, this.toast, pause);
    this.hud.style.display = 'none';
    pause.style.display = 'none';
    this.pauseBtn = pause;
  }
  private pauseBtn: HTMLElement;

  private clearPanel(): void { this.root.querySelectorAll('.panel').forEach((p) => p.remove()); }
  private panel(): HTMLElement {
    this.clearPanel();
    const p = el('div', 'panel');
    // swallow the tap that opened this screen: phones replay it onto whatever button now sits under the finger
    p.style.pointerEvents = 'none';
    setTimeout(() => { p.style.pointerEvents = ''; }, 350);
    this.root.append(p);
    return p;
  }

  /** Guest login: pick a name (and a hat you own). Nothing leaves the phone. */
  showLogin(save: SaveData, onDone: () => void): void {
    this.hud.style.display = 'none'; this.pauseBtn.style.display = 'none';
    const p = this.panel();
    p.classList.add('login');
    const input = el('input');
    input.maxLength = MAX_NAME_LENGTH; input.placeholder = 'Your name';
    input.value = save.playerName === 'You' ? '' : save.playerName;
    const dice = el('button', 'alt dice', '\uD83C\uDFB2');
    dice.setAttribute('aria-label', 'Random name');
    dice.onclick = () => { input.value = randomName(); };
    const nameRow = el('div', 'row');
    nameRow.append(input, dice);
    const hats = el('div', 'strip');
    for (const s of SKINS.filter((k) => save.ownedSkins.includes(k.id))) {
      const b = el('button', save.equippedSkin === s.id ? '' : 'alt', s.name);
      b.onclick = () => { save.equippedSkin = s.id; hats.querySelectorAll('button').forEach((x) => { x.className = x === b ? '' : 'alt'; }); };
      hats.append(b);
    }
    const go = el('button', 'big', "LET'S GO");
    const err = el('p', 'small', '');
    go.onclick = () => {
      const n = input.value.trim().slice(0, MAX_NAME_LENGTH);
      if (n.length < 2) { err.textContent = 'Name must be at least 2 letters'; input.focus(); return; }
      save.playerName = n; onDone();
    };
    input.onkeydown = (e) => { if (e.key === 'Enter') go.click(); };
    p.append(logo(), el('div', 'card-title', 'Play as guest'),
      nameRow, el('p', 'small', 'Hat'), hats, go, err, el('p', 'small', 'No password. Your name and coins stay on this phone.'), legal());
    input.focus();
  }

  showStart(save: SaveData, onPlay: (name: string, mode: Mode, online?: 'quick' | 'create' | string) => void, onSave: () => void, hasServer = false, onProfile: () => void = () => {}): void {
    this.hud.style.display = 'none'; this.pauseBtn.style.display = 'none';
    const back = () => this.showStart(save, onPlay, onSave, hasServer, onProfile);
    const p = this.panel();
    const profile = el('button', 'profile', `\uD83D\uDC64 ${save.playerName}  \u270E`);
    profile.onclick = onProfile;
    const play = el('button', 'big', hasServer ? '\uD83C\uDF0D PLAY ONLINE' : 'PLAY');
    play.onclick = () => onPlay(save.playerName, save.mode, hasServer ? 'quick' : undefined);
    const friends = el('button', 'alt', '\uD83D\uDC65 FRIENDS');
    friends.onclick = () => this.showFriends(save, onPlay, back);
    const bots = el('button', 'alt', '\uD83E\uDD16 BOTS');
    bots.onclick = () => onPlay(save.playerName, save.mode);
    const second = el('div', 'row duo');
    if (hasServer) second.append(friends, bots);

    const modeBtn = el('button', 'chip');
    const label = () => { modeBtn.textContent = save.mode === 'express' ? '\u26A1 Express' : '\u23F1 Classic'; };
    label();
    modeBtn.onclick = () => { save.mode = save.mode === 'express' ? 'classic' : 'express'; label(); onSave(); };
    const mapBtn = el('button', 'chip');
    const mapLabel = () => { mapBtn.textContent = `\uD83D\uDDFA ${MAPS.find((m) => m.id === save.mapId)?.name ?? MAPS[0].name}`; };
    mapLabel();
    mapBtn.onclick = () => { const i = MAPS.findIndex((m) => m.id === save.mapId); save.mapId = MAPS[(i + 1) % MAPS.length].id; mapLabel(); onSave(); };
    const hats = el('button', 'chip', '\uD83C\uDFA9 Hats');
    hats.onclick = () => this.showHats(save, onSave, back);
    const chips = el('div', 'row');
    chips.append(modeBtn, mapBtn, hats);
    p.append(profile, el('span', 'pill coins', `\uD83E\uDE99 ${save.coins}`), logo(), play, second, chips);
  }

  private showFriends(save: SaveData, onPlay: (n: string, m: Mode, online?: string) => void, back: () => void): void {
    const p = this.panel();
    const create = el('button', 'big', '+ CREATE ROOM');
    create.onclick = () => onPlay(save.playerName, save.mode, 'create');
    const code = el('input', 'code');
    code.maxLength = ROOM_CODE_LENGTH; code.placeholder = 'CODE'; code.autocapitalize = 'characters';
    const join = el('button', 'alt', 'JOIN');
    join.onclick = () => { const c = code.value.trim().toUpperCase(); if (c.length === ROOM_CODE_LENGTH) onPlay(save.playerName, save.mode, c); else code.focus(); };
    const row = el('div', 'row friends');
    row.append(code, join);
    const bk = el('button', 'alt', '\u2190 BACK');
    bk.onclick = back;
    p.append(el('h2', 'card-title', 'Play with friends'), el('p', 'small', 'Make a room and send the code. Friends only, no bots.'),
      create, el('p', 'small', 'Got a code?'), row, bk);
  }

  private showHats(save: SaveData, onSave: () => void, back: () => void): void {
    const p = this.panel();
    const grid = el('div', 'row hats');
    for (const s of SKINS) {
      const owned = save.ownedSkins.includes(s.id);
      const b = el('button', save.equippedSkin === s.id ? '' : 'alt', save.equippedSkin === s.id ? `\u2713 ${s.name}` : owned ? s.name : `${s.name} \u2022 ${s.cost}\uD83E\uDE99`);
      b.disabled = !owned && save.coins < s.cost;
      b.onclick = () => {
        if (!owned) { if (save.coins < s.cost) return; save.coins -= s.cost; save.ownedSkins.push(s.id); }
        save.equippedSkin = s.id; onSave(); this.showHats(save, onSave, back);
      };
      grid.append(b);
    }
    const bk = el('button', 'alt', '\u2190 BACK');
    bk.onclick = back;
    p.append(el('h2', 'card-title', 'Hats'),
      el('p', 'small', `\uD83E\uDE99 ${save.coins}  \u2022  Best ${save.bestPct.toFixed(1)}%  \u2022  Wins ${save.totalWins}`), grid, bk);
  }


  beginMatch(names: string[], me = 0): void {
    this.clearPanel();
    this.hud.style.display = 'flex'; this.pauseBtn.style.display = 'block';
    this.bars.replaceChildren();
    this.barEls = names.map((n, i) => {
      const b = el('div', i === me ? 'bar me' : 'bar', n);
      b.style.background = PLAYER_PALETTE[i].color;
      this.bars.append(b);
      return b;
    });
  }

  updateHud(timer: number, phase: string, players: readonly { name: string; ownedCount: number; alive: boolean }[], me = 0, away = false): void {
    const t = Math.max(0, timer);
    // called every frame: only touch the DOM when a value changes, so phones skip needless layout
    set(this.timerEl, 'textContent', phase === 'COUNTDOWN' ? String(Math.ceil(t))
      : `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}${phase === 'OVERTIME' ? ' OT' : ''}`);
    players.forEach((p, i) => {
      const b = this.barEls[i];
      set(b, 'textContent', `${p.name} ${((p.ownedCount / CELL_COUNT) * 100).toFixed(1)}%`);
      set(b.style, 'opacity', p.alive ? '1' : '0.4');
      set(b.style, 'order', String(CELL_COUNT - p.ownedCount)); // flex order = live ranking, no DOM moves
    });
    const mine = players[me];
    if (mine) set(this.myPct, 'textContent', `${((mine.ownedCount / CELL_COUNT) * 100).toFixed(1)}%`);
    set(this.home.style, 'visibility', away && phase !== 'COUNTDOWN' ? 'visible' : 'hidden');
  }

  say(text: string): void {
    this.toast.textContent = text;
    clearTimeout(this.toastT);
    this.toastT = window.setTimeout(() => { this.toast.textContent = ''; }, 900);
  }

  showPause(muted: boolean, onResume: () => void, onMute: () => boolean, onQuit: () => void, online = false): void {
    const p = this.panel();
    const resume = el('button', '', 'RESUME');
    resume.onclick = onResume;
    const mute = el('button', 'alt', muted ? 'Sound: OFF' : 'Sound: ON');
    mute.onclick = () => { mute.textContent = onMute() ? 'Sound: OFF' : 'Sound: ON'; };
    const quit = el('button', 'alt', online ? 'LEAVE MATCH' : 'QUIT TO MENU');
    quit.onclick = onQuit;
    p.append(el('h1', '', online ? 'MENU' : 'PAUSED'), ...(online ? [el('p', 'small', 'Online match keeps running')] : []), resume, mute, quit);
    resume.focus();
  }
  waiting(text: string, onCancel: () => void, code?: string): void {
    const p = this.panel();
    const cancel = el('button', 'alt', 'CANCEL');
    cancel.onclick = onCancel;
    p.append(el('h1', '', 'ONLINE'), el('div', 'spinner'), el('p', '', text));
    if (code) {
      const link = `${location.origin}/?room=${code}`;
      const invite = el('button', 'big', '\uD83D\uDCE8 INVITE FRIENDS');
      invite.onclick = () => {
        const msg = `Join my TURF WAR room ${code}! ${link}`;
        if (navigator.share) void navigator.share({ text: msg }).catch(() => {});
        else open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
      };
      p.append(el('p', 'small', 'Room code'), el('div', 'roomcode', code), invite, el('p', 'small', 'Friends only, no bots. Starts 10s after a friend joins.'));
    } else p.append(el('p', 'small', 'Match starts shortly, bots fill empty seats.'));
    p.append(cancel);
  }
  hidePanel(): void { this.clearPanel(); }

  showOver(rankings: Ranking[], reason: string, coinsEarned: number, onAgain: () => void, onMenu: () => void, onShare: () => void, me = 0, friends = false): void {
    this.hud.style.display = 'none'; this.pauseBtn.style.display = 'none';
    const p = this.panel();
    p.append(el('h1', '', rankings[0]?.slot === me ? 'YOU WIN!' : 'GAME OVER'), el('p', '', `Ended by ${reason}  \u2022  +${coinsEarned} coins`));
    rankings.forEach((r, i) => {
      const row = el('div', r.slot === me ? 'rank me' : 'rank');
      const dot = el('i');
      dot.style.background = PLAYER_PALETTE[r.slot].color;
      row.append(dot, el('span', '', `${i + 1}. ${r.name} ${r.pct.toFixed(1)}%  KOs ${r.kos}`));
      p.append(row);
    });
    const again = el('button', '', friends ? '\uD83D\uDD01 REMATCH' : 'PLAY AGAIN');
    again.onclick = onAgain;
    const share = el('button', 'alt', 'SHARE (WhatsApp)');
    share.onclick = onShare;
    const home = el('button', 'alt', 'MENU');
    home.onclick = onMenu;
    const board = el('div', 'shop');
    p.append(again, ...(friends ? [el('p', 'small', 'Friends who tap REMATCH play again in the same room')] : []), share, home, board);
    again.focus();
    void getLeaderboard().then((rows) => {
      if (rows.length) board.append(el('p', '', 'TOP SCORES: ' + rows.map((r) => `${r.name} ${r.pct}%`).join(' \u2022 ')));
    });
  }
}

const A = ['Turbo', 'Chota', 'Pakka', 'Jhatpat', 'Toofani', 'Lucky', 'Desi', 'Chalak'];
const B = ['Tiger', 'Shair', 'Baaz', 'Cheeta', 'Panda', 'Rocket', 'Babar', 'Bhalu'];
const randomName = () => `${A[Math.floor(Math.random() * A.length)]}${B[Math.floor(Math.random() * B.length)]}`.slice(0, MAX_NAME_LENGTH);
