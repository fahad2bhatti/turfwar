import { getLeaderboard } from './api';
import {
  CELL_COUNT, MAPS, MAX_NAME_LENGTH, PLAYER_PALETTE, SKINS, type Mode, type Ranking, type SaveData,
} from '@turfwar/shared';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text; // never innerHTML with user text
  return e;
};

export class UI {
  private root = document.getElementById('ui')!;
  private timerEl = el('div', 'timer');
  private bars = el('div', 'bars');
  private toast = el('div', 'toast');
  private barEls: HTMLElement[] = [];
  private hud = el('div', 'hud');
  private toastT = 0;
  onPause: () => void = () => {};

  constructor() {
    const pause = el('button', 'alt pause', '\u23F8');
    pause.onclick = () => this.onPause();
    this.hud.append(this.timerEl, this.bars);
    this.root.append(this.hud, this.toast, pause);
    this.hud.style.display = 'none';
    pause.style.display = 'none';
    this.pauseBtn = pause;
  }
  private pauseBtn: HTMLElement;

  private clearPanel(): void { this.root.querySelectorAll('.panel').forEach((p) => p.remove()); }
  private panel(): HTMLElement { this.clearPanel(); const p = el('div', 'panel'); this.root.append(p); return p; }

  showStart(save: SaveData, onPlay: (name: string, mode: Mode, online?: 'quick' | 'create' | string) => void, onSave: () => void, hasServer = false): void {
    this.hud.style.display = 'none'; this.pauseBtn.style.display = 'none';
    const p = this.panel();
    const input = el('input');
    input.maxLength = MAX_NAME_LENGTH; input.value = save.playerName; input.placeholder = 'Your name';
    const commit = () => { save.playerName = input.value.trim().slice(0, MAX_NAME_LENGTH) || 'You'; };
    const modeBtn = el('button', 'alt');
    const label = () => { modeBtn.textContent = save.mode === 'express' ? 'Express' : 'Classic'; };
    label();
    modeBtn.onclick = () => { save.mode = save.mode === 'express' ? 'classic' : 'express'; label(); onSave(); };
    const mapBtn = el('button', 'alt');
    const mapLabel = () => { mapBtn.textContent = `${MAPS.find((m) => m.id === save.mapId)?.name ?? MAPS[0].name}`; };
    mapLabel();
    mapBtn.onclick = () => { const i = MAPS.findIndex((m) => m.id === save.mapId); save.mapId = MAPS[(i + 1) % MAPS.length].id; mapLabel(); onSave(); };
    const play = el('button', 'big', 'PLAY SOLO');
    play.onclick = () => { commit(); onPlay(save.playerName, save.mode); };

    const shop = el('div', 'strip');
    for (const s of SKINS) {
      const owned = save.ownedSkins.includes(s.id);
      const b = el('button', save.equippedSkin === s.id ? '' : 'alt', save.equippedSkin === s.id ? `\u2713 ${s.name}` : owned ? s.name : `${s.name} \u2022 ${s.cost}\uD83E\uDE99`);
      b.onclick = () => {
        if (!owned) { if (save.coins < s.cost) return; save.coins -= s.cost; save.ownedSkins.push(s.id); }
        save.equippedSkin = s.id; commit(); onSave(); this.showStart(save, onPlay, onSave, hasServer);
      };
      shop.append(b);
    }
    const chips = el('div', 'row');
    chips.append(modeBtn, mapBtn);
    const stats = el('div', 'row stats');
    for (const t of [`\uD83E\uDE99 ${save.coins}`, `Best ${save.bestPct.toFixed(1)}%`, `Wins ${save.totalWins}`]) stats.append(el('span', 'pill', t));
    const sub = el('p', 'small', 'Hats');
    p.append(el('h1', '', 'TURF WAR'), el('p', 'tag', 'Coach 98 \u2022 Qabza Karo!'), stats, input, chips, play,
      ...(hasServer ? this.onlineRow(commit, save, onPlay) : []), sub, shop,
      el('p', 'small', 'Drag to steer \u2022 loop back home to capture \u2022 cut rival trails!'));
  }

  private onlineRow(commit: () => void, save: SaveData, onPlay: (n: string, m: Mode, online?: string) => void): HTMLElement[] {
    const quick = el('button', 'big', 'PLAY ONLINE');
    quick.onclick = () => { commit(); onPlay(save.playerName, save.mode, 'quick'); };
    const create = el('button', 'alt', 'CREATE ROOM');
    create.onclick = () => { commit(); onPlay(save.playerName, save.mode, 'create'); };
    const code = el('input');
    code.maxLength = 4; code.placeholder = 'CODE';
    const join = el('button', 'alt', 'JOIN');
    join.onclick = () => { if (code.value.trim()) { commit(); onPlay(save.playerName, save.mode, code.value.trim().toUpperCase()); } };
    const row = el('div', 'shop');
    row.append(code, join);
    return [quick, create, row];
  }

  beginMatch(names: string[]): void {
    this.clearPanel();
    this.hud.style.display = 'flex'; this.pauseBtn.style.display = 'block';
    this.bars.replaceChildren();
    this.barEls = names.map((n, i) => {
      const b = el('div', 'bar', n);
      b.style.background = PLAYER_PALETTE[i].color;
      this.bars.append(b);
      return b;
    });
  }

  updateHud(timer: number, phase: string, players: readonly { name: string; ownedCount: number; alive: boolean }[]): void {
    const t = Math.max(0, timer);
    this.timerEl.textContent = phase === 'COUNTDOWN' ? String(Math.ceil(t))
      : `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}${phase === 'OVERTIME' ? ' OT' : ''}`;
    players.forEach((p, i) => {
      this.barEls[i].textContent = `${p.name} ${((p.ownedCount / CELL_COUNT) * 100).toFixed(1)}%`;
      this.barEls[i].style.opacity = p.alive ? '1' : '0.4';
    });
  }

  say(text: string): void {
    this.toast.textContent = text;
    clearTimeout(this.toastT);
    this.toastT = window.setTimeout(() => { this.toast.textContent = ''; }, 900);
  }

  showPause(muted: boolean, onResume: () => void, onMute: () => boolean, onQuit: () => void): void {
    const p = this.panel();
    const resume = el('button', '', 'RESUME');
    resume.onclick = onResume;
    const mute = el('button', 'alt', muted ? 'Sound: OFF' : 'Sound: ON');
    mute.onclick = () => { mute.textContent = onMute() ? 'Sound: OFF' : 'Sound: ON'; };
    const quit = el('button', 'alt', 'QUIT TO MENU');
    quit.onclick = onQuit;
    p.append(el('h1', '', 'PAUSED'), resume, mute, quit);
    resume.focus();
  }
  waiting(text: string, onCancel: () => void): void {
    const p = this.panel();
    const cancel = el('button', 'alt', 'CANCEL');
    cancel.onclick = onCancel;
    p.append(el('h1', '', 'ONLINE'), el('p', '', text), el('p', '', 'Match starts shortly; bots fill empty seats.'), cancel);
  }
  hidePanel(): void { this.clearPanel(); }

  showOver(rankings: Ranking[], reason: string, coinsEarned: number, onAgain: () => void, onShare: () => void): void {
    this.hud.style.display = 'none'; this.pauseBtn.style.display = 'none';
    const p = this.panel();
    p.append(el('h1', '', rankings[0]?.slot === 0 ? 'YOU WIN!' : 'GAME OVER'), el('p', '', `Ended by ${reason}  \u2022  +${coinsEarned} coins`));
    rankings.forEach((r, i) => {
      const row = el('div', 'rank');
      const dot = el('i');
      dot.style.background = PLAYER_PALETTE[r.slot].color;
      row.append(dot, el('span', '', `${i + 1}. ${r.name} ${r.pct.toFixed(1)}%  KOs ${r.kos}`));
      p.append(row);
    });
    const again = el('button', '', 'PLAY AGAIN');
    again.onclick = onAgain;
    const share = el('button', 'alt', 'SHARE (WhatsApp)');
    share.onclick = onShare;
    const board = el('div', 'shop');
    p.append(again, share, board);
    again.focus();
    void getLeaderboard().then((rows) => {
      if (rows.length) board.append(el('p', '', 'TOP SCORES: ' + rows.map((r) => `${r.name} ${r.pct}%`).join(' \u2022 ')));
    });
  }
}
