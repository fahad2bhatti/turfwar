/** Web Audio synth: no asset files. iOS Safari unlock: resume() inside a gesture, never awaited. */
export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private musicTimer = 0;
  private step = 0;
  private nextT = 0;
  muted = false;

  constructor() {
    const unlock = () => {
      if (!this.ctx) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.musicBus = this.ctx.createGain(); this.musicBus.gain.value = 0.12;
        this.sfxBus = this.ctx.createGain(); this.sfxBus.gain.value = 0.5;
        this.musicBus.connect(this.master); this.sfxBus.connect(this.master);
        this.master.connect(this.ctx.destination);
        this.applyMute();
      }
      if (this.ctx.state !== 'running') void this.ctx.resume(); // not awaited: iOS needs it sync in the gesture
    };
    for (const ev of ['touchend', 'pointerup', 'click', 'keydown']) addEventListener(ev, unlock, { passive: true });
  }

  setMuted(m: boolean): void { this.muted = m; this.applyMute(); }
  private applyMute(): void { if (this.ctx) this.master.gain.value = this.muted ? 0 : 1; }

  private tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.3, slideTo?: number, bus?: GainNode, at?: number): void {
    const c = this.ctx;
    if (!c) return;
    const t = at ?? c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(bus ?? this.sfxBus);
    o.start(t); o.stop(t + dur + 0.02);
  }

  capture(cells: number): void { const b = 440 + Math.min(cells, 80) * 4; this.tone(b, 0.12, 'triangle'); this.tone(b * 1.5, 0.18, 'triangle', 0.25); }
  bonk(): void { this.tone(220, 0.25, 'sawtooth', 0.35, 70); }
  shield(): void { this.tone(900, 0.15, 'square', 0.2, 300); }
  powerup(): void { this.tone(600, 0.08, 'square', 0.2); this.tone(900, 0.12, 'square', 0.2); }
  milestone(): void { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.15, 'triangle', 0.3, undefined, undefined, this.ctx ? this.ctx.currentTime + i * 0.08 : 0)); }
  beep(go: boolean): void { this.tone(go ? 880 : 440, go ? 0.35 : 0.15, 'square', 0.25); }
  blackout(): void { this.tone(300, 0.8, 'sawtooth', 0.3, 60); }
  ko(): void { this.tone(400, 0.5, 'sawtooth', 0.35, 40); }

  /** Tiny 8-step bass+lead loop scheduled ahead of the audio clock. */
  startMusic(): void {
    if (this.musicTimer || !this.ctx) return;
    const c = this.ctx;
    this.nextT = c.currentTime + 0.1;
    const bass = [110, 110, 165, 110, 130, 130, 196, 130];
    const lead = [440, 0, 523, 659, 587, 0, 523, 392];
    this.musicTimer = window.setInterval(() => {
      while (this.nextT < c.currentTime + 0.3) {
        const i = this.step++ % 8;
        this.tone(bass[i], 0.2, 'triangle', 0.5, undefined, this.musicBus, this.nextT);
        if (lead[i]) this.tone(lead[i], 0.12, 'square', 0.25, undefined, this.musicBus, this.nextT);
        this.nextT += 0.25; // 120 BPM eighths
      }
    }, 100);
  }
  stopMusic(): void { clearInterval(this.musicTimer); this.musicTimer = 0; }
}
