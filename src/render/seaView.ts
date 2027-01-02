import * as T from 'three';
import { noise } from './batch';

/** It carries on a long way up the coast, and only a little way down it. */
const NORTH = -345, SOUTH = 95, LONG = SOUTH - NORTH;

const WIDE = 260;

/** Foam along one edge, thinning out behind it. */
function foam(edge: number): T.CanvasTexture {
  const w = 128, h = 1024, c = document.createElement('canvas'), rnd = noise(Math.round(edge * 90) + 5);
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  const line = (y: number) => w * edge + Math.sin((y / h) * Math.PI * 6) * 9 + Math.sin((y / h) * Math.PI * 14 + 1) * 5;
  for (let i = 0; i < 2600; i++) {
    const y = rnd() * h, back = rnd() ** 2.2, x = line(y) - back * w * edge, r = 1 + rnd() * 4 * (1 - back);
    g.fillStyle = `rgba(250,250,244,${0.75 * (1 - back)})`;
    for (const wrap of [-h, 0, h]) { g.beginPath(); g.ellipse(x, y + wrap, r, r * 2.2, 0, 0, 7); g.fill(); }
  }
  g.strokeStyle = 'rgba(255,255,250,.9)'; g.lineWidth = 4; g.beginPath();
  for (let y = -4; y <= h + 4; y += 6) g.lineTo(line(y), y);
  g.stroke();
  const t = new T.CanvasTexture(c);
  t.wrapT = T.RepeatWrapping; t.repeat.y = LONG / 38; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Flecks of light and shade for open water, which slide over each other. */
function chop(seed: number): T.CanvasTexture {
  const n = 256, c = document.createElement('canvas'), g = c.getContext('2d')!, rnd = noise(seed);
  c.width = c.height = n;
  for (let i = 0; i < 300; i++) {
    const x = rnd() * n, y = rnd() * n, l = 8 + rnd() * 26;
    g.strokeStyle = rnd() > 0.45 ? `rgba(206,222,214,${0.12 + rnd() * 0.25})` : `rgba(34,66,74,${0.15 + rnd() * 0.25})`; g.lineWidth = 1 + rnd() * 2.5;
    for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) { g.beginPath(); g.moveTo(x + dx, y + dy - l / 2); g.quadraticCurveTo(x + dx + 4, y + dy, x + dx, y + dy + l / 2); g.stroke(); }
  }
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(12 * (WIDE / 160), LONG / 10.5); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** The Pacific, west of a line: swell sliding in, breakers, and a thin sheet running up the sand and back. */
export class SeaView {
  readonly root = new T.Group();
  private readonly layers: T.CanvasTexture[] = [];
  private readonly waves: { mesh: T.Mesh<T.PlaneGeometry, T.MeshLambertMaterial>; at: number }[] = [];
  private readonly swash: { mesh: T.Mesh<T.PlaneGeometry, T.MeshLambertMaterial>; at: number }[] = [];

  constructor(private readonly shore: number) {
    const flat = (w: number, x: number, y: number, o: T.MeshLambertMaterialParameters, order: number) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, LONG), new T.MeshLambertMaterial(o));
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, y, (NORTH + SOUTH) / 2);
      m.receiveShadow = true;
      m.renderOrder = order;
      this.root.add(m);
      return m;
    };
    flat(WIDE, shore - WIDE / 2, 0.03, { color: 0x4f7f86 }, 2);
    for (const [i, o] of [0.9, 0.7].entries()) { const map = chop(31 + i * 8); this.layers.push(map); flat(WIDE, shore - WIDE / 2, 0.04 + i * 0.01, { map, transparent: true, opacity: o, depthWrite: false }, 2); }
    const a = foam(0.85), b = foam(0.7);
    for (let i = 0; i < 3; i++) this.waves.push({ at: i / 3, mesh: flat(5, shore, 0.07 + i * 0.004, { map: a, transparent: true, depthWrite: false }, 3) });
    for (let i = 0; i < 2; i++) this.swash.push({ at: i / 2, mesh: flat(7, shore, 0.085 + i * 0.004, { map: b, transparent: true, depthWrite: false, color: 0xe9f0ea }, 3) });
  }

  update(time: number): void {
    const [a, b] = this.layers as [T.CanvasTexture, T.CanvasTexture];
    a.offset.set(-time * 0.022, time * 0.006); b.offset.set(-time * 0.035, -time * 0.008);
    for (const w of this.waves) {
      const k = (time / 11 + w.at) % 1;
      w.mesh.position.x = this.shore - 26 + k * 25;
      w.mesh.material.opacity = Math.min(1, k * 2.5) * (1 - Math.max(0, k - 0.88) / 0.12);
      w.mesh.scale.x = 0.5 + k * 0.7;
    }
    for (const w of this.swash) {
      const k = (time / 7.4 + w.at) % 1, up = Math.sin(k * Math.PI);
      w.mesh.position.x = this.shore - 3.4 + up * 2.6;
      w.mesh.material.opacity = 0.85 * (1 - k ** 3);
    }
  }
}
