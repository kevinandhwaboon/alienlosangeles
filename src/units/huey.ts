// A utility helicopter of the old two-bladed kind, built from plain shapes. No unit markings. Nose toward +z.
import * as T from 'three';
import { add, bake, ball, box, cyl, mat, Q } from './kit';
import { marine, pose } from './marine';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Height of the gun on its post, and how far out it hangs from where the gunner kneels. */
const MOUNT = { side: 0.72, fwd: -1.95, floor: 0.95 };

export function huey() {
  const skin = mat(0x565b41, { roughness: 0.75 }), dark = mat(0x33362b), glass = mat(0x242b30, { roughness: 0.25, metalness: 0.2 }), metal = mat(0x6d706a), seat = mat(0x8a8262);
  const root = new T.Group(), body = new T.Group();
  root.add(body);
  // Cabin: floor, roof, rear bulkhead and a rounded nose, open at the sides from the pilots back to the gunners.
  box(body, skin, 2.3, 0.4, 5.3, 0, 0.75, -0.55); box(body, skin, 2.2, 0.28, 4.6, 0, 2.5, -0.95); box(body, skin, 2.2, 1.8, 0.9, 0, 1.6, -2.95);
  ball(body, skin, 1, 0, 0.98, 2, 1.12, 0.62, 1.15); ball(body, glass, 1, 0, 1.6, 1.75, 1.06, 0.88, 0.95); box(body, skin, 0.09, 1.4, 0.1, 0, 1.82, 2.45, -0.45);
  for (const s of [-1, 1]) { box(body, skin, 0.1, 1.7, 0.14, s * 1.08, 1.6, 1.1); box(body, skin, 0.09, 1.5, 1.0, s * 1.16, 1.6, -2.95); }
  // Benches, fore and aft, and the pilots' seats.
  for (const [z, back] of [[-1.3, -1.56], [0.55, 0.82]] as const) { box(body, seat, 1.35, 0.1, 0.42, 0, 1.3, z); box(body, seat, 1.35, 0.55, 0.07, 0, 1.65, back); }
  // Gun posts outside the doors.
  for (const s of [-1, 1]) { cyl(body, metal, 0.035, 0.045, 1.05, s * 1.24, 1.35, MOUNT.fwd); box(body, metal, 0.3, 0.06, 0.1, s * 1.16, 0.9, MOUNT.fwd); box(body, dark, 0.16, 0.2, 0.28, s * 1.28, 1.62, MOUNT.fwd - 0.26); }
  // Engine housing and mast.
  box(body, skin, 1.3, 0.7, 2.7, 0, 2.88, -1.7); cyl(body, dark, 0.3, 0.36, 0.7, 0, 2.92, -3.3, Q); cyl(body, metal, 0.09, 0.12, 0.9, 0, 3.5, -0.9);
  // Tail boom, fin and stabiliser.
  cyl(body, skin, 0.24, 0.62, 5.6, 0, 1.95, -6, Q, 0, 0, 14); box(body, skin, 0.14, 1.7, 0.9, 0, 2.75, -8.8, -0.5); box(body, skin, 2.6, 0.08, 0.6, 0, 2, -7);
  // Skids.
  for (const s of [-1, 1]) { cyl(body, dark, 0.06, 0.06, 4.6, s * 1.25, 0.07, -0.25, Q); ball(body, dark, 0.09, s * 1.25, 0.12, 2.05); for (const z of [-1.8, 1]) cyl(body, dark, 0.05, 0.05, 0.85, s * 1.1, 0.36, z, 0, 0, s * 0.5); }
  bake(body);
  const main = new T.Group(), tail = new T.Group();
  main.position.set(0, 3.95, -0.9); tail.position.set(0.22, 3.2, -9.05);
  root.add(main, tail);
  cyl(main, metal, 0.16, 0.16, 0.2, 0, 0, 0); box(main, dark, 0.42, 0.05, 13, 0, 0.05, 0); box(tail, dark, 0.04, 2.3, 0.18, 0, 0, 0);
  bake(main); bake(tail);
  // A faint disc stands in for blades too quick to see.
  const blur = new T.MeshBasicMaterial({ color: 0x2c2e27, transparent: true, opacity: 0.1, depthWrite: false, side: T.DoubleSide, fog: false });
  const disc = add(root, new T.CircleGeometry(6.5, 48), blur, 0, 4.01, -0.9, -Q);
  disc.castShadow = disc.receiveShadow = false;
  const gunners = [-1, 1].map((s) => {
    const g = doorGunner();
    g.root.position.set(s * MOUNT.side, MOUNT.floor, MOUNT.fwd);
    root.add(g.root);
    return g;
  });
  return { root, main, tail, gunners };
}

let figure: { parts: [T.Material, T.BufferGeometry][]; muzzle: T.Vector3 } | null = null;

/** One of our own Marines, crouched behind the machine gun. Posed once and baked, because only the whole figure turns. */
function doorGunner() {
  if (!figure) {
    const m = marine('gunner'), sets = new Map<T.Material, T.BufferGeometry[]>(), bare: T.Object3D[] = [m.w.flash, m.ring, m.pistol, m.frag, m.roll, m.jab, m.wrap, m.mag];
    pose(m, 0, { down: false, aiming: true, sight: 0, sprinting: false, tuckUp: 0, tuckDown: 0, bag: 0, bagDone: 0, bagCount: 0, bagGrenade: false, aid: 0, aidDone: 0, aidReach: 1, bandaged: 0, back: 0, glance: 0, crouch: 0.95, sit: 0, moveX: 0, moveZ: 0, travel: 0, sinceShot: 9, shotGap: 1, shots: 0, reload: 0, throwing: null, dragging: false, stunned: 0 });
    m.root.updateMatrixWorld(true);
    const skip = (o: T.Object3D | null): boolean => o !== null && (bare.includes(o) || skip(o.parent));
    m.root.traverse((o) => {
      if (!(o instanceof T.Mesh) || skip(o)) return;
      const k = o.material as T.Material;
      sets.set(k, [...(sets.get(k) ?? []), (o.geometry as T.BufferGeometry).clone().applyMatrix4(o.matrixWorld)]);
    });
    figure = { parts: [...sets].map(([k, l]) => [k, mergeGeometries(l)]), muzzle: m.w.flash.getWorldPosition(new T.Vector3()) };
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
