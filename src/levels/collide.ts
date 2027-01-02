import type { Box } from '../sim/collision';
import type { Level, PropKind } from './types';

/** Overhead, or too slight to stop anyone. */
const LOOKS: PropKind[] = ['roof', 'deck', 'canopy', 'gym', 'name', 'wheel', 'coaster', 'hippodrome', 'arch', 'lights', 'hill', 'scrub', 'gantry', 'signpost'];

/** The blocks that stop units and bullets. Roofs are for looks and fade away. */
export function levelBoxes(level: Level): Box[] {
  const boxes: Box[] = [];
  for (const p of level.props) {
    if (p.scenery || LOOKS.includes(p.kind)) continue;
    if (p.kind === 'car') {
      boxes.push({ ...p, h: 0.95 });
      // The cabin is tall enough to stop bullets. The hood and trunk are not.
      boxes.push(p.d >= p.w ? { x: p.x, z: p.z + 0.2, w: p.w * 0.86, d: 2.1, h: p.h } : { x: p.x + 0.2, z: p.z, w: 2.1, d: p.d * 0.86, h: p.h });
    } else if (p.kind === 'fence' || p.kind === 'net' || p.kind === 'netting' || p.kind === 'stairwell') {
      // Wire stops people, not bullets, and nobody can hide behind it.
      boxes.push({ ...p, h: 0.5 });
    } else if (p.kind === 'goal') {
      // One padded post, set back from the end line.
      boxes.push({ x: p.x + Math.sign(p.x) * p.w, z: p.z, w: 0.5, d: 0.5, h: 0.5 });
    } else if (p.kind === 'stall') {
      // Only the counter. The canopy is overhead.
      boxes.push({ ...p, h: 1 });
    } else if (p.kind === 'shelter') {
      // A bench against a glass back wall, open to the south.
      boxes.push({ x: p.x, z: p.z - p.d / 2 + 0.1, w: p.w, d: 0.2, h: 2.2 });
    } else boxes.push(p);
  }
  // Nobody steps down onto the rails.
  for (const r of level.tracks ?? []) boxes.push({ x: (r.x0 + r.x1) / 2, z: r.z, w: r.x1 - r.x0, d: r.d, h: 0.1 });
  const { x: hx, z: hz } = level.half, t = 1;
  boxes.push(
    { x: 0, z: -hz - t / 2, w: hx * 2 + 2, d: t, h: 0.1 }, { x: 0, z: hz + t / 2, w: hx * 2 + 2, d: t, h: 0.1 },
    { x: -hx - t / 2, z: 0, w: t, d: hz * 2 + 2, h: 0.1 }, { x: hx + t / 2, z: 0, w: t, d: hz * 2 + 2, h: 0.1 },
  );
  return boxes;
}
