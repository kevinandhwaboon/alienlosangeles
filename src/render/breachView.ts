import * as T from 'three';
import type { Tuning } from '../data';
import type { Level, Zone } from '../levels/types';
import type { Door } from '../sim/types';
import type { World } from '../sim/world';
import { Batch } from './batch';
import type { CameraRig } from './cameraRig';
import type { Effects } from './effects';

const LEAF = 0x5d6f7c, FRAME = 0x2f363b, STRIP = 0xd9cba0;
interface Panel { root: T.Group; leaves: T.Group[]; charge: T.Mesh; lamp: T.Mesh; swing: number }

/** Doors that hold, shake and give way, and a dark lid over every room nobody has looked into yet. */
export class BreachView {
  readonly root = new T.Group();
  private readonly doors: Panel[] = [];
  private readonly lids: { zone: Zone; mesh: T.Mesh<T.BoxGeometry, T.MeshBasicMaterial> }[];

  constructor(level: Level, tuning: Tuning) {
    const t = tuning.breach;
    const blink = new T.MeshBasicMaterial({ color: new T.Color(0xff4a2a).multiplyScalar(2) });
    for (const plan of level.doors ?? []) {
      const root = new T.Group(), half = plan.w / 2;
      root.position.set(plan.x, 0, plan.z);
      // Built facing north, the way most of them open.
      root.rotation.y = { n: 0, s: Math.PI, w: Math.PI / 2, e: -Math.PI / 2 }[plan.into];
      const frame = new Batch(true).box(FRAME, 0.14, t.height + 0.1, 0.5, -half - 0.02, t.height / 2 + 0.05, 0).box(FRAME, 0.14, t.height + 0.1, 0.5, half + 0.02, t.height / 2 + 0.05, 0).box(FRAME, plan.w + 0.2, 0.14, 0.5, 0, t.height + 0.07, 0);
      root.add(frame.mesh());
      const leaves = [-1, 1].map((s) => {
        const g = new T.Group(), w = half - 0.03;
        g.position.set(s * half, 0, 0);
        const b = new Batch(true).box(LEAF, w, t.height - 0.04, 0.1, (-s * w) / 2, t.height / 2, 0).box(0x9fb0ba, w * 0.5, 0.34, 0.11, (-s * w) / 2, t.height * 0.74, 0).box(0x1d2529, w * 0.4, 0.26, 0.12, (-s * w) / 2, t.height * 0.74, 0)
          .box(0xc9ccc6, w * 0.7, 0.07, 0.17, (-s * w) / 2, 1.02, 0.02).box(0x8d979c, w * 0.9, 0.26, 0.115, (-s * w) / 2, 0.2, 0).box(0xd0a04a, w * 0.9, 0.05, 0.125, (-s * w) / 2, 0.4, 0);
        g.add(b.mesh());
        root.add(g);
        return g;
      });
      // The charge: a strip down the middle, with its block and a light.
      const strip = new Batch(true).box(STRIP, 0.16, 1, 0.05, 0, -0.5, 0.11).box(0x3a4030, 0.2, 0.1, 0.07, 0, -0.5, 0.12), charge = strip.mesh();
      charge.position.y = 1.72; charge.visible = false;
      const lamp = new T.Mesh(new T.SphereGeometry(0.05, 8, 6), blink);
      lamp.position.set(0, 1.25, 0.18); lamp.visible = false;
      root.add(charge, lamp);
      this.root.add(root);
      this.doors.push({ root, leaves, charge, lamp, swing: 0 });
    }
    this.lids = (level.zones ?? []).map((zone) => {
      const mesh = new T.Mesh(new T.BoxGeometry(zone.w, 2.36, zone.d), new T.MeshBasicMaterial({ color: 0x1b1f24, transparent: true, fog: false }));
      mesh.position.set(zone.x, 1.18, zone.z);
      mesh.renderOrder = 3;
      this.root.add(mesh);
      return { zone, mesh };
    });
  }

  /** Where a door's label goes, a little above it. */
  static top(d: Door): { x: number; y: number; z: number } { return { x: d.x, y: d.box.h + 0.3, z: d.z }; }

  update(w: World, dt: number, simDt: number, fx: Effects, _rig: CameraRig): void {
    for (const [i, d] of w.doors.entries()) {
      const p = this.doors[i];
      if (!p) continue;
      // It springs open past its stop and settles. A blast takes it off in a blink, a boot in two.
      const want = d.open ? 1 : 0, rate = d.by === 'charge' ? 26 : d.by === 'hammer' ? 13 : 16;
      if (!d.open) p.swing = 0;
      else p.swing += (want - p.swing) * (1 - Math.exp(-rate * dt));
      const settle = d.open ? Math.exp(-d.since * 5) * Math.sin(d.since * 17) * 0.16 : 0, jolt = d.open ? 0 : (d.rocked < 1 ? Math.exp(-d.rocked * 11) * Math.sin(d.rocked * 52) * 0.09 : 0) + d.blows * 0.035;
      const turn = p.swing * 1.72 + settle + jolt;
      p.leaves[0]!.rotation.y = turn; p.leaves[1]!.rotation.y = -turn;
      // One leaf hangs off its hinges after a charge.
      p.leaves[1]!.rotation.z = d.by === 'charge' ? p.swing * 0.16 : 0;
      p.charge.visible = !d.open && d.charge > 0;
      p.charge.scale.y = Math.max(0.05, d.charge);
      p.lamp.visible = !d.open && d.charge >= 1 && Math.sin(w.time * (w.breach?.phase === 'count' ? 26 : 9)) > 0;
      if (simDt > 0 && d.open && d.by === 'charge' && d.since < 2.5) fx.smolder(d.x, d.z, simDt);
    }
    const k = Math.min(1, dt * 4);
    for (const { zone, mesh } of this.lids) {
      const seen = w.seen.has(zone.id), m = mesh.material;
      m.opacity = seen ? Math.max(0, m.opacity - k) : 1;
      mesh.visible = m.opacity > 0;
    }
  }
}
