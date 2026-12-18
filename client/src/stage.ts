import * as THREE from 'three';
import { GRID_SIZE as N, PLAYER_PALETTE } from '@turfwar/shared';

const FANS = 160;
const mat = (c: string) => new THREE.MeshLambertMaterial({ color: c });

/** Coach 98 floating sky-island stadium. Static scenery + a few cheap animated bits. */
export class Stage {
  readonly group = new THREE.Group();
  private fans: THREE.InstancedMesh;
  private fanBase: { x: number; y: number; z: number; ph: number }[] = [];
  private clouds: THREE.Mesh[] = [];
  private blimps: THREE.Mesh[] = [];
  private train: THREE.Mesh[] = [];
  private dummy = new THREE.Object3D();
  private t = 0;
  private board: HTMLCanvasElement;
  private boardCtx: CanvasRenderingContext2D;
  private boardTex: THREE.CanvasTexture;
  private boardClock = 0;
  private lines: string[] = [];

  constructor() {
    const g = this.group;
    // floating island: rock cone under the board + grass skirt
    const rock = new THREE.Mesh(new THREE.ConeGeometry(52, 40, 10), mat('#7b5a3c'));
    rock.rotation.x = Math.PI;
    rock.position.set(N / 2, -21, N / 2);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(N + 4, 1, N + 4), mat('#5d8f3a'));
    rim.position.set(N / 2, -0.8, N / 2);
    g.add(rock, rim);

    // four stepped bleacher blocks, one per side
    const step = mat('#d9d2c3');
    const sides: [number, number, number, number][] = [ // cx, cz, w, d
      [N / 2, -3, N + 8, 2], [N / 2, N + 3, N + 8, 2], [-3, N / 2, 2, N + 8], [N + 3, N / 2, 2, N + 8],
    ];
    sides.forEach(([cx, cz, w, d], s) => {
      for (let k = 0; k < 3; k++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(w + k * 0, 0.8, d), step);
        const out = (s < 2 ? (s === 0 ? -1 : 1) : 0) * (k * 1.6);
        const outx = (s >= 2 ? (s === 2 ? -1 : 1) : 0) * (k * 1.6);
        b.position.set(cx + outx, 0.2 + k * 0.9, cz + out);
        g.add(b);
      }
    });

    // 160 instanced fans on the bleachers
    this.fans = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.28, 0.4, 2, 6), new THREE.MeshLambertMaterial(), FANS);
    this.fans.frustumCulled = false;
    const col = new THREE.Color();
    for (let i = 0; i < FANS; i++) {
      const side = i % 4, k = Math.floor(i / 4), along = (k / 40) * (N + 6) - 3;
      const row = k % 3;
      const pos = [
        { x: along, z: -3 - row * 1.6 }, { x: along, z: N + 3 + row * 1.6 },
        { x: -3 - row * 1.6, z: along }, { x: N + 3 + row * 1.6, z: along },
      ][side];
      this.fanBase.push({ x: pos.x, y: 1.5 + row * 0.9, z: pos.z, ph: Math.random() * 6 });
      this.fans.setColorAt(i, col.set(PLAYER_PALETTE[(i + k) % 6].color));
    }
    g.add(this.fans);

    // corner towers with lamps
    for (const [x, z] of [[-6, -6], [N + 6, -6], [-6, N + 6], [N + 6, N + 6]]) {
      const tw = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.6, 12, 8), mat('#c9c2b0'));
      tw.position.set(x, 5, z);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff3b0' }));
      lamp.position.set(x, 12, z);
      g.add(tw, lamp);
    }

    // bunting: a flag chain along the north edge
    const flagGeo = new THREE.ConeGeometry(0.5, 1, 3);
    const bunting = new THREE.InstancedMesh(flagGeo, new THREE.MeshBasicMaterial(), 24);
    bunting.frustumCulled = false;
    for (let i = 0; i < 24; i++) {
      this.dummy.position.set(-4 + i * 2.8, 7 - Math.sin((i / 23) * Math.PI) * 1.2, -6);
      this.dummy.rotation.set(Math.PI, 0, 0);
      this.dummy.updateMatrix();
      bunting.setMatrixAt(i, this.dummy.matrix);
      bunting.setColorAt(i, col.set(PLAYER_PALETTE[i % 6].color));
    }
    g.add(bunting);

    // jumbotron
    this.board = document.createElement('canvas');
    this.board.width = 512; this.board.height = 192;
    this.boardCtx = this.board.getContext('2d')!;
    this.boardTex = new THREE.CanvasTexture(this.board);
    this.boardTex.colorSpace = THREE.SRGBColorSpace;
    const jumbo = new THREE.Mesh(new THREE.BoxGeometry(18, 6.5, 0.8), [mat('#222'), mat('#222'), mat('#222'), mat('#222'), new THREE.MeshBasicMaterial({ map: this.boardTex }), mat('#222')]);
    jumbo.position.set(N / 2, 11, -10);
    g.add(jumbo);

    // clouds + blimps
    const cloudMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    for (let i = 0; i < 8; i++) {
      const c = new THREE.Mesh(new THREE.SphereGeometry(4 + Math.random() * 3, 8, 6), cloudMat);
      c.scale.y = 0.45;
      c.position.set(Math.random() * 220 - 78, -14 + Math.random() * 40, -40 - Math.random() * 90);
      this.clouds.push(c); g.add(c);
    }
    for (let i = 0; i < 2; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(3, 10, 8), mat(i ? '#FF7A2F' : '#8B5CF6'));
      b.scale.set(2.4, 1, 1);
      b.position.set(i * 60, 26 + i * 6, -30 - i * 25);
      this.blimps.push(b); g.add(b);
    }

    // toy train circling outside the stands
    for (let i = 0; i < 5; i++) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(3, 1.6, 1.6), mat(i === 0 ? '#e23' : '#3b82f6'));
      this.train.push(w); g.add(w);
    }
  }

  setScores(names: string[], pcts: number[]): void {
    this.lines = names.map((n, i) => `${n} ${pcts[i].toFixed(1)}%`);
  }

  update(dt: number): void {
    this.t += dt;
    const d = this.dummy;
    d.rotation.set(0, 0, 0);
    for (let i = 0; i < FANS; i++) {
      const f = this.fanBase[i];
      d.position.set(f.x, f.y + Math.max(0, Math.sin(this.t * 5 + f.ph)) * 0.35, f.z);
      d.updateMatrix();
      this.fans.setMatrixAt(i, d.matrix);
    }
    this.fans.instanceMatrix.needsUpdate = true;
    for (const c of this.clouds) { c.position.x += dt * 1.2; if (c.position.x > 150) c.position.x = -90; }
    this.blimps.forEach((b, i) => { b.position.x += dt * (2 + i); if (b.position.x > 140) b.position.x = -80; });
    this.train.forEach((w, i) => {
      const a = this.t * 0.35 - i * 0.07;
      w.position.set(N / 2 + Math.cos(a) * 56, -2, N / 2 + Math.sin(a) * 56);
      w.rotation.y = -a;
    });
    this.boardClock -= dt;
    if (this.boardClock <= 0) { this.boardClock = 0.5; this.drawBoard(); }
  }

  private drawBoard(): void {
    const c = this.boardCtx;
    c.fillStyle = '#10162b'; c.fillRect(0, 0, 512, 192);
    c.fillStyle = '#FFD426'; c.font = 'bold 30px sans-serif';
    c.fillText('COACH 98 \u2022 TURF WAR', 16, 36);
    c.font = 'bold 22px sans-serif';
    this.lines.forEach((l, i) => { c.fillStyle = PLAYER_PALETTE[i].color; c.fillText(l, 16 + (i % 2) * 256, 80 + Math.floor(i / 2) * 36); });
    this.boardTex.needsUpdate = true;
  }
}
