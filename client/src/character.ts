import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const paint = (g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry => {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g.index ? g.toNonIndexed() : g;
};
const at = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z);

const material = new THREE.MeshLambertMaterial({ vertexColors: true });
const glassMat = new THREE.MeshLambertMaterial({ color: '#1a1a22' });
// arms hang from the shoulder pivot; shared by every character (same grey)
const ARM = paint(at(new THREE.BoxGeometry(0.18, 0.5, 0.18), 0, -0.25, 0), '#9aa0a8');
const GLASSES = new THREE.BoxGeometry(0.18, 0.16, 0.5);

const limb = (geo: THREE.BufferGeometry, x: number, y: number, z: number): THREE.Mesh => {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
};

/** Low-poly capsule robot: merged body (vertex colours) + 4 swinging limbs on hip/shoulder pivots. Faces +x.
 *  userData.limbs = [legL, legR, armL, armR]; dispose only the body and legs geometry (arms/glasses are shared). */
export function makeCharacter(color: string, dark: string, skin = 'dome'): THREE.Mesh {
  const parts = [
    paint(at(new THREE.CapsuleGeometry(0.34, 0.5, 3, 8), 0, 0.75, 0), color),
    paint(at(new THREE.BoxGeometry(0.5, 0.06, 0.74), 0, 0.72, 0).rotateY(0), '#ffffff'), // belt stripe
    paint(at(new THREE.SphereGeometry(0.36, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0, 1.2, 0), dark), // dome cap
  ];
  const gold = '#FFD426';
  if (skin === 'topi') parts.push(paint(at(new THREE.CylinderGeometry(0.28, 0.34, 0.22, 8), 0, 1.5, 0), '#f2efe6'));
  else if (skin === 'headphones') {
    parts.push(paint(at(new THREE.TorusGeometry(0.4, 0.05, 6, 12, Math.PI), 0, 1.15, 0), '#ff3bd4'));
    parts.push(paint(at(new THREE.BoxGeometry(0.14, 0.2, 0.14), 0, 1.1, 0.4), '#ff3bd4'), paint(at(new THREE.BoxGeometry(0.14, 0.2, 0.14), 0, 1.1, -0.4), '#ff3bd4'));
  } else if (skin === 'aviators') parts.push(paint(at(new THREE.BoxGeometry(0.2, 0.05, 0.6), 0.3, 1.05, 0), gold));
  else if (skin === 'rickshaw') parts.push(paint(at(new THREE.ConeGeometry(0.34, 0.4, 8), 0, 1.55, 0), '#16C64F'));
  else if (skin === 'crown') parts.push(paint(at(new THREE.CylinderGeometry(0.34, 0.26, 0.28, 5), 0, 1.5, 0), gold));
  else if (skin === 'cat') parts.push(paint(at(new THREE.ConeGeometry(0.12, 0.25, 4), 0, 1.5, 0.2), '#ffb3d9'), paint(at(new THREE.ConeGeometry(0.12, 0.25, 4), 0, 1.5, -0.2), '#ffb3d9'));
  else if (skin === 'robot') parts.push(paint(at(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 4), 0, 1.65, 0), '#cfd8dc'), paint(at(new THREE.SphereGeometry(0.08, 6, 4), 0, 1.88, 0), '#ff4d4d'));
  else if (skin === 'wizard') parts.push(paint(at(new THREE.ConeGeometry(0.34, 0.8, 8), 0, 1.75, 0), '#5b3fd6'));
  else if (skin === 'viking') parts.push(paint(at(new THREE.ConeGeometry(0.08, 0.35, 5), 0, 1.5, 0.38), '#f5efe0'), paint(at(new THREE.ConeGeometry(0.08, 0.35, 5), 0, 1.5, -0.38), '#f5efe0'));
  else if (skin === 'ninja') parts.push(paint(at(new THREE.TorusGeometry(0.36, 0.05, 5, 12).rotateX(Math.PI / 2), 0, 1.3, 0), '#e53935'));
  else if (skin === 'astro') parts.push(paint(at(new THREE.SphereGeometry(0.46, 10, 8), 0, 1.25, 0), '#e8f4ff'));
  const geo = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'char';
  const glasses = new THREE.Mesh(GLASSES, glassMat);
  glasses.name = 'glasses';
  glasses.position.set(0.3, 1.05, 0);
  // leg = grey stub + sneaker in the player's colour, pivot at the hip
  const legParts = [paint(at(new THREE.BoxGeometry(0.12, 0.24, 0.12), 0, -0.1, 0), '#5f6670'), paint(at(new THREE.BoxGeometry(0.34, 0.16, 0.2), 0.05, -0.22, 0), color)];
  const legGeo = mergeGeometries(legParts, false);
  legParts.forEach((p) => p.dispose());
  const limbs = [limb(legGeo, 0, 0.3, 0.18), limb(legGeo, 0, 0.3, -0.18), limb(ARM, 0, 0.95, 0.44), limb(ARM, 0, 0.95, -0.44)];
  mesh.add(glasses, ...limbs);
  mesh.userData.limbs = limbs;
  return mesh;
}

export function disposeCharacterMaterial(): void { material.dispose(); }
