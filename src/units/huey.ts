// The helicopter's gunners, and how its model is put together. The model itself is made in Blender (art/huey.py).
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { add, Q } from './kit';
import { handProps, marine, pose } from './marine';

/** Where a gunner kneels, behind the gun post outside each door. */
const MOUNT = { side: 0.72, fwd: -1.95, floor: 0.95 };

/** One helicopter from the loaded model. Every copy shares its shapes and paint. */
export function huey(model: T.Object3D) {
  const root = new T.Group(), copy = model.clone(true), part = (name: string) => { const o = copy.getObjectByName(name); if (!o) throw new Error(`The Huey has no ${name}`); return o; };
  const main = part('main'), tail = part('tail');
  root.add(part('body'), part('glass'), main, tail);
  root.traverse((o) => { if (o instanceof T.Mesh) { o.castShadow = o.name !== 'glass'; o.receiveShadow = true; } });
  // A faint disc stands in for blades too quick to see.
  const blur = new T.MeshBasicMaterial({ color: 0x2c2e27, transparent: true, opacity: 0.1, depthWrite: false, side: T.DoubleSide, fog: false });
  const disc = add(root, new T.CircleGeometry(6.5, 48), blur, main.position.x, main.position.y + 0.06, main.position.z, -Q);
  disc.castShadow = disc.receiveShadow = false;
  const gunners = [-1, 1].map((s) => {
    const g = doorGunner();
    g.root.position.set(s * MOUNT.side, MOUNT.floor, MOUNT.fwd);
    root.add(g.root);
    return g;
  });
  return { root, main, tail, gunners };
}

/** Welds corners that share a small cell and drops the triangles that leaves flat. At this distance nobody can tell. */
function coarsen(g: T.BufferGeometry, cell: number): T.BufferGeometry {
  const pos = g.attributes.position!, keep: number[] = [], at = (i: number, k: number) => Math.round(pos.getComponent(i, k) / cell);
  const same = (a: number, b: number) => at(a, 0) === at(b, 0) && at(a, 1) === at(b, 1) && at(a, 2) === at(b, 2);
  for (let i = 0; i < pos.count; i += 3) if (!same(i, i + 1) && !same(i + 1, i + 2) && !same(i, i + 2)) keep.push(i, i + 1, i + 2);
  const out = new T.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) {
    const n = a.itemSize, data = new Float32Array(keep.length * n);
    keep.forEach((v, i) => { for (let k = 0; k < n; k++) data[i * n + k] = name === 'position' ? at(v, k) * cell : a.getComponent(v, k); });
    out.setAttribute(name, new T.BufferAttribute(data, n));
  }
  return out;
}

let figure: { parts: [T.Material, T.BufferGeometry][]; muzzle: T.Vector3 } | null = null;

/** One of our own Marines, crouched behind the machine gun. Posed once and baked, because only the whole figure turns. */
function doorGunner() {
  if (!figure) {
    const m = marine('gunner'), sets = new Map<T.Material, T.BufferGeometry[]>(), bare: T.Object3D[] = [...handProps(m), m.pistol];
    pose(m, 0, { down: false, rise: 1, aiming: true, sight: 0, sprinting: false, tuckUp: 0, tuckDown: 0, bag: 0, bagDone: 0, bagCount: 0, bagGrenade: false, aid: 0, aidDone: 0, aidReach: 1, bandaged: 0, back: 0, glance: 0, crouch: 0.95, sit: 0, moveX: 0, moveZ: 0, travel: 0, sinceShot: 9, shotGap: 1, shots: 0, reload: 0, throwing: null, dragging: false, stunned: 0, work: 0, workKind: 'kick', workDone: 0 });
    m.root.updateMatrixWorld(true);
    const skip = (o: T.Object3D | null): boolean => o !== null && (bare.includes(o) || skip(o.parent));
    m.root.traverse((o) => {
      if (!(o instanceof T.Mesh) || skip(o)) return;
      const k = o.material as T.Material;
      sets.set(k, [...(sets.get(k) ?? []), (o.geometry as T.BufferGeometry).clone().applyMatrix4(o.matrixWorld)]);
    });
    figure = { parts: [...sets].map(([k, l]) => [k, coarsen(mergeGeometries(l), 0.025)]), muzzle: m.w.flash.getWorldPosition(new T.Vector3()) };
  }
  // In the shade of the cabin nobody misses their shadows.
  const root = new T.Group(), flash = new T.Group();
  for (const [k, g] of figure.parts) add(root, g, k).castShadow = false;
  flash.position.copy(figure.muzzle);
  const glow = new T.MeshBasicMaterial({ color: 0xffd27a });
  for (let i = 0; i < 4; i++) { const f = new T.Mesh(new T.ConeGeometry(i ? 0.035 : 0.06, i ? 0.2 : 0.34, 5), glow); f.rotation.x = Q; f.position.set(i ? Math.cos(i * 2.1) * 0.06 : 0, i ? Math.sin(i * 2.1) * 0.06 : 0, i ? 0.07 : 0.17); flash.add(f); }
  flash.visible = false;
  root.add(flash);
  return { root, flash };
}
