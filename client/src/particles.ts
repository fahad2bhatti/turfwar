import * as THREE from 'three';

const MAX = 180;

/** Confetti pool: one InstancedMesh, ring-buffer emission, zero per-frame allocation. */
export class Confetti {
  readonly mesh: THREE.InstancedMesh;
  private pos = new Float32Array(MAX * 3);
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private next = 0;
  private dummy = new THREE.Object3D();
  private col = new THREE.Color();

  constructor() {
    this.mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.18, 0.04, 0.18), new THREE.MeshBasicMaterial(), MAX,
    );
    this.mesh.frustumCulled = false;
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < MAX; i++) { this.mesh.setMatrixAt(i, this.dummy.matrix); this.mesh.setColorAt(i, this.col.set('#fff')); }
  }

  burst(x: number, z: number, hex: string, count = 24): void {
    this.col.set(hex);
    for (let n = 0; n < count; n++) {
      const i = this.next; this.next = (this.next + 1) % MAX;
      const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 4;
      this.pos.set([x, 0.6, z], i * 3);
      this.vel.set([Math.cos(a) * s, 4 + Math.random() * 4, Math.sin(a) * s], i * 3);
      this.life[i] = 0.9;
      this.mesh.setColorAt(i, this.col);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    const d = this.dummy;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= 14 * dt;
      for (let k = 0; k < 3; k++) this.pos[i * 3 + k] += this.vel[i * 3 + k] * dt;
      d.position.set(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]);
      d.scale.setScalar(this.life[i] > 0 ? 1 : 0);
      d.rotation.y += dt * 8;
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
