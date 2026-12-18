import * as THREE from 'three';
import type Jolt from 'jolt-physics';

const MAX = 32;
const LIFE = 2.2;
const PARK_Y = -50;

/** Cosmetic Jolt physics: bonk cubes tumble and bounce. Never feeds back into the sim. */
export class Debris {
  readonly mesh: THREE.InstancedMesh;
  private j?: typeof Jolt;
  private ji?: Jolt.JoltInterface;
  private bi?: Jolt.BodyInterface;
  private bodies: Jolt.Body[] = [];
  private life = new Float32Array(MAX);
  private next = 0;
  private dummy = new THREE.Object3D();
  private col = new THREE.Color();
  private v3?: Jolt.Vec3; private rv3?: Jolt.RVec3; private q?: Jolt.Quat;

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), new THREE.MeshBasicMaterial(), MAX);
    this.mesh.frustumCulled = false;
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < MAX; i++) { this.mesh.setMatrixAt(i, this.dummy.matrix); this.mesh.setColorAt(i, this.col.set('#fff')); }
    // Lazy chunk (~3 MB wasm): if it fails to load, bonks just have no cubes.
    import('jolt-physics').then((m) => m.default()).then((J) => this.init(J)).catch(() => {});
  }

  private init(J: typeof Jolt): void {
    const NON_MOVING = 0, MOVING = 1;
    const pair = new J.ObjectLayerPairFilterTable(2);
    pair.EnableCollision(NON_MOVING, MOVING); pair.EnableCollision(MOVING, MOVING);
    const bp = new J.BroadPhaseLayerInterfaceTable(2, 2);
    bp.MapObjectToBroadPhaseLayer(NON_MOVING, new J.BroadPhaseLayer(0));
    bp.MapObjectToBroadPhaseLayer(MOVING, new J.BroadPhaseLayer(1));
    const s = new J.JoltSettings();
    s.mObjectLayerPairFilter = pair;
    s.mBroadPhaseLayerInterface = bp;
    s.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(bp, 2, pair, 2);
    this.ji = new J.JoltInterface(s);
    J.destroy(s);
    this.bi = this.ji.GetPhysicsSystem().GetBodyInterface();
    this.v3 = new J.Vec3(0, 0, 0); this.rv3 = new J.RVec3(0, 0, 0); this.q = new J.Quat(0, 0, 0, 1);

    const floor = new J.BodyCreationSettings(
      new J.BoxShape(new J.Vec3(60, 0.5, 60), 0.05), new J.RVec3(32, -0.5, 32), new J.Quat(0, 0, 0, 1),
      J.EMotionType_Static, NON_MOVING,
    );
    this.bi.CreateAndAddBody(floor, J.EActivation_DontActivate);
    const half = new J.Vec3(0.16, 0.16, 0.16);
    for (let i = 0; i < MAX; i++) {
      const b = new J.BodyCreationSettings(
        new J.BoxShape(half, 0.02), new J.RVec3(0, PARK_Y, 0), new J.Quat(0, 0, 0, 1), J.EMotionType_Dynamic, MOVING,
      );
      b.mRestitution = 0.45;
      const body = this.bi.CreateBody(b);
      this.bi.AddBody(body.GetID(), J.EActivation_DontActivate);
      this.bodies.push(body);
    }
    this.j = J;
  }

  burst(x: number, z: number, hex: string, count = 8): void {
    const { j, bi, v3, rv3, q } = this;
    if (!j || !bi || !v3 || !rv3 || !q) return;
    this.col.set(hex);
    for (let n = 0; n < count; n++) {
      const i = this.next; this.next = (this.next + 1) % MAX;
      const id = this.bodies[i].GetID();
      const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 3;
      rv3.Set(x, 0.8, z); q.Set(0, 0, 0, 1);
      bi.SetPositionAndRotation(id, rv3, q, j.EActivation_Activate);
      v3.Set(Math.cos(a) * s, 5 + Math.random() * 3, Math.sin(a) * s); bi.SetLinearVelocity(id, v3);
      v3.Set(Math.random() * 12 - 6, Math.random() * 12 - 6, Math.random() * 12 - 6); bi.SetAngularVelocity(id, v3);
      this.life[i] = LIFE;
      this.mesh.setColorAt(i, this.col);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    const { j, ji, bi, v3, rv3, q } = this;
    if (!j || !ji || !bi || !v3 || !rv3 || !q) return;
    ji.Step(Math.min(dt, 1 / 30), 1);
    const d = this.dummy;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const body = this.bodies[i];
      if (this.life[i] <= 0) { // park it far below, asleep, and hide the instance
        v3.Set(0, 0, 0); bi.SetLinearVelocity(body.GetID(), v3);
        rv3.Set(0, PARK_Y, 0); q.Set(0, 0, 0, 1);
        bi.SetPositionAndRotation(body.GetID(), rv3, q, j.EActivation_DontActivate);
        bi.DeactivateBody(body.GetID());
        d.scale.setScalar(0);
      } else {
        const p = body.GetPosition(), r = body.GetRotation();
        d.position.set(p.GetX(), p.GetY(), p.GetZ());
        d.quaternion.set(r.GetX(), r.GetY(), r.GetZ(), r.GetW());
        d.scale.setScalar(Math.min(1, this.life[i] * 3)); // shrink out at the end
      }
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

}
