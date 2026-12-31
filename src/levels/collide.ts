import type { Box } from '../sim/collision';
import type { Level } from './types';

/** The blocks that stop units and bullets. Roofs are for looks and fade away. */
export function levelBoxes(level: Level): Box[] {
  const boxes: Box[] = [];
  for (const p of level.props) {
    if (p.kind === 'roof') continue;
    if (p.kind === 'car') {
      boxes.push({ ...p, h: 0.95 });
      // The cabin is tall enough to stop bullets. The hood and trunk are not.
      boxes.push({ x: p.x, z: p.z + 0.2, w: p.w * 0.86, d: 2.1, h: p.h });
    } else boxes.push(p);
  }
  const h = level.half, t = 1;
  boxes.push(
    { x: 0, z: -h - t / 2, w: h * 2 + 2, d: t, h: 0.1 }, { x: 0, z: h + t / 2, w: h * 2 + 2, d: t, h: 0.1 },
    { x: -h - t / 2, z: 0, w: t, d: h * 2 + 2, h: 0.1 }, { x: h + t / 2, z: 0, w: t, d: h * 2 + 2, h: 0.1 },
  );
  return boxes;
}
