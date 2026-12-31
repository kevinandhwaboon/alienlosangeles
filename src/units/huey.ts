// A utility helicopter of the old two-bladed kind, built from plain shapes. No unit markings. Nose toward +z.
import * as T from 'three';
import { add, bake, ball, box, cyl, mat, Q } from './kit';

export function huey() {
  const skin = mat(0x565b41, { roughness: 0.75 }), dark = mat(0x33362b), glass = mat(0x242b30, { roughness: 0.25, metalness: 0.2 }), metal = mat(0x6d706a), seat = mat(0x8a8262);
  const root = new T.Group(), body = new T.Group();
  root.add(body);
  // Cabin: floor, roof, rear bulkhead and a rounded nose, open at the sides.
  box(body, skin, 2.3, 0.4, 4.4, 0, 0.75, -0.1); box(body, skin, 2.2, 0.28, 3.6, 0, 2.3, -0.5); box(body, skin, 2.2, 1.7, 0.9, 0, 1.55, -1.95);
  ball(body, skin, 1, 0, 0.98, 2, 1.12, 0.62, 1.15); ball(body, glass, 1, 0, 1.55, 1.75, 1.06, 0.8, 0.95); box(body, skin, 0.09, 1.3, 0.1, 0, 1.75, 2.45, -0.45);
  for (const s of [-1, 1]) { box(body, skin, 0.1, 1.6, 0.14, s * 1.08, 1.5, 1.1); box(body, skin, 0.1, 1.6, 0.14, s * 1.08, 1.5, -1.45); box(body, skin, 0.09, 1.4, 1.1, s * 1.16, 1.5, -1.95); }
  box(body, seat, 1.9, 0.12, 0.5, 0, 1.2, -1.25); box(body, seat, 1.9, 0.6, 0.1, 0, 1.55, -1.48); for (const s of [-1, 1]) box(body, seat, 0.55, 0.7, 0.5, s * 0.5, 1.25, 0.95);
  // Engine housing and mast.
  box(body, skin, 1.3, 0.7, 2.6, 0, 2.7, -1); cyl(body, dark, 0.3, 0.36, 0.7, 0, 2.75, -2.5, Q); cyl(body, metal, 0.09, 0.12, 0.9, 0, 3.35, -0.4);
  // Tail boom, fin and stabiliser.
  cyl(body, skin, 0.24, 0.62, 5.6, 0, 1.95, -5, Q, 0, 0, 14); box(body, skin, 0.14, 1.7, 0.9, 0, 2.75, -7.8, -0.5); box(body, skin, 2.6, 0.08, 0.6, 0, 2, -6);
  // Skids.
  for (const s of [-1, 1]) { cyl(body, dark, 0.06, 0.06, 3.9, s * 1.25, 0.07, 0.1, Q); ball(body, dark, 0.09, s * 1.25, 0.12, 2.05); for (const z of [-1, 1.1]) cyl(body, dark, 0.05, 0.05, 0.85, s * 1.1, 0.36, z, 0, 0, s * 0.5); }
  bake(body);
  const main = new T.Group(), tail = new T.Group();
  main.position.set(0, 3.8, -0.4); tail.position.set(0.22, 3.2, -8.05);
  root.add(main, tail);
  cyl(main, metal, 0.16, 0.16, 0.2, 0, 0, 0); box(main, dark, 0.42, 0.05, 13, 0, 0.05, 0); box(tail, dark, 0.04, 2.3, 0.18, 0, 0, 0);
  bake(main); bake(tail);
  // A faint disc stands in for blades too quick to see.
  const blur = new T.MeshBasicMaterial({ color: 0x2c2e27, transparent: true, opacity: 0.1, depthWrite: false, side: T.DoubleSide, fog: false });
  const disc = add(root, new T.CircleGeometry(6.5, 48), blur, 0, 3.86, -0.4, -Q);
  disc.castShadow = disc.receiveShadow = false;
  return { root, main, tail };
}
