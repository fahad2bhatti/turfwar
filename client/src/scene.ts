import * as THREE from 'three';
import {
  CELL_COUNT, GRID_SIZE as N, MAPS, PLAYER_PALETTE, TICK_DT, type SimEvent, type TickUpdate,
} from '@turfwar/shared';
import { makeCharacter } from './character';
import { Confetti } from './particles';
import { Debris } from './debris';
import { Stage } from './stage';

const TICK_MS = TICK_DT * 1000;
const HIST = 8; // ticks of history kept for interpolation
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
type Anim = { w: number; r: number; yaw: number; limbs: THREE.Object3D[] };
const easeOutBack = (t: number) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2; };
const FLIP_S = 0.35;
const DAY_BG = new THREE.Color('#6BC8FF'); // mutated by setMap
const NIGHT_BG = new THREE.Color('#0b1230');
const shared = {
  speed: new THREE.ConeGeometry(0.4, 0.9, 6), shield: new THREE.IcosahedronGeometry(0.5, 0),
  coin: new THREE.CylinderGeometry(0.4, 0.4, 0.12, 14),
  star: new THREE.OctahedronGeometry(0.16), bubble: new THREE.SphereGeometry(0.85, 12, 8),
};
const POWER_COL = { speed: '#FF7A2F', shield: '#4aa8ff', coin: '#FFD426' } as const;

const MAX_TRAIL = 1024;
const NEUTRAL = new THREE.Color('#86dc4a'); // mutated by setMap
const NEUTRAL_ALT = new THREE.Color('#7ed343');

export class GameScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  private tiles: THREE.InstancedMesh;
  private trails: THREE.InstancedMesh;
  private trailSlot = new Map<number, number>();
  private freeTrail: number[] = [];
  private chars: THREE.Mesh[] = [];
  private target: { x: number; z: number; yaw: number }[] = []; // latest tick, for events and the home check
  // snapshot interpolation: render a little in the past, between two known ticks, so late or bunched
  // packets never make characters stop-start (that stutter read as shaking)
  private histT = new Float64Array(HIST).fill(-1);
  private histP = new Float32Array(HIST * 6 * 3);
  private head = 0;
  private offset = NaN; // ms: local clock minus server tick clock
  private delay = 1; // ticks rendered behind the newest one
  private confetti = new Confetti();
  private debris = new Debris();
  private colors: THREE.Color[];
  private trailColors: THREE.Color[];
  private dummy = new THREE.Object3D();
  private tmp = new THREE.Color();
  private focus = new THREE.Vector3(32, 0, 32);
  private timer = new THREE.Timer();
  private onFrame: (dt: number) => void = () => {};
  private followSlot = 0;
  private stage = new Stage();
  private hemi: THREE.HemisphereLight;
  private floor: THREE.Mesh;
  private sun: THREE.DirectionalLight;
  private torch = new THREE.PointLight('#ffe9b0', 0, 14, 1.2);
  private dark = 0; // 0 day .. 1 blackout (smoothed)
  private darkTarget = 0;
  private owner = new Uint8Array(CELL_COUNT);
  private flipT = new Float32Array(CELL_COUNT).fill(-1);
  private flipping = new Set<number>();
  private pops: number[] = []; // seconds left of sunglasses pop-off per slot
  private stars: THREE.Group[] = [];
  private bubbles: THREE.Mesh[] = [];
  private power = new Map<number, THREE.Mesh>();
  private flags: number[] = [];
  private names: string[] = [];
  private clock = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.background = new THREE.Color('#6BC8FF');
    this.scene.fog = new THREE.Fog('#6BC8FF', 45, 95);
    this.hemi = new THREE.HemisphereLight('#ffffff', '#6a8f4a', 1.6);
    this.sun = new THREE.DirectionalLight('#fff4d6', 1.6);
    this.sun.position.set(20, 40, 10);
    // shadow frustum is small and follows the camera focus (see run loop)
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 60 });
    this.sun.shadow.bias = -0.002;
    this.scene.add(this.hemi, this.sun, this.sun.target, this.torch, this.stage.group);

    this.colors = PLAYER_PALETTE.map((p) => new THREE.Color(p.color));
    this.trailColors = PLAYER_PALETTE.map((p) => new THREE.Color(p.trail));

    const tileGeo = new THREE.BoxGeometry(0.92, 0.5, 0.92).translate(0, -0.25, 0);
    this.tiles = new THREE.InstancedMesh(tileGeo, new THREE.MeshLambertMaterial(), CELL_COUNT);
    this.tiles.frustumCulled = false;
    this.tiles.receiveShadow = true;
    for (let i = 0; i < CELL_COUNT; i++) {
      this.dummy.position.set((i % N) + 0.5, 0, Math.floor(i / N) + 0.5);
      this.dummy.updateMatrix();
      this.tiles.setMatrixAt(i, this.dummy.matrix);
      this.tiles.setColorAt(i, ((i % N) + Math.floor(i / N)) % 2 ? NEUTRAL : NEUTRAL_ALT);
    }
    this.scene.add(this.tiles);
    // dark floor under the cubes so the gaps read as a grid, like the reference footage
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(N, N).rotateX(-Math.PI / 2).translate(N / 2, -0.3, N / 2), new THREE.MeshBasicMaterial({ color: '#4f8f2a' }));
    this.scene.add(this.floor);

    this.trails = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.7, 0.12, 0.7), new THREE.MeshLambertMaterial(), MAX_TRAIL,
    );
    this.trails.frustumCulled = false;
    this.trails.receiveShadow = true;
    this.trails.count = 0;
    this.scene.add(this.trails);
    this.scene.add(this.confetti.mesh, this.debris.mesh);

    addEventListener('resize', () => this.resize());
    this.resize();
  }

  setMap(id: string): void {
    const m = MAPS.find((k) => k.id === id) ?? MAPS[0];
    NEUTRAL.set(m.a); NEUTRAL_ALT.set(m.b); DAY_BG.set(m.sky);
    this.hemi.groundColor.set(m.ground);
    (this.floor.material as THREE.MeshBasicMaterial).color.set(m.ground);
  }

  private resize(): void {
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  /** Build characters and paint the starting board. */
  start(owner: Uint8Array, trail: Uint8Array, names: string[], skins: string[], followSlot = 0, online = false): void {
    this.followSlot = followSlot;
    this.delay = online ? 2 : 1; // online needs a bigger cushion for network jitter
    this.histT.fill(-1); this.offset = NaN;
    this.names = names;
    for (const c of this.chars) {
      this.scene.remove(c); c.geometry.dispose();
      ((c.userData.limbs as THREE.Mesh[])[0]).geometry.dispose(); // per-player leg geometry; arms are shared
    }
    this.chars = names.map((_, i) => {
      const pal = PLAYER_PALETTE[i];
      const m = makeCharacter(pal.color, pal.dark, skins[i]);
      m.castShadow = true;
      Object.assign(m.userData, { w: 0, r: 0, yaw: 0 });
      this.scene.add(m);
      return m;
    });
    this.target = names.map(() => ({ x: 32, z: 32, yaw: 0 }));
    for (const g of [...this.stars, ...this.bubbles]) this.scene.remove(g);
    this.stars = names.map((_, i) => {
      const grp = new THREE.Group();
      for (let k = 0; k < 3; k++) grp.add(new THREE.Mesh(shared.star, new THREE.MeshBasicMaterial({ color: '#fff176' })));
      grp.visible = false; this.scene.add(grp); return grp;
    });
    this.bubbles = names.map((_, i) => {
      const b = new THREE.Mesh(shared.bubble, new THREE.MeshBasicMaterial({ color: '#7fc4ff', transparent: true, opacity: 0.3 }));
      b.visible = false; this.scene.add(b); return b;
    });
    this.pops = names.map(() => 0);
    this.flags = names.map(() => 0);
    for (const m of this.power.values()) { this.scene.remove(m); (m.material as THREE.Material).dispose(); }
    this.power.clear();
    this.flipping.clear(); this.flipT.fill(-1);
    this.owner.set(owner); this.darkTarget = 0; this.dark = 0;
    this.trailSlot.clear();
    this.freeTrail = [];
    this.trails.count = 0;
    for (let i = 0; i < CELL_COUNT; i++) { this.paintOwner(i, owner[i]); this.setTrail(i, trail[i]); }
    this.flushBoard();
  }

  private paintOwner(i: number, id: number, animate = false): void {
    if (animate && this.owner[i] !== id) { this.flipT[i] = 0; this.flipping.add(i); }
    this.owner[i] = id;
    const base = ((i % N) + Math.floor(i / N)) % 2 ? NEUTRAL : NEUTRAL_ALT;
    this.tiles.setColorAt(i, id ? this.colors[id - 1] : base);
  }

  private setTrail(i: number, id: number): void {
    const slot = this.trailSlot.get(i);
    if (id === 0) {
      if (slot === undefined) return;
      this.trailSlot.delete(i);
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.trails.setMatrixAt(slot, this.dummy.matrix);
      this.dummy.scale.setScalar(1);
      this.freeTrail.push(slot);
      return;
    }
    let s = slot;
    if (s === undefined) {
      s = this.freeTrail.pop() ?? this.trails.count;
      if (s >= MAX_TRAIL) return; // shortcut: 1024 trail cells at once, raise if bots out-run it
      this.trailSlot.set(i, s);
      if (s === this.trails.count) this.trails.count++;
      this.dummy.position.set((i % N) + 0.5, 0.06, Math.floor(i / N) + 0.5);
      this.dummy.updateMatrix();
      this.trails.setMatrixAt(s, this.dummy.matrix);
    }
    this.trails.setColorAt(s, this.trailColors[id - 1]);
  }

  private flushBoard(): void {
    this.tiles.instanceMatrix.needsUpdate = true;
    if (this.tiles.instanceColor) this.tiles.instanceColor.needsUpdate = true;
    this.trails.instanceMatrix.needsUpdate = true;
    if (this.trails.instanceColor) this.trails.instanceColor.needsUpdate = true;
  }

  applyTick(u: TickUpdate): void {
    for (const [i, v] of u.ownerDiffs) this.paintOwner(i, v, true);
    for (const [i, v] of u.trailDiffs) this.setTrail(i, v);
    if (u.ownerDiffs.length || u.trailDiffs.length) this.flushBoard();
    // track the fastest-arriving tick (lowest latency); drift up slowly, resync on big jumps
    const sample = performance.now() - u.t * TICK_MS;
    if (!(Math.abs(sample - this.offset) < 250)) this.offset = sample;
    else if (sample < this.offset) this.offset = sample;
    else this.offset += (sample - this.offset) * 0.02;
    this.head = (this.head + 1) % HIST;
    this.histT[this.head] = u.t;
    for (const [slot, x, z, yaw, flags] of u.players) {
      const t = this.target[slot];
      t.x = x; t.z = z; t.yaw = yaw;
      const b = (this.head * 6 + slot) * 3;
      this.histP[b] = x; this.histP[b + 1] = z; this.histP[b + 2] = yaw;
      this.chars[slot].visible = (flags & 16) === 0;
      this.flags[slot] = flags;
    }
    this.stage.setScores(
      this.chars.map((_, i) => this.names[i]), u.players.map((p) => (p[5] / CELL_COUNT) * 100),
    );
    this.darkTarget = u.blackoutState === 'active' ? 1 : u.blackoutState === 'warning' ? 0.35 : 0;
    this.syncPowerups(u.powerups);
  }

  applyEvent(e: SimEvent): void {
    if (e.name === 'event:capture') {
      const t = this.target[e.data.slot];
      this.confetti.burst(t.x, t.z, PLAYER_PALETTE[e.data.slot].color, Math.min(60, 10 + e.data.cellsCount));
    } else if (e.name === 'event:bonk') {
      const t = this.target[e.data.victimSlot];
      this.confetti.burst(t.x, t.z, '#ffffff', 16);
      this.debris.burst(t.x, t.z, PLAYER_PALETTE[e.data.victimSlot].color);
      this.pops[e.data.victimSlot] = 0.9;
    }
  }

  private syncPowerups(list: TickUpdate['powerups']): void {
    const live = new Set<number>();
    for (const u of list) {
      live.add(u.id);
      if (!this.power.has(u.id)) {
        const m = new THREE.Mesh(shared[u.type], new THREE.MeshLambertMaterial({ color: POWER_COL[u.type], emissive: POWER_COL[u.type], emissiveIntensity: 0.4 }));
        m.position.set(u.x, 1, u.z);
        this.scene.add(m); this.power.set(u.id, m);
      }
    }
    for (const [id, m] of this.power) {
      if (live.has(id)) continue;
      this.scene.remove(m); (m.material as THREE.Material).dispose(); this.power.delete(id);
    }
  }

  private updateFx(dt: number): void {
    this.clock += dt;
    // tile flips: easeOutBack on Y scale
    if (this.flipping.size) {
      for (const i of this.flipping) {
        const t = (this.flipT[i] += dt) / FLIP_S;
        const k = t >= 1 ? 1 : 0.2 + 0.8 * easeOutBack(t);
        this.dummy.position.set((i % N) + 0.5, 0, Math.floor(i / N) + 0.5);
        this.dummy.scale.set(1, k, 1);
        this.dummy.updateMatrix();
        this.tiles.setMatrixAt(i, this.dummy.matrix);
        if (t >= 1) this.flipping.delete(i);
      }
      this.dummy.scale.setScalar(1);
      this.tiles.instanceMatrix.needsUpdate = true;
    }
    // blackout: dim lights, darken sky, torch follows the local player
    this.dark += (this.darkTarget - this.dark) * (1 - Math.exp(-4 * dt));
    this.hemi.intensity = 1.6 - 1.25 * this.dark;
    this.sun.intensity = 1.6 - 1.4 * this.dark;
    (this.scene.background as THREE.Color).lerpColors(DAY_BG, NIGHT_BG, this.dark);
    (this.scene.fog as THREE.Fog).color.copy(this.scene.background as THREE.Color);
    const me = this.chars[this.followSlot];
    if (me) this.torch.position.set(me.position.x, 4, me.position.z);
    this.torch.intensity = 90 * this.dark;
    // per-player: stun stars, shield bubble, sunglasses pop-off
    for (let i = 0; i < this.chars.length; i++) {
      const c = this.chars[i], f = this.flags[i];
      const st = this.stars[i], stunned = (f & 1) !== 0;
      st.visible = stunned;
      if (stunned) st.children.forEach((s, k) => {
        const a = this.clock * 7 + (k * Math.PI * 2) / 3;
        s.position.set(c.position.x + Math.cos(a) * 0.5, 1.7, c.position.z + Math.sin(a) * 0.5);
      });
      const b = this.bubbles[i];
      b.visible = (f & 4) !== 0;
      b.position.set(c.position.x, 0.8, c.position.z);
      const g = c.getObjectByName('glasses');
      if (g) {
        const left = this.pops[i];
        if (left > 0) {
          this.pops[i] = Math.max(0, left - dt);
          const t = 1 - this.pops[i] / 0.9;
          g.position.y = 1.05 + Math.sin(t * Math.PI) * 1.2;
          g.position.x = 0.3 + t * 0.6;
          g.rotation.z = t * 8;
        } else { g.position.set(0.3, 1.05, 0); g.rotation.z = 0; }
      }
    }
    for (const m of this.power.values()) { m.rotation.y += dt * 2; m.position.y = 1 + Math.sin(this.clock * 3 + m.id) * 0.2; }
    this.stage.update(dt);
  }

  /** True when the followed player stands outside their own turf (so they are laying a trail). */
  awayFromHome(): boolean {
    const t = this.target[this.followSlot];
    if (!t || !this.chars[this.followSlot]?.visible) return false;
    const cx = Math.floor(t.x), cz = Math.floor(t.z);
    if (cx < 0 || cz < 0 || cx >= N || cz >= N) return false;
    return this.owner[cz * N + cx] !== this.followSlot + 1;
  }

  setFrame(fn: (dt: number) => void): void { this.onFrame = fn; }

  run(): void {
    this.timer.connect(document);
    this.renderer.setAnimationLoop(() => {
      this.timer.update();
      const dt = Math.min(Math.max(this.timer.getDelta(), 0), 0.1);
      this.onFrame(dt);
      const k = 1 - Math.exp(-18 * dt);
      // pick the two ticks around the render time: ai at/before it, bi just after (or the newest)
      const rt = (performance.now() - this.offset) / TICK_MS - this.delay;
      let ai = -1, bi = this.head;
      for (let n = 0; n < HIST; n++) {
        const j = (this.head - n + HIST) % HIST;
        if (this.histT[j] < 0) break;
        if (this.histT[j] <= rt) { ai = j; break; }
        bi = j;
      }
      if (ai < 0) ai = bi; // buffer younger than the delay: hold the oldest tick
      const span = this.histT[bi] - this.histT[ai];
      const a = span > 0 ? Math.min(1, (rt - this.histT[ai]) / span) : 0;
      for (let i = 0; i < this.chars.length; i++) {
        const c = this.chars[i], m = c.userData as Anim;
        if (this.histT[this.head] < 0) break;
        const pa = (ai * 6 + i) * 3, pb = (bi * 6 + i) * 3, H = this.histP;
        const dx = H[pb] - H[pa], dz = H[pb + 1] - H[pa + 1];
        const snap = Math.abs(dx) + Math.abs(dz) > 3; // respawn teleport
        c.position.x = snap ? H[pb] : H[pa] + dx * a;
        c.position.z = snap ? H[pb + 1] : H[pa + 1] + dz * a;
        const run = !snap && Math.abs(dx) + Math.abs(dz) > 0.01 ? 1 : 0;
        const tyaw = H[pa + 2] + wrapPi(H[pb + 2] - H[pa + 2]) * a;
        m.w += dt * 16 * run;
        m.r += (run - m.r) * k;
        m.yaw += wrapPi(tyaw - m.yaw) * (1 - Math.exp(-14 * dt)); // turn smoothly the short way round
        c.position.y = Math.abs(Math.sin(m.w)) * 0.12 * m.r; // one hop per step
        c.rotation.z = -0.14 * m.r; // lean into the run
        c.rotation.y = -m.yaw; // mesh faces +x; yaw measured from +x toward +z
        const s = Math.sin(m.w) * m.r; // legs swing opposite each other, arms opposite the legs
        m.limbs[0].rotation.z = s * 0.8; m.limbs[1].rotation.z = -s * 0.8;
        m.limbs[2].rotation.z = -s * 0.7; m.limbs[3].rotation.z = s * 0.7;
      }
      const f = this.chars[this.followSlot];
      if (f) {
        this.focus.x += (f.position.x - this.focus.x) * k * 0.6;
        this.focus.z += (f.position.z - this.focus.z) * k * 0.6;
      }
      this.camera.position.set(this.focus.x, 22, this.focus.z + 15);
      this.camera.lookAt(this.focus.x, 0, this.focus.z);
      this.sun.position.set(this.focus.x + 12, 30, this.focus.z + 8);
      this.sun.target.position.set(this.focus.x, 0, this.focus.z);
      this.updateFx(dt);
      this.confetti.update(dt);
      this.debris.update(dt);
      this.renderer.render(this.scene, this.camera);
    });
  }
}
