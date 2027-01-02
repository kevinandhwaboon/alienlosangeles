import { letter } from './avoiders';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Vec2 } from '../core/math';
import type { Tuning } from '../data';
import type { Level, Prop } from '../levels/types';
import { Batch, noise, shade } from './batch';
import { paintMural, paintSign, wireMaterial } from './paint';
import { camp } from './camp';
import { campus } from './campus';
import { stadium } from './stadium';
import { westside, type Site } from './westside';

interface Fader { mesh: T.Mesh<T.BufferGeometry, T.MeshLambertMaterial>; bounds: T.Box3; opacity: number }

/** Metres of street per tile. Tiles off screen cost nothing. */
const TILE = 40;
/** Metres of street per merged piece, across the map. */
const CHUNK = 30;
/**
 * Solid things draw in this order: everything standing, then the street, then the plain ground under it.
 * The renderer sorts by material before distance, so left alone it can shade the whole screen twice.
 */
const STREET = 1, BEYOND = 2;

export class LevelView {
  readonly root = new T.Group();
  private readonly faders: Fader[] = [];
  private readonly ray = new T.Ray();
  private readonly hit = new T.Vector3();
  private readonly chunks = new Map<number, Batch>();
  private readonly wire: T.BufferGeometry[] = [];
  private readonly distance: Site['distance'] = [];

  constructor(private readonly level: Level, private readonly tuning: Tuning) {
    this.ground();
    const site: Site = { level, root: this.root, distance: this.distance, fade: (mesh, p, y0, y1) => this.fade(mesh, p, y0, y1), wire: this.wire };
    for (const p of level.props) if (!camp.prop(p, this.chunk(p.z, p.x), site) && !stadium.prop(p, this.chunk(p.z, p.x), site) && !campus.prop(p, this.chunk(p.z, p.x), site) && !westside.prop(p, this.chunk(p.z, p.x), site)) this.prop(p, this.chunk(p.z, p.x));
    for (const c of level.caches) this.cache(c, this.chunk(c.z, c.x));
    this.wires();
    if (!level.open) this.edges();
    stadium.lie(site);
    westside.lie(site, (x, z) => this.chunk(z, x));
    for (const o of level.overheads ?? []) camp.wire(o, this.chunk(o.z, o.x));
    for (const b of this.chunks.values()) if (!b.empty) this.root.add(b.mesh());
    if (this.wire.length) this.root.add(new T.Mesh(mergeGeometries(this.wire), wireMaterial()));
    if (!level.open) this.skyline();
    if (level.late) {
      const b = new Batch(true);
      for (const p of level.late) this.car(p, b);
      this.late = b.mesh();
      this.late.visible = false;
      this.root.add(this.late);
    }
  }

  /** Hands everything back to the graphics card. */
  dispose(): void {
    this.root.removeFromParent();
    this.root.traverse((o) => { if (o instanceof T.Mesh) { o.geometry.dispose(); const m = o.material as T.MeshLambertMaterial; m.map?.dispose(); m.dispose(); } });
  }

  /** What only turns up once the story gets there. */
  late: T.Mesh | null = null;

  /** Everything solid that never fades, merged by stretch of street. */
  private chunk(z: number, x = 0): Batch {
    const across = this.level.open ? 100 * Math.floor((x + 400) / CHUNK) : 0;
    const i = across + Math.min(Math.ceil((this.level.half.z * 2) / TILE) - 1, Math.max(0, Math.floor((z + this.level.half.z) / TILE)));
    let b = this.chunks.get(i);
    if (!b) this.chunks.set(i, (b = new Batch(this.level.open)));
    return b;
  }

  /* ---------- fading ---------- */

  private fade(mesh: Fader['mesh'], p: { x: number; z: number; w: number; d: number }, y0: number, y1: number): void {
    this.faders.push({ mesh, opacity: 1, bounds: new T.Box3(new T.Vector3(p.x - p.w / 2, y0, p.z - p.d / 2), new T.Vector3(p.x + p.w / 2, y1, p.z + p.d / 2)) });
    this.root.add(mesh);
  }

  /** Fades anything standing between the camera and a unit that matters. */
  /** How far the camera sees, in metres, and how far north it is. */
  see(far: number, z: number): void { const c = this.tuning.camera; for (const d of this.distance) d.it.visible = far > c.distanceFrom || z - d.edge < c.distanceNear; }

  updateFades(dt: number, eye: T.Vector3, watched: readonly Vec2[]): void {
    const c = this.tuning.camera, k = 1 - Math.exp((-3 * dt) / c.fadeSeconds);
    for (const f of this.faders) {
      const hides = watched.some((u) => {
        // Check feet and head: a low roof edge can hide one and not the other.
        for (const y of [0.3, 1.6]) {
          this.hit.set(u.x, y, u.z);
          const reach = this.hit.distanceTo(eye);
          this.ray.origin.copy(eye);
          this.ray.direction.copy(this.hit).sub(eye).normalize();
          const at = this.ray.intersectBox(f.bounds, this.hit);
          if (at && at.distanceTo(eye) < reach) return true;
        }
        return false;
      });
      f.opacity += ((hides ? c.fadeOpacity : 1) - f.opacity) * k;
      const m = f.mesh.material, clear = f.opacity > 0.98;
      if (m.transparent === clear) { m.transparent = !clear; m.depthWrite = clear; m.needsUpdate = true; }
      m.opacity = clear ? 1 : f.opacity;
    }
  }

  /** Turns every fading thing see-through or solid at once. Only for getting both looks ready. */
  setFaded(on: boolean): void { for (const f of this.faders) { const m = f.mesh.material; m.transparent = on; m.depthWrite = !on; m.needsUpdate = true; } }

  /* ---------- ground ---------- */

  private ground(): void {
    const { half: { x: hx, z: hz }, apron: a, sea, viaduct } = this.level, rows = a ? Math.ceil((a.z1 - a.z0) / 64) : Math.round((hz * 2 + (this.level.roadIn?.length ?? 0)) / TILE), columns = a ? Math.ceil((a.x1 - a.x0) / 64) : 1;
    const w = a ? (a.x1 - a.x0) / columns : hx * 2, d = a ? (a.z1 - a.z0) / rows : TILE;
    const far = new T.Mesh(new T.PlaneGeometry(a ? 420 : 200, hz * 2 + (sea ? 640 : a ? 260 : 160)), new T.MeshLambertMaterial({ color: this.level.beyond ?? (sea ? 0xcdb78f : 0x74777a) }));
    far.rotation.x = -Math.PI / 2;
    far.position.y = viaduct ? -viaduct.drop - 0.03 : this.level.tracks ? -1.02 : -0.03;
    if (sea) far.position.z = -190;
    far.receiveShadow = true;
    far.renderOrder = BEYOND;
    this.root.add(far);
    for (let i = 0; i < rows; i++) for (let j = 0; j < columns; j++) {
      const x0 = (a?.x0 ?? -hx) + j * w, z0 = (a?.z0 ?? -hz) + i * d;
      const near = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshLambertMaterial({ map: this.tile(x0, z0, w, d), alphaTest: this.level.tracks ? 0.5 : 0 }));
      near.rotation.x = -Math.PI / 2;
      near.position.set(x0 + w / 2, 0, z0 + d / 2);
      near.receiveShadow = true;
      near.renderOrder = STREET;
      this.root.add(near);
    }
  }

  /** The slabs as painted: those that reach the edge of play carry on to the edge of the picture. */
  private slabs(): Level['slabs'] {
    const { slabs, apron: a, half: h } = this.level;
    if (!a) return slabs;
    return slabs.map((s) => {
      const x0 = s.x - s.w / 2 <= -h.x + 0.01 ? a.x0 : s.x - s.w / 2, x1 = s.x + s.w / 2 >= h.x - 0.01 ? a.x1 : s.x + s.w / 2, z0 = s.z - s.d / 2 <= -h.z + 0.01 ? a.z0 : s.z - s.d / 2, z1 = s.z + s.d / 2 >= h.z - 0.01 ? a.z1 : s.z + s.d / 2;
      return { ...s, x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 };
    });
  }

  /** Paints one stretch of ground, starting at x0, z0. Every tile replays the same dice, so marks carry on across the joins. */
  private tile(x0: number, z0: number, tw: number, td: number): T.CanvasTexture {
    const L = this.level, { x: hx, z: hz } = L.half, px = L.apron ? 26 : 2048 / tw, width = Math.round(tw * px), height = Math.round(td * px), rnd = noise(11);
    const cv = document.createElement('canvas');
    cv.width = width; cv.height = height;
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    const X = (x: number) => (x - x0) * px, Z = (z: number) => (z - z0) * px;
    const rect = (x: number, z: number, w: number, d: number) => { if (Math.abs(z - z0 - td / 2) < (d + td) / 2) g.fillRect(X(x - w / 2), Z(z - d / 2), w * px, d * px); };
    const blotches = (n: number, x: number, z: number, w: number, d: number, color: string, max: number) => {
      for (let i = 0; i < n; i++) {
        const bx = X(x + (rnd() - 0.5) * w), bz = Z(z + (rnd() - 0.5) * d), r = (0.3 + rnd() * max) * px;
        if (bz < -r || bz > height + r || bx < -r || bx > width + r) continue;
        const gr = g.createRadialGradient(bx, bz, 0, bx, bz, r);
        gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(bx - r, bz - r, r * 2, r * 2);
      }
    };
    const crack = (x: number, z: number, n: number) => {
      g.beginPath(); g.moveTo(X(x), Z(z));
      let a = rnd() * 7;
      for (let i = 0; i < n; i++) { a += (rnd() - 0.5) * 1.3; x += Math.cos(a) * 0.45; z += Math.sin(a) * 0.45; g.lineTo(X(x), Z(z)); }
      g.stroke();
    };

    g.fillStyle = '#63696b'; g.fillRect(0, 0, width, height);
    const long = hz / 20;
    if (!L.apron) blotches(60 * long, 0, 0, 13, hz * 2, 'rgba(50,53,55,.2)', 2.4);
    if (!L.apron) blotches(40 * long, 0, 0, 13, hz * 2, 'rgba(170,166,154,.13)', 3);
    const slabColor = { walk: '#b3aea3', floor: '#94816c', alley: '#827f77', lot: '#73777a', road: '#63696b', grass: '#838b5c', dirt: '#a5916f', sand: '#d6c096', wet: '#a8936e', path: '#a7a296', deck: '#bdb6a8', carpet: '#3d5573' };
    const street = () => {
      if (L.apron) return;
      // Patched trenches and tar-sealed cracks.
      g.fillStyle = 'rgba(72,76,78,.7)';
      rect(-2.6, 8.4, 2.2, 5.2); rect(3.1, 1.6, 1.4, 6.4); rect(-0.8, -14.2, 5.4, 1.5);
      g.strokeStyle = 'rgba(50,52,53,.6)'; g.lineWidth = px * 0.045;
      for (let i = 0; i < 26 * long; i++) crack((rnd() - 0.5) * 11, (rnd() - 0.5) * hz * 1.9, 5 + rnd() * 9);
    };
    // Wear goes on the asphalt before anything is laid beside it.
    const under = (s: Level['slabs'][number]) => s.kind === 'road' || (s.kind === 'alley' && s.w >= hx * 2);
    const slab = (s: Level['slabs'][number]) => {
      g.fillStyle = slabColor[s.kind]; rect(s.x, s.z, s.w, s.d);
      if (s.kind === 'sand' || s.kind === 'wet') {
        // Hollows and crests left by feet and wind, and a darker, smoother skin where the tide has been.
        for (let i = 0, n = Math.min(5200, s.w * s.d * (s.kind === 'wet' ? 0.25 : 0.7)); i < n; i++) {
          const x = s.x + (rnd() - 0.5) * s.w, z = s.z + (rnd() - 0.5) * s.d, r = 0.12 + rnd() * 0.3, lit = rnd() > 0.5;
          if (X(x) < -20 || X(x) > width + 20 || Z(z) < -20 || Z(z) > height + 20) continue;
          g.fillStyle = lit ? 'rgba(246,232,198,.3)' : 'rgba(150,122,82,.26)';
          g.beginPath(); g.ellipse(X(x), Z(z), r * px * 1.5, r * px * 0.6, lit ? 0.3 : 0.2, 0, 7); g.fill();
        }
        blotches(Math.round(s.w * s.d * 0.06), s.x, s.z, s.w, s.d, 'rgba(150,126,88,.2)', 3);
        if (s.kind === 'wet') for (let i = 0, n = s.d * 14; i < n; i++) {
          // It dries in patches.
          const x = s.x + s.w / 2 + 0.6 - rnd() ** 1.7 * 6, z = s.z + (rnd() - 0.5) * s.d, r = (0.5 + rnd() * 1.1) * px;
          g.fillStyle = 'rgba(214,192,150,.3)'; g.beginPath(); g.ellipse(X(x), Z(z), r, r * 1.4, 0, 0, 7); g.fill();
        }
        return;
      }
      if (s.kind === 'deck') {
        // Cast slabs with a broom finish.
        g.strokeStyle = 'rgba(92,86,76,.4)'; g.lineWidth = px * 0.03;
        for (let x = Math.ceil((s.x - s.w / 2) / 3) * 3; x < s.x + s.w / 2; x += 3) { g.beginPath(); g.moveTo(X(x), Z(s.z - s.d / 2)); g.lineTo(X(x), Z(s.z + s.d / 2)); g.stroke(); }
        g.beginPath(); g.moveTo(X(s.x - s.w / 2), Z(s.z)); g.lineTo(X(s.x + s.w / 2), Z(s.z)); g.stroke();
      }
      blotches(Math.round(s.w * s.d * 0.22), s.x, s.z, s.w, s.d, 'rgba(60,58,54,.12)', 1.9);
      blotches(Math.round(s.w * s.d * 0.1), s.x, s.z, s.w, s.d, 'rgba(226,218,200,.1)', 2.2);
      if (s.kind === 'grass') {
        // Mown in bands, and worn through where people run.
        const band = s.bands ?? 4;
        for (let x = s.x - s.w / 2 + band / 2, i = 0; x < s.x + s.w / 2; x += band, i++) if (i % 2) { g.fillStyle = 'rgba(96,108,62,.28)'; rect(x, s.z, band, s.d); }
        blotches(s.bands ? 30 : 90, s.x, s.z, s.w, s.d, 'rgba(168,148,104,.4)', 2.6);
      } else if (s.kind === 'walk' && s.d > s.w) {
        g.strokeStyle = 'rgba(92,84,72,.55)'; g.lineWidth = px * 0.03;
        for (let z = s.z - s.d / 2; z < s.z + s.d / 2; z += 1.4) { g.beginPath(); g.moveTo(X(s.x - s.w / 2), Z(z)); g.lineTo(X(s.x + s.w / 2), Z(z)); g.stroke(); }
        const inner = s.x < 0 ? s.x + s.w / 2 : s.x - s.w / 2;
        g.fillStyle = '#d2c9b6'; rect(inner, s.z, 0.18, s.d);
        g.fillStyle = 'rgba(40,38,34,.45)'; rect(inner + (s.x < 0 ? 0.17 : -0.17), s.z, 0.16, s.d);
      } else if (s.kind === 'floor') {
        g.strokeStyle = 'rgba(70,58,44,.35)'; g.lineWidth = px * 0.025;
        for (let i = 0.75; i < s.w; i += 0.75) {
          g.beginPath(); g.moveTo(X(s.x - s.w / 2 + i), Z(s.z - s.d / 2)); g.lineTo(X(s.x - s.w / 2 + i), Z(s.z + s.d / 2)); g.stroke();
          g.beginPath(); g.moveTo(X(s.x - s.w / 2), Z(s.z - s.d / 2 + i)); g.lineTo(X(s.x + s.w / 2), Z(s.z - s.d / 2 + i)); g.stroke();
        }
      }
    };
    const slabs = this.slabs();
    const shore = (s: Level['slabs'][number]) => s.kind === 'sand' || s.kind === 'wet';
    slabs.filter(shore).forEach(slab);
    slabs.filter(under).forEach(slab);
    street();
    slabs.filter((s) => !under(s) && !shore(s)).forEach(slab);
    for (const p of L.paint ?? []) {
      g.fillStyle = p.color;
      if (p.round || p.turn) {
        g.save();
        if (p.to !== undefined) { g.beginPath(); g.rect(0, 0, width, Math.max(0, Z(p.to))); g.clip(); }
        g.translate(X(p.x), Z(p.z)); g.rotate(p.turn ?? 0);
        if (p.round) { g.beginPath(); g.ellipse(0, 0, (p.w / 2) * px, (p.d / 2) * px, 0, 0, 7); g.fill(); } else g.fillRect((-p.w / 2) * px, (-p.d / 2) * px, p.w * px, p.d * px);
        g.restore();
        continue;
      }
      if (p.text === undefined) { rect(p.x, p.z, p.w, p.d); continue; }
      if (Math.abs(p.z - z0 - td / 2) > (p.d + td) / 2 + 1) continue;
      const turned = p.w < p.d, tall = turned ? p.w : p.d, long = turned ? p.d : p.w;
      g.save();
      g.translate(X(p.x), Z(p.z));
      if (turned) g.rotate((-Math.sign(p.x) || 1) * Math.PI / 2);
      if (p.text.includes('AVOIDERS')) { g.globalAlpha = 0.85; g.font = `600 ${px * tall * 0.5}px Saira, sans-serif`; letter(g, p.text, 0, 0, long * px, tall * px); g.restore(); continue; }
      g.font = `600 ${px * tall * 1.35}px Saira, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      const fit = Math.min(1, (long * px * 0.92) / g.measureText(p.text).width);
      g.scale(fit, 1);
      g.fillText(p.text, 0, tall * px * 0.47);
      g.restore();
    }
    for (const p of L.props) if (p.kind === 'pod') { blotches(5, p.x, p.z, 1.6, 1.6, 'rgba(74,58,38,.7)', 2.4); for (let i = 0; i < 9; i++) blotches(2, p.x - 1.4 - i * 0.9, p.z - 0.3 * i, 1, 1, 'rgba(112,90,58,.5)', 1.3); }
    for (const p of L.props) if (p.kind === 'wreck' && !L.sea) for (let i = 0; i < 3; i++) blotches(4, p.x, p.z, 2.4, 4, 'rgba(28,26,24,.75)', 3);
    // Centre line: worn dashes.
    for (const l of L.streetLines) for (let z = l.z0 + 1; z < l.z1; z += 4) {
      g.fillStyle = `rgba(226,214,184,${0.45 + rnd() * 0.3})`; rect(l.x, z, 0.13, 1.8);
    }
    // Range marks every 5 m from where the player starts.
    g.font = `600 ${px * 0.95}px Saira, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'bottom';
    if (L.rangeMarks) for (let m = 5, z = L.playerSpawn.z - 5; z > -hz; m += 5, z -= 5) {
      g.fillStyle = 'rgba(242,234,219,.8)';
      for (let x = -5.8; x < 5.8; x += 0.8) rect(x + 0.2, z, 0.4, 0.07);
      g.fillText(`${m} m`, X(0.5), Z(z - 0.1));
    }
    // What lies below the ground shows through: the track beds, the stairs, and everything beside a viaduct.
    for (const t of L.tracks ?? []) g.clearRect(X(t.x0), Z(t.z - t.d / 2), (t.x1 - t.x0) * px, t.d * px);
    for (const p of L.props) if (p.kind === 'stairwell') g.clearRect(X(p.x - p.w / 2), Z(p.z - p.d / 2), p.w * px, p.d * px);
    if (L.viaduct) { const { z0: a, z1: c } = L.viaduct; g.clearRect(0, 0, width, Math.max(0, Z(a))); g.clearRect(0, Z(c), width, Math.max(0, height - Z(c))); }
    const img = g.getImageData(0, 0, width, height), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 16; d[i]! += n; d[i + 1]! += n; d[i + 2]! += n; }
    g.putImageData(img, 0, 0);

    const tex = new T.CanvasTexture(cv);
    tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
    return tex;
  }

  /* ---------- props ---------- */

  private prop(p: Prop, b: Batch): void {
    const c = p.color ?? 0xb9b0a0;
    switch (p.kind) {
      case 'building': return this.building(p);
      case 'wall': {
        const w = new Batch().box(c, p.w, p.h, p.d, p.x, p.h / 2, p.z).box(shade(c, 0.6), p.w + 0.03, 0.35, p.d + 0.03, p.x, 0.17, p.z).box(shade(c, 1.12), p.w + 0.08, 0.1, p.d + 0.08, p.x, p.h, p.z);
        return this.fade(w.mesh(), p, 0, p.h);
      }
      case 'truck': return this.truck(p);
      case 'bus': return this.bus(p);
      case 'wreck': return this.wreck(p, b);
      case 'rubble': return this.rubble(p);
      case 'fence': return this.fence(p, b);
      case 'church': return this.church(p);
      case 'stall': return this.stall(p, b);
      case 'shelter': return this.shelter(p);
      case 'planter': return this.planter(p, b);
      case 'bleachers': return this.bleachers(p, b);
      case 'tree': return this.tree(p, b);
      case 'goal': return this.goal(p, b);
      case 'roof': {
        this.art(p, p.h + 0.75);
        const r = new Batch().box(c, p.w, 0.2, p.d, p.x, p.h, p.z);
        this.rooftop(r, p, p.h + 0.1, c);
        return this.fade(r.mesh(), p, p.h - 0.2, p.h + 0.7);
      }
      case 'car': return this.car(p, b);
      case 'barrier':
        b.within(p.x, p.z, p.w >= p.d ? 0 : Math.PI / 2, (k) => {
          const w = Math.max(p.w, p.d), d = Math.min(p.w, p.d);
          k.soft(0xb9b0a0, w, 0.3, d, 0, 0.15, 0).soft(0xc4bbab, w, p.h - 0.25, d * 0.46, 0, 0.25 + (p.h - 0.25) / 2, 0);
          for (const s of [-1, 1]) k.box(0x5e5a52, 0.05, 0.12, 0.05, s * w * 0.32, p.h + 0.04, 0);
        });
        return;
      case 'crate':
        b.soft(p.color ?? 0x8a7355, p.w, p.h, p.d, p.x, p.h / 2, p.z, 0.04);
        for (let i = 1; i < p.d / 0.9; i++) b.box(shade(p.color ?? 0x8a7355, 0.6), p.w + 0.02, p.h * 0.94, 0.04, p.x, p.h / 2, p.z - p.d / 2 + i * 0.9);
        return;
      case 'dumpster':
        b.soft(0x4f6356, p.w, p.h * 0.85, p.d, p.x, p.h * 0.45, p.z).box(0x35443b, p.w + 0.06, 0.07, p.d * 0.48, p.x, p.h * 0.93, p.z - p.d / 4, 0, 0, 0.05).box(0x3a4a40, p.w + 0.06, 0.07, p.d * 0.48, p.x, p.h * 0.9, p.z + p.d / 4);
        return;
      case 'pole':
        b.cyl(0x6e5a44, 0.1, 0.14, p.h, p.x, p.h / 2, p.z).box(0x5d4c3a, 1.9, 0.12, 0.12, p.x, p.h - 0.5, p.z).box(0x5d4c3a, 1.4, 0.1, 0.1, p.x, p.h - 1.1, p.z).cyl(0x8c8f8c, 0.2, 0.2, 0.6, p.x + 0.3, p.h - 1.6, p.z);
        return;
      case 'palm': return this.palm(p, b);
    }
  }

  private rooftop(b: Batch, p: Prop, y: number, c: number): void {
    const rnd = noise(Math.round(Math.abs(p.x * 31 + p.z * 77 + 5000)) + 1);
    for (const s of [-1, 1]) {
      b.box(shade(c, 1.1), 0.26, 0.44, p.d + 0.08, p.x + s * (p.w / 2 - 0.09), y + 0.18, p.z);
      b.box(shade(c, 1.1), p.w - 0.4, 0.42, 0.26, p.x, y + 0.18, p.z + s * (p.d / 2 - 0.09));
    }
    const place = () => [p.x + (rnd() - 0.5) * (p.w - 1.8), p.z + (rnd() - 0.5) * (p.d - 1.8)] as const;
    for (let i = 0; i < Math.max(1, (p.w * p.d) / 26); i++) {
      const [x, z] = place();
      b.soft(0xa9a79f, 1, 0.6, 0.85, x, y + 0.3, z, 0.05).cyl(0x54564f, 0.32, 0.32, 0.05, x, y + 0.62, z);
      const [vx, vz] = place();
      b.cyl(0x8b8c86, 0.1, 0.1, 0.5, vx, y + 0.25, vz).cyl(0x77786f, 0.17, 0.17, 0.08, vx, y + 0.5, vz);
      const [tx, tz] = place();
      b.box(shade(c, 0.78), 1.2 + rnd() * 1.4, 0.02, 0.9 + rnd(), tx, y + 0.012, tz);
    }
  }

  private building(p: Prop): void {
    const c = p.color!, b = new Batch(), south = p.z + p.d / 2;
    b.box(c, p.w, p.h, p.d, p.x, p.h / 2, p.z).box(shade(c, 0.62), p.w + 0.06, 0.5, p.d + 0.06, p.x, 0.25, p.z);
    this.rooftop(b, p, p.h, shade(c, 0.86));
    if (p.art) this.art(p, p.h - 0.75);
    else for (let x = -p.w / 2 + 1; x <= p.w / 2 - 0.9; x += 1.7) b.box(0x3c474a, 0.95, 1, 0.08, p.x + x, p.h * 0.62, south + 0.01).box(shade(c, 1.15), 1.15, 0.1, 0.16, p.x + x, p.h * 0.62 - 0.56, south + 0.04);
    if (p.front) {
      const s = p.front === 'e' ? 1 : -1, x = p.x + (s * p.w) / 2, awnings = [0x7a4a42, 0x4f6f70, 0x6f7a62];
      for (let z = -p.d / 2 + 1.4, i = 0; z < p.d / 2 - 1; z += 2.4, i++) {
        b.box(0x3c474a, 0.08, 1.7, 1.7, x, 1.35, p.z + z);
        for (let k = 0; k < 6; k++) b.box(k % 2 ? 0xe3d9c0 : awnings[(i + Math.round(p.h)) % 3]!, 1, 0.05, 0.34, x + s * 0.45, 2.55, p.z + z - 0.85 + k * 0.34, 0, 0, -s * 0.32);
      }
    }
    this.fade(b.mesh(), p, 0, p.h + 0.4);
  }

  private car(p: Prop, b: Batch): void {
    b.within(p.x, p.z, p.w > p.d ? Math.PI / 2 : 0, () => this.carBody(p.color!, Math.min(p.w, p.d), Math.max(p.w, p.d), b));
  }

  private carBody(c: number, w: number, d: number, b: Batch): void {
    const p = { d }, x = 0, z = 0, glass = 0x2a3236;
    b.soft(c, w, 0.5, p.d, x, 0.6, z, 0.16).soft(shade(c, 0.94), w * 0.94, 0.12, 1.15, x, 0.86, z + p.d / 2 - 0.68, 0.05);
    b.soft(glass, w * 0.86, 0.48, 2.2, x, 1.06, z - 0.05, 0.14).soft(shade(c, 1.06), w * 0.78, 0.09, 1.45, x, 1.32, z - 0.05, 0.04);
    for (const s of [-1, 1]) {
      for (const e of [-1, 1]) b.cyl(0x24231f, 0.34, 0.34, 0.22, x + s * (w / 2 - 0.08), 0.34, z + e * (p.d / 2 - 0.82), 0, 0, Math.PI / 2, 16).cyl(0x8d8b84, 0.17, 0.17, 0.24, x + s * (w / 2 - 0.08), 0.34, z + e * (p.d / 2 - 0.82), 0, 0, Math.PI / 2);
      b.box(shade(c, 1.06), 0.07, 0.5, 0.09, x + s * w * 0.4, 1.08, z + 0.05).soft(c, 0.16, 0.12, 0.2, x + s * (w / 2 + 0.06), 0.95, z + 0.75, 0.03);
      b.box(0xe9e0c8, 0.34, 0.13, 0.05, x + s * 0.6, 0.68, z + p.d / 2).box(0x7c2f26, 0.34, 0.12, 0.05, x + s * 0.6, 0.7, z - p.d / 2);
    }
    b.soft(0x55554f, w * 0.96, 0.14, 0.14, x, 0.42, z + p.d / 2, 0.04).soft(0x55554f, w * 0.96, 0.14, 0.14, x, 0.42, z - p.d / 2, 0.04);
  }

  private palm(p: Prop, b: Batch): void {
    for (let i = 0; i < 6; i++) b.cyl(i % 2 ? 0x8a7355 : 0x7d684c, 0.13, 0.17, p.h / 6, p.x, ((i + 0.5) * p.h) / 6, p.z);
    b.cyl(0x6f6250, 0.55, 0.6, 0.06, p.x, 0.03, p.z);
    const crown = new Batch();
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2, green = i % 3 ? 0x66713f : 0x7a7f4a;
      // Three segments per frond, each drooping more than the last.
      let r = 0.1, y = p.h + 0.12;
      for (const [len, tilt, w] of [[0.8, -0.15, 0.3], [0.8, 0.35, 0.36], [0.7, 0.85, 0.22]] as const) {
        const mid = r + (Math.cos(tilt) * len) / 2;
        crown.box(green, w, 0.03, len, p.x + Math.sin(a) * mid, y - (Math.sin(tilt) * len) / 2, p.z + Math.cos(a) * mid, tilt, a, 0);
        r += Math.cos(tilt) * len; y -= Math.sin(tilt) * len;
      }
    }
    crown.cyl(0x5c5a38, 0.2, 0.12, 0.35, p.x, p.h, p.z);
    this.fade(crown.mesh({ side: T.DoubleSide }), { x: p.x, z: p.z, w: 3.4, d: 3.4 }, p.h - 0.9, p.h + 0.4);
  }

  private cache(c: Vec2, b: Batch): void {
    b.soft(0x545c3c, 1.1, 0.42, 0.62, c.x, 0.21, c.z, 0.04).soft(0x5e6745, 1.14, 0.08, 0.66, c.x, 0.44, c.z, 0.03).box(0xe3d9c0, 0.5, 0.012, 0.22, c.x, 0.487, c.z);
    b.soft(0x4a5136, 0.6, 0.3, 0.4, c.x + 0.95, 0.15, c.z + 0.1, 0.04, 0, 0.3, 0);
  }

  private wires(): void {
    const poles = this.level.props.filter((p) => p.kind === 'pole');
    for (let i = 1; i < poles.length; i++) {
      const a = poles[i - 1]!, c = poles[i]!, n = 8, b = this.chunk((a.z + c.z) / 2);
      // Poles far apart belong to different lines.
      if (Math.abs(a.x - c.x) > 1) continue;
      for (const off of [-0.8, 0.8]) for (let k = 0; k < n; k++) {
        const sag = (t: number) => a.h - 0.4 - 4 * 0.6 * t * (1 - t), t0 = k / n, t1 = (k + 1) / n, len = Math.abs(c.z - a.z) / n;
        b.box(0x2a2a28, 0.025, 0.025, len * 1.02, a.x + off, (sag(t0) + sag(t1)) / 2, a.z + (c.z - a.z) * ((t0 + t1) / 2), Math.atan2(sag(t0) - sag(t1), len) * Math.sign(c.z - a.z), 0, 0);
      }
    }
  }

  /** Low concrete rail, so the edge of the arena is something you can see. */
  private edges(): void {
    const hx = this.level.half.x + 0.3, hz = this.level.half.z + 0.3;
    for (const s of [-1, 1]) {
      const end = this.chunk(s * hz);
      const gap = s > 0 ? this.level.roadIn : undefined;
      for (let v = -hx + 1.1; v < hx; v += 2.25) if (!gap || Math.abs(v - gap.x) > gap.w / 2 + 1) end.box(0xb5ab99, 2.15, 0.28, 0.55, v, 0.14, s * hz).box(0xc0b6a4, 2.15, 0.6, 0.26, v, 0.55, s * hz);
      for (let v = -hz + 1.1; v < hz; v += 2.25) this.chunk(v).box(0xb5ab99, 0.55, 0.28, 2.15, s * hx, 0.14, v).box(0xc0b6a4, 0.26, 0.6, 2.15, s * hx, 0.55, v);
    }
  }

  /** Rooftops beyond the arena, mostly lost in haze. */
  private skyline(): void {
    const rnd = noise(77), { x: hx, z: hz } = this.level.half, rows = hz > 30 ? 1 : 3, tones = [0xb8a58c, 0xa9ab9c, 0xc2ad92, 0x9f978a];
    for (let row = 0; row < rows; row++) for (const s of [-1, 1]) {
      let b = new Batch();
      const flush = () => { if (b.empty) return; const m = b.mesh(); m.castShadow = false; this.root.add(m); b = new Batch(); };
      for (let x = 9.5; x < 42; x += 9.5) {
        const p: Prop = { kind: 'building', x: s * (x + 3 + rnd() * 1.5), z: -hz - 6 - row * 11, w: 7.5, d: 7.5 + rnd() * 2, h: 3.2 + rnd() * 3.5, color: tones[Math.floor(rnd() * 4)]! };
        b.box(p.color!, p.w, p.h, p.d, p.x, p.h / 2, p.z);
        this.rooftop(b, p, p.h, shade(p.color!, 0.88));
      }
      flush();
      for (let z = -hz + 2, i = 0; z < hz + 14; z += 10, i++) {
        if (i % 5 === 4) flush();
        const p: Prop = { kind: 'building', x: s * (hx + 5.5 + row * 10), z: z + rnd() * 2, w: 7.5, d: 8, h: 3.2 + rnd() * 3, color: tones[Math.floor(rnd() * 4)]! };
        b.box(p.color!, p.w, p.h, p.d, p.x, p.h / 2, p.z);
        this.rooftop(b, p, p.h, shade(p.color!, 0.88));
      }
      flush();
    }
  }

  /* ---------- the neighborhood ---------- */

  /** A mural that fills the south wall, or a painted word. */
  private art(p: Prop, y: number): void {
    if (!p.art) return;
    const word = p.art.startsWith('sign:') ? p.art.slice(5) : null, w = word ? Math.min(p.w - 1.6, 1.4 + word.length * 0.62) : p.w - 0.8, h = word ? 1 : p.h - 0.9;
    const tex = new T.CanvasTexture(word ? paintSign(word, w / h) : paintMural(p.art === 'garden' ? 'garden' : 'sunrise', w / h));
    tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshLambertMaterial({ map: tex }));
    m.position.set(p.x, word ? y : p.h / 2 + 0.2, p.z + p.d / 2 + 0.07);
    m.receiveShadow = true;
    this.fade(m, p, 0, p.h + 0.4);
  }

  private truck(p: Prop): void {
    const c = p.color!, b = new Batch().within(p.x, p.z, p.w > p.d ? Math.PI / 2 : 0, (k) => {
      const w = Math.min(p.w, p.d), d = Math.max(p.w, p.d), back = d * 0.64;
      k.soft(c, w, p.h - 0.75, back, 0, 0.75 + (p.h - 0.75) / 2, -d / 2 + back / 2, 0.06).box(shade(c, 0.7), w + 0.04, 0.12, back + 0.04, 0, 0.8, -d / 2 + back / 2);
      for (let i = 1; i < 5; i++) k.box(shade(c, 0.86), w * 0.96, 0.05, 0.08, 0, p.h + 0.01, -d / 2 + (i * back) / 5);
      k.soft(shade(c, 0.9), w * 0.94, 1.3, d - back - 0.15, 0, 1.15, d / 2 - (d - back) / 2 + 0.07, 0.16).box(0x2a3236, w * 0.84, 0.5, 0.06, 0, 1.5, d / 2 + 0.03);
      k.box(0x4a4a44, w * 0.7, 0.3, d * 0.9, 0, 0.55, 0).soft(0x55554f, w, 0.22, 0.2, 0, 0.5, d / 2 + 0.06, 0.05);
      for (const s of [-1, 1]) for (const z of [-d / 2 + 0.8, -d / 2 + 1.7, d / 2 - 0.8]) k.cyl(0x24231f, 0.42, 0.42, 0.28, s * (w / 2 - 0.12), 0.42, z, 0, 0, Math.PI / 2, 14);
    });
    this.fade(b.mesh(), p, 0, p.h);
  }

  private bus(p: Prop): void {
    const c = 0xe0d8c4, stripe = 0x3f7a78, glass = 0x2a3236, L = p.w, w = p.d, b = new Batch().within(p.x, p.z, 0, (k) => {
      k.soft(c, L, 2.35, w, 0, 1.75, 0, 0.18).box(0x3d3e3a, L - 0.4, 0.4, w - 0.3, 0, 0.45, 0).box(stripe, L - 0.2, 0.32, w + 0.03, 0, 1.12, 0).box(shade(stripe, 0.75), L - 0.2, 0.08, w + 0.035, 0, 0.9, 0);
      // Roof kit: air conditioning, hatches and a faded number for the helicopters.
      k.soft(shade(c, 0.92), 2.6, 0.24, 1.6, -L * 0.28, 3.02, 0, 0.08).soft(shade(c, 0.96), 0.9, 0.1, 0.9, L * 0.12, 2.97, 0, 0.03).soft(shade(c, 0.96), 0.9, 0.1, 0.9, L * 0.36, 2.97, 0, 0.03);
      for (const s of [-1, 1]) for (let i = 0; i < 7; i++) { const x = -L / 2 + 1.1 + i * 1.42; if (s > 0 && (i === 3 || i === 6)) continue; k.box(glass, 1.2, 0.85, 0.05, x, 2, s * (w / 2 + 0.005)); }
      // Doors on the south side, standing open.
      for (const x of [-L / 2 + 1.1 + 3 * 1.42, -L / 2 + 1.1 + 6 * 1.42]) k.box(0x1c2022, 1.15, 2, 0.06, x, 1.45, w / 2 + 0.01).box(shade(c, 0.8), 0.08, 1.95, 0.55, x - 0.6, 1.45, w / 2 + 0.25).box(shade(c, 0.8), 0.08, 1.95, 0.55, x + 0.6, 1.45, w / 2 + 0.25);
      k.box(glass, 0.05, 1.1, w * 0.86, L / 2 + 0.005, 1.95, 0).box(0x1c2022, 0.06, 0.32, w * 0.6, L / 2 + 0.01, 2.68, 0).box(glass, 0.05, 0.7, w * 0.7, -L / 2 - 0.005, 2.1, 0);
      for (const s of [-1, 1]) { for (const x of [-L * 0.3, L * 0.31]) k.cyl(0x24231f, 0.5, 0.5, 0.3, x, 0.5, s * (w / 2 - 0.1), Math.PI / 2, 0, 0, 18).cyl(0x8d8b84, 0.24, 0.24, 0.32, x, 0.5, s * (w / 2 - 0.1), Math.PI / 2, 0, 0); k.box(0xe9e0c8, 0.05, 0.2, 0.4, L / 2 + 0.01, 0.95, s * 0.95).box(0x7c2f26, 0.05, 0.3, 0.22, -L / 2 - 0.01, 1.1, s * 1.05); }
    });
    this.fade(b.mesh(), p, 0, p.h);
  }

  private wreck(p: Prop, b: Batch): void {
    const char = 0x2e2c29, rust = 0x4d3b31;
    b.within(p.x, p.z, 0.12, (k) => {
      k.soft(char, p.w, 0.42, p.d, 0, 0.42, 0, 0.12).soft(rust, p.w * 0.9, 0.06, 1.1, 0, 0.68, p.d / 2 - 0.7, 0.03, 0.18).soft(rust, p.w * 0.9, 0.06, 0.9, 0, 0.64, -p.d / 2 + 0.6, 0.03);
      for (const s of [-1, 1]) for (const z of [-1.1, 0.95]) k.box(char, 0.08, 0.62, 0.1, s * p.w * 0.4, 0.9, z, z > 0 ? -0.4 : 0.35);
      k.soft(rust, p.w * 0.8, 0.07, 1.5, 0.05, 1.14, -0.1, 0.03, 0, 0, 0.07).box(0x23211f, p.w * 0.78, 0.2, 1.7, 0, 0.62, -0.1);
      for (const s of [-1, 1]) for (const e of [-1, 1]) k.cyl(0x26221f, 0.27, 0.27, 0.2, s * (p.w / 2 - 0.08), 0.27, e * (p.d / 2 - 0.82), 0, 0, Math.PI / 2, 12);
    });
  }

  private rubble(p: Prop): void {
    const rnd = noise(Math.round(Math.abs(p.x * 53 + p.z * 97)) + 311), b = new Batch(), tones = [0xb5ab99, 0xa39a8a, 0x8f8a80, 0xc0b6a4];
    b.box(0x857d70, p.w * 0.96, p.h * 0.45, p.d * 0.86, p.x, p.h * 0.22, p.z);
    // Kept inside the block that stops people, so nobody stands with their weapon in a slab.
    const within = (v: number, size: number, s: number) => { const most = Math.max(0, size / 2 - s * 0.62); return Math.max(-most, Math.min(most, v)); };
    for (let i = 0, n = Math.round(p.w * p.d * 0.95); i < n; i++) {
      const x0 = (rnd() - 0.5) * p.w * 0.92, z0 = (rnd() - 0.5) * p.d * 0.92, near = 1 - Math.max(Math.abs(x0) / p.w, Math.abs(z0) / p.d) * 1.3, s = 0.7 + rnd() * 1.3, x = within(x0, p.w, s), z = within(z0, p.d, s);
      b.box(tones[Math.floor(rnd() * 4)]!, s, 0.3 + rnd() * 0.5, s * (0.5 + rnd() * 0.6), p.x + x, 0.3 + near * (p.h - 0.6) * (0.6 + rnd() * 0.4), p.z + z, (rnd() - 0.5) * 0.9, rnd() * 6, (rnd() - 0.5) * 0.9);
    }
    for (let i = 0; i < p.w * p.d * 0.12; i++) b.cyl(0x6d4a38, 0.025, 0.025, 1.6, p.x + (rnd() - 0.5) * p.w * 0.8, p.h * 0.8, p.z + (rnd() - 0.5) * p.d * 0.8, (rnd() - 0.5) * 1.8, 0, (rnd() - 0.5) * 1.8, 5);
    this.fade(b.mesh(), p, 0, p.h);
  }

  private fence(p: Prop, b: Batch): void {
    const along = p.w > p.d, L = along ? p.w : p.d, posts = Math.round(L / 2.6);
    for (let i = 0; i <= posts; i++) { const v = -L / 2 + (i * L) / posts; b.cyl(0x8c9290, 0.035, 0.035, p.h, p.x + (along ? v : 0), p.h / 2, p.z + (along ? 0 : v), 0, 0, 0, 6); }
    b.box(0x8c9290, along ? L : 0.05, 0.05, along ? 0.05 : L, p.x, p.h, p.z);
    const g = new T.PlaneGeometry(L, p.h), uv = g.attributes.uv!;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L * 2.4, uv.getY(i) * p.h * 2.4);
    this.wire.push(g.rotateY(along ? 0 : Math.PI / 2).translate(p.x, p.h / 2, p.z));
  }

  private church(p: Prop): void {
    const c = p.color!, b = new Batch(), south = p.z + p.d / 2, roof = 0x8a5f4c, tower = { x: p.x - p.w / 2 + 1.7, z: south - 1.7 };
    b.box(c, p.w, p.h * 0.72, p.d, p.x, p.h * 0.36, p.z).box(shade(c, 0.66), p.w + 0.08, 0.5, p.d + 0.08, p.x, 0.25, p.z);
    // A tiled roof, pitched along the length.
    for (const s of [-1, 1]) {
      b.box(roof, p.w + 0.5, 0.16, p.d * 0.58, p.x, p.h * 0.72 + 1.15, p.z + (s * p.d) / 4, s * 0.42);
      for (let i = 0; i < 14; i++) b.box(shade(roof, i % 2 ? 0.88 : 1.12), 0.42, 0.06, p.d * 0.57, p.x - p.w / 2 + 0.3 + (i * (p.w - 0.6)) / 13, p.h * 0.72 + 1.25, p.z + (s * p.d) / 4, s * 0.42);
    }
    b.box(c, p.w - 0.1, 1.4, p.d * 0.5, p.x, p.h * 0.72 + 0.6, p.z);
    b.box(c, 3, p.h + 2.6, 3, tower.x, (p.h + 2.6) / 2, tower.z).box(shade(c, 1.08), 3.3, 0.25, 3.3, tower.x, p.h + 1, tower.z).box(shade(c, 1.08), 3.3, 0.25, 3.3, tower.x, p.h + 2.6, tower.z);
    b.box(0x3c3a35, 1.2, 1.1, 0.06, tower.x, p.h + 1.8, tower.z + 1.5).cyl(0x3c3a35, 0.6, 0.6, 0.06, tower.x, p.h + 2.3, tower.z + 1.5, Math.PI / 2, 0, 0).cyl(roof, 0.1, 2.2, 1.3, tower.x, p.h + 3.3, tower.z, 0, Math.PI / 4, 0, 4);
    // Door and tall windows on the yard side.
    b.box(0x6a4a2e, 1.8, 2.5, 0.1, p.x + 1.4, 1.25, south + 0.03).box(shade(c, 1.12), 2.3, 0.18, 0.4, p.x + 1.4, 2.65, south + 0.1);
    for (const x of [-0.6, 3.6, 5.2]) b.box(0x55707a, 0.7, 1.9, 0.08, p.x + x, 2, south + 0.02).cyl(0x55707a, 0.35, 0.35, 0.08, p.x + x, 2.95, south + 0.02, Math.PI / 2, 0, 0);
    this.fade(b.mesh(), p, 0, p.h + 3.8);
  }

  private stall(p: Prop, b: Batch): void {
    b.box(0x8a7355, p.w, 0.9, p.d * 0.8, p.x, 0.45, p.z).box(0xa38a66, p.w + 0.1, 0.08, p.d, p.x, 0.94, p.z);
    const goods = [0xb06a3c, 0x7a8a3e, 0xa34a3a, 0xc9b26a];
    for (let i = 0; i < 4; i++) { const x = p.x - p.w / 2 + 0.45 + (i * (p.w - 0.9)) / 3; b.box(0x6e5a44, 0.62, 0.16, 0.8, x, 1.04, p.z); for (let k = 0; k < 5; k++) b.blob(goods[(i + Math.round(Math.abs(p.x))) % 4]!, 0.13, x + ((k % 3) - 1) * 0.17, 1.16, p.z + (k > 2 ? 0.18 : -0.14), 0.9); }
    for (const s of [-1, 1]) for (const e of [-1, 1]) b.cyl(0x77786f, 0.035, 0.035, p.h, p.x + s * (p.w / 2 + 0.1), p.h / 2, p.z + e * (p.d / 2 + 0.35), 0, 0, 0, 6);
    const top = new Batch();
    for (let i = 0; i < 8; i++) top.box(i % 2 ? 0xe3d9c0 : p.color!, (p.w + 0.5) / 8, 0.05, p.d + 1, p.x - (p.w + 0.5) / 2 + ((i + 0.5) * (p.w + 0.5)) / 8, p.h, p.z, 0.12);
    this.fade(top.mesh(), { x: p.x, z: p.z, w: p.w + 0.5, d: p.d + 1 }, p.h - 0.2, p.h + 0.2);
  }

  private shelter(p: Prop): void {
    const b = new Batch(), n = p.z - p.d / 2 + 0.1;
    b.box(0x5a6866, p.w + 0.3, 0.1, p.d + 0.4, p.x, p.h, p.z).box(0x8aa0a2, p.w, 1.5, 0.05, p.x, 1.25, n);
    for (const s of [-1, 0, 1]) b.box(0x4d5957, 0.08, p.h, 0.08, p.x + (s * p.w) / 2, p.h / 2, n);
    b.box(0x6a5a44, p.w * 0.7, 0.07, 0.4, p.x, 0.48, n + 0.4).box(0x4d5957, 0.07, 0.46, 0.3, p.x - p.w * 0.28, 0.23, n + 0.4).box(0x4d5957, 0.07, 0.46, 0.3, p.x + p.w * 0.28, 0.23, n + 0.4);
    this.fade(b.mesh(), p, 0, p.h);
  }

  private planter(p: Prop, b: Batch): void {
    const rnd = noise(Math.round(Math.abs(p.x * 17 + p.z * 41)) + 9);
    b.soft(0xb7a88e, p.w, p.h * 0.78, p.d, p.x, p.h * 0.39, p.z, 0.05).box(0x5c4a38, p.w - 0.12, 0.05, p.d - 0.12, p.x, p.h * 0.78, p.z);
    for (let i = 0, n = Math.max(3, Math.round(p.w * p.d * 5)); i < n; i++) b.blob([0x66713f, 0x7a7f4a, 0x5a6a48][i % 3]!, 0.2 + rnd() * 0.12, p.x + (rnd() - 0.5) * (p.w - 0.3), p.h * 0.86, p.z + (rnd() - 0.5) * (p.d - 0.25), 0.8);
  }

  private bleachers(p: Prop, b: Batch): void {
    // They climb away from the pitch.
    if (p.front === 'n' || p.front === 's') {
      const back = p.front === 'n' ? 1 : -1;
      for (let i = 0; i < 4; i++) {
        const z = p.z + back * (-p.d / 2 + (i + 0.5) * (p.d / 4)), y = ((i + 1) * p.h) / 4;
        b.box(0xa9aca6, p.w, 0.08, p.d / 4 - 0.2, p.x, y, z);
        for (const s of [-1, 0, 1]) b.box(0x6d736f, 0.08, y, 0.08, p.x + (s * (p.w - 0.4)) / 2, y / 2, z);
      }
      return;
    }
    const out = Math.sign(p.x) || 1;
    for (let i = 0; i < 4; i++) {
      const x = p.x + out * (-p.w / 2 + (i + 0.5) * (p.w / 4)), y = ((i + 1) * p.h) / 4;
      b.box(0xa9aca6, p.w / 4 - 0.25, 0.08, p.d, x, y, p.z);
      for (const s of [-1, 0, 1]) b.box(0x6d736f, 0.08, y, 0.08, x, y / 2, p.z + (s * (p.d - 0.4)) / 2);
    }
  }

  private tree(p: Prop, b: Batch): void {
    b.cyl(0x6f5b46, 0.13, 0.2, p.h * 0.62, p.x, p.h * 0.31, p.z, 0.04).cyl(0x6f6250, 0.7, 0.75, 0.05, p.x, 0.025, p.z);
    const crown = new Batch(), rnd = noise(Math.round(Math.abs(p.x * 13 + p.z * 29)) + 3);
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = i ? 0.5 + rnd() * 0.7 : 0; crown.blob([0x6d7647, 0x5e6a40, 0x7c8150][i % 3]!, 0.75 + rnd() * 0.35, p.x + Math.sin(a) * r, p.h * 0.75 + rnd() * 0.9, p.z + Math.cos(a) * r, 0.75); }
    this.fade(crown.mesh({ flatShading: true }), { x: p.x, z: p.z, w: 3.2, d: 3.2 }, p.h * 0.5, p.h + 0.5);
  }

  /** American football posts: one padded post behind the end line, an arm forward, a crossbar and two uprights. */
  private goal(p: Prop, b: Batch): void {
    const out = Math.sign(p.x), post = p.x + out * p.w, white = 0xe9e4d6, top = p.h * 2.7;
    b.cyl(0x3a5c62, 0.24, 0.24, 1.9, post, 0.95, p.z).cyl(white, 0.11, 0.11, p.h - 0.5, post, (p.h - 0.5) / 2, p.z);
    b.cyl(white, 0.1, 0.1, Math.hypot(p.w, 0.5) + 0.1, (post + p.x) / 2, p.h - 0.25, p.z, 0, 0, out * Math.atan2(p.w, 0.5));
    b.cyl(white, 0.08, 0.08, p.d, p.x, p.h, p.z, Math.PI / 2);
    for (const s of [-1, 1]) b.cyl(white, 0.06, 0.06, top - p.h, p.x, (top + p.h) / 2, p.z + (s * p.d) / 2);
  }
}
