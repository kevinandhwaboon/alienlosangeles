import * as T from 'three';
import type { World } from '../sim/world';
import { C4_SET } from '../units/marine';
import { Batch, shade } from './batch';
import type { Effects } from './effects';

const AMBER = new T.Color(0xffa03a);

/** What they planted on the mound: a ribbed spire that calls the rest of them. It takes a charge, and then it is scrap. */
export class BeaconView {
  readonly root = new T.Group();
  private readonly whole = new T.Group();
  private readonly ruin: T.Mesh;
  private readonly rings: T.Mesh[] = [];
  private readonly glow = new T.MeshBasicMaterial({ color: AMBER.clone(), fog: false });
  private readonly beam: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>;
  private readonly block: T.Mesh;
  private readonly lamp: T.Mesh;

  constructor(at: { x: number; z: number }) {
    this.root.position.set(at.x, 0, at.z);
    const c = 0x3b3a44, b = new Batch(), n = 5;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      // Each rib leans in, then flares at the top.
      for (const [r, y, len, tilt, w] of [[0.78, 0.4, 1, -0.45, 0.34], [0.42, 1.25, 1, -0.2, 0.26], [0.34, 2.1, 0.9, 0.12, 0.2], [0.52, 2.85, 0.8, 0.5, 0.13]] as const) b.soft(shade(c, 0.8 + y * 0.16), w, len, 0.16, Math.sin(a) * r, y, Math.cos(a) * r, 0.05, tilt, a);
      b.box(0x2a2930, 0.12, 0.1, 1.5, Math.sin(a + 0.6) * 1.1, 0.05, Math.cos(a + 0.6) * 1.1, 0, a + 0.6);
    }
    b.blob(0x2a2930, 0.8, 0, 0.1, 0, 0.35);
    this.whole.add(b.mesh());
    const core = new T.Mesh(new T.CapsuleGeometry(0.17, 1.9, 4, 10), this.glow);
    core.position.y = 1.5;
    this.whole.add(core);
    for (let i = 0; i < 3; i++) { const r = new T.Mesh(new T.TorusGeometry(0.62, 0.035, 6, 28), this.glow); r.rotation.x = Math.PI / 2; this.rings.push(r); this.whole.add(r); }
    const cone = new T.CylinderGeometry(0.9, 0.16, 26, 14, 1, true).translate(0, 13, 0);
    this.beam = new T.Mesh(cone, new T.MeshBasicMaterial({ color: AMBER, transparent: true, opacity: 0.2, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }));
    this.beam.position.y = 2.4;
    this.whole.add(this.beam);
    const wreck = new Batch();
    for (let i = 0; i < 9; i++) wreck.soft(shade(c, 0.5 + (i % 3) * 0.14), 0.24, 0.9 - (i % 3) * 0.2, 0.15, Math.sin(i * 2.3) * (0.3 + (i % 4) * 0.32), 0.2 + (i % 2) * 0.16, Math.cos(i * 2.3) * (0.3 + (i % 4) * 0.32), 0.05, 1.1 + i * 0.2, i * 1.3);
    wreck.blob(0x1f1d22, 0.9, 0, 0.05, 0, 0.3);
    this.ruin = wreck.mesh();
    // The charge, on whichever side it was put.
    this.block = new Batch().box(0xcfc6ac, 0.26, 0.14, 0.12, 0, 0, 0).box(0x535a3a, 0.264, 0.05, 0.124, 0, 0, 0).box(0x25261f, 0.1, 0.06, 0.05, 0.05, 0.02, 0.08).mesh();
    this.lamp = new T.Mesh(new T.SphereGeometry(0.035, 8, 6), new T.MeshBasicMaterial({ color: new T.Color(0xff4a2a).multiplyScalar(2) }));
    this.root.add(this.whole, this.ruin, this.block, this.lamp);
  }

  update(w: World, simDt: number, fx: Effects): void {
    const s = w.site, t = w.time, beat = 0.5 + 0.5 * Math.sin(t * 3.2);
    this.whole.visible = !s?.blown;
    this.ruin.visible = s?.blown ?? false;
    this.glow.color.copy(AMBER).multiplyScalar(1.4 + beat * 1.3);
    this.beam.material.opacity = 0.1 + beat * 0.13;
    this.rings.forEach((r, i) => { const k = (t * 0.45 + i / 3) % 1; r.position.y = 0.5 + k * 2.7; r.scale.setScalar(1.1 - 0.5 * Math.sin(k * Math.PI)); });
    const p = w.player, on = s !== null && !s.blown && s.done > C4_SET;
    if (on && !this.block.visible && p) {
      const a = Math.atan2(p.x - s.x, p.z - s.z);
      this.block.position.set(Math.sin(a) * 0.6, 0.55, Math.cos(a) * 0.6); this.block.rotation.y = a;
      this.lamp.position.copy(this.block.position).y += 0.1;
    }
    this.block.visible = on;
    this.lamp.visible = on && s.done >= 1 && Math.sin(t * 16) > 0;
    if (s?.blown && simDt > 0) fx.smolder(s.x, s.z, simDt);
  }
}
