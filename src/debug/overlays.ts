import * as T from 'three';
import { rad } from '../core/math';
import type { Session } from '../game/session';
import type { SimEvent, Unit } from '../sim/types';
import { h } from '../ui/dom';

const ARC_COLORS = { front: 0x8b979d, flank: 0xf2eadb, core: 0xff5a2b };

interface Popup { el: HTMLElement; x: number; y: number; z: number; age: number; live: boolean }

/** Things only a tester wants to see. */
export class Overlays {
  arcs = false;
  health = true;
  hitBoxes = false;
  numbers = true;
  private readonly root = new T.Group();
  private readonly arcSets: T.Group[] = [];
  private readonly boxes: T.LineSegments;
  private readonly circles: T.LineLoop[] = [];
  private readonly layer = h('div.overlay');
  private readonly bars: { el: HTMLElement; fill: HTMLElement }[] = [];
  private readonly popups: Popup[] = [];
  private readonly circle = new T.BufferGeometry().setFromPoints(Array.from({ length: 32 }, (_, i) => new T.Vector3(Math.cos((i / 32) * 6.2832), 0, Math.sin((i / 32) * 6.2832))));

  constructor(private readonly s: Session) {
    s.view.stage.scene.add(this.root);
    s.host.append(this.layer);
    const pts: number[] = [];
    for (const b of s.world.boxes) {
      const e = new T.EdgesGeometry(new T.BoxGeometry(b.w, b.h, b.d).translate(b.x, b.h / 2, b.z));
      pts.push(...(e.attributes.position!.array as Float32Array));
    }
    this.boxes = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pts, 3)), new T.LineBasicMaterial({ color: 0x4fe0ff, depthTest: false, transparent: true, opacity: 0.8 }));
    this.root.add(this.boxes);
    for (let i = 0; i < 40; i++) {
      const el = h('div.popup');
      el.hidden = true;
      this.layer.append(el);
      this.popups.push({ el, x: 0, y: 0, z: 0, age: 0, live: false });
    }
  }

  private arcSet(i: number): T.Group {
    if (this.arcSets[i]) return this.arcSets[i];
    const g = new T.Group(), a = this.s.tuning.units.wader.armor;
    // Angles run toward the unit's right, which is -x when it faces +z.
    const slice = (fromDeg: number, toDeg: number, color: number) => {
      const shape = new T.CircleGeometry(1.7, 24, Math.PI / 2 + rad(fromDeg), rad(toDeg - fromDeg)).rotateX(Math.PI / 2);
      g.add(new T.Mesh(shape, new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, side: T.DoubleSide, depthWrite: false, fog: false })));
    };
    slice(-a.leftEdgeDeg, a.rightEdgeDeg, ARC_COLORS.front);
    slice(a.rightEdgeDeg, a.rearEdgeDeg, ARC_COLORS.flank);
    slice(a.rearEdgeDeg, 360 - a.leftEdgeDeg, ARC_COLORS.core);
    this.root.add(g);
    return (this.arcSets[i] = g);
  }

  event(e: SimEvent): void {
    if (e.type !== 'hit' || !this.numbers) return;
    const p = this.popups.reduce((a, b) => (!a.live ? a : !b.live || b.age > a.age ? b : a));
    Object.assign(p, { x: e.x + (Math.random() - 0.5) * 0.8, y: 2.3, z: e.z, age: 0, live: true });
    p.el.textContent = String(Math.round(e.damage));
    p.el.className = `popup ${e.zone}`;
    p.el.hidden = false;
  }

  update(dt: number): void {
    const { world, view } = this.s;
    this.boxes.visible = this.hitBoxes;
    const aliens = world.units.filter((u) => u.kind === 'wader' && u.state === 'active');
    aliens.forEach((u, i) => { if (this.arcs) { const g = this.arcSet(i); g.position.set(u.x, 0.05, u.z); g.rotation.y = u.yaw; } });
    this.arcSets.forEach((g, i) => { g.visible = this.arcs && i < aliens.length; });

    const all: Unit[] = this.hitBoxes ? world.units.filter((u) => u.state === 'active') : [];
    while (this.circles.length < all.length) {
      const c = new T.LineLoop(this.circle, new T.LineBasicMaterial({ color: 0x4fe0ff, depthTest: false, transparent: true }));
      this.circles.push(c); this.root.add(c);
    }
    this.circles.forEach((c, i) => { const u = all[i]; c.visible = !!u; if (u) { c.position.set(u.x, 0.06, u.z); c.scale.setScalar(u.radius); } });

    const shown = this.health ? aliens : [];
    while (this.bars.length < shown.length) { const fill = h('i'), el = h('div.unit-bar', {}, fill); this.layer.append(el); this.bars.push({ el, fill }); }
    this.bars.forEach((b, i) => {
      const u = shown[i];
      b.el.hidden = !u;
      if (!u) return;
      const p = view.project(u.x, 2.75, u.z);
      b.el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
      b.fill.style.transform = `scaleX(${u.health / u.maxHealth})`;
    });
    for (const p of this.popups) {
      if (!p.live) continue;
      p.age += dt;
      if (p.age > 0.7) { p.live = false; p.el.hidden = true; continue; }
      const at = view.project(p.x, p.y + p.age * 1.4, p.z);
      p.el.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -50%)`;
      p.el.style.opacity = String(Math.min(1, (0.7 - p.age) * 4));
    }
  }
}
