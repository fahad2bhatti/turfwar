/** Keyboard (WASD/arrows) + floating touch/mouse joystick. Screen up = -z, right = +x. */
export class Input {
  private keys = new Set<string>();
  private origin: { x: number; y: number } | null = null;
  private drag: { x: number; y: number } | null = null;
  private last = 0;

  constructor(target: HTMLElement) {
    addEventListener('keydown', (e) => this.keys.add(e.key.toLowerCase()));
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    target.addEventListener('pointerdown', (e) => { this.origin = { x: e.clientX, y: e.clientY }; this.drag = null; });
    addEventListener('pointermove', (e) => { if (this.origin) this.drag = { x: e.clientX, y: e.clientY }; });
    const end = () => { this.origin = null; this.drag = null; };
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  }

  /** Heading in radians, or the previous heading when no input is active. */
  angle(): number {
    const k = this.keys;
    const kx = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
    const kz = (k.has('s') || k.has('arrowdown') ? 1 : 0) - (k.has('w') || k.has('arrowup') ? 1 : 0);
    if (kx || kz) this.last = Math.atan2(kz, kx);
    else if (this.origin && this.drag) {
      const dx = this.drag.x - this.origin.x, dy = this.drag.y - this.origin.y;
      if (dx * dx + dy * dy > 64) this.last = Math.atan2(dy, dx);
    }
    return this.last;
  }
}
