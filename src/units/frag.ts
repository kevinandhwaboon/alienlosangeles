// The frag grenade: an egg-shaped body, a fuze and a lever. Drawn oversized so it reads from above.
import * as T from 'three';
import type { ThrowKind } from '../sim/types';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const FRAG_MATERIAL = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
const cache = new Map<ThrowKind, T.BufferGeometry>();

const part = (g: T.BufferGeometry, color: number) => {
  const c = new T.Color(color), n = g.attributes.position!.count, co = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) co.set([c.r, c.g, c.b], i * 3);
  return g.setAttribute('color', new T.BufferAttribute(co, 3));
};
const lever = () => [
  part(new T.CylinderGeometry(0.03, 0.036, 0.06, 8).translate(0, 0.115, 0), 0x8d9088),
  part(new T.BoxGeometry(0.03, 0.13, 0.014).rotateX(-0.25).translate(0, 0.08, 0.085), 0x8d9088),
];

/** The frag is an egg. Smoke and flash are plain cans, told apart by their bands. */
export function grenadeGeometry(kind: ThrowKind): T.BufferGeometry {
  let g = cache.get(kind);
  if (g) return g;
  const body = kind === 'frag'
    ? [part(new T.SphereGeometry(0.085, 12, 9).scale(1, 1.15, 1), 0x4c5636), part(new T.CylinderGeometry(0.087, 0.087, 0.018, 12).translate(0, 0.035, 0), 0xc9b46a)]
    : [part(new T.CylinderGeometry(0.068, 0.068, 0.2, 12), kind === 'smoke' ? 0x6d7468 : 0x3a3f40), part(new T.CylinderGeometry(0.071, 0.071, 0.045, 12).translate(0, 0.03, 0), kind === 'smoke' ? 0xe6e2d6 : 0x9fc4dd)];
  g = mergeGeometries([...body, ...lever()]);
  cache.set(kind, g);
  return g;
}
export function fragModel(): T.Mesh {
  const m = new T.Mesh(grenadeGeometry('frag'), FRAG_MATERIAL);
  m.castShadow = true;
  return m;
}
