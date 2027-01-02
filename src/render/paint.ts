import * as T from 'three';

/** Painted things: signs, murals and chain-link. All drawn here, none taken from anywhere. */

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.round(w); c.height = Math.round(h);
  return { c, g: c.getContext('2d')! };
};

/** Sun-worn paint: flecks of the wall showing through. */
const wear = (g: CanvasRenderingContext2D, w: number, h: number, amount: number) => {
  let s = 91;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < amount; i++) { g.fillStyle = `rgba(205,192,168,${0.12 + rnd() * 0.3})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 7, 1 + rnd() * 4); }
};

export function paintSign(word: string, aspect: number): HTMLCanvasElement {
  const h = 128, w = h * aspect, { c, g } = canvas(w, h);
  g.fillStyle = '#e6dcc4'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#6b4a3e'; g.lineWidth = 8; g.strokeRect(7, 7, w - 14, h - 14);
  g.fillStyle = '#5a3f38'; g.font = '600 78px Saira, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(word, w / 2, h / 2 + 5, w - 44);
  wear(g, w, h, 160);
  return c;
}

export function paintMural(kind: 'sunrise' | 'garden', aspect: number): HTMLCanvasElement {
  const h = 256, w = h * aspect, { c, g } = canvas(w, h);
  const hill = (y: number, lift: number, color: string, phase: number) => {
    g.fillStyle = color;
    g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) g.lineTo(x, y - Math.sin((x / w) * 5 + phase) * lift - Math.sin((x / w) * 11 + phase * 2) * lift * 0.3);
    g.lineTo(w, h); g.fill();
  };
  if (kind === 'sunrise') {
    // Rays over the hills, with the grid of the streets running up to them.
    const cx = w * 0.62, cy = h * 0.62;
    for (let i = 0; i < 28; i++) {
      g.fillStyle = i % 2 ? '#d98f6c' : '#e6b48a';
      g.beginPath(); g.moveTo(cx, cy);
      g.arc(cx, cy, w * 1.2, (i / 28) * Math.PI * 2, ((i + 1) / 28) * Math.PI * 2); g.fill();
    }
    g.fillStyle = '#c4604e'; g.beginPath(); g.arc(cx, cy, h * 0.3, 0, 7); g.fill();
    g.fillStyle = '#efd9b0'; g.beginPath(); g.arc(cx, cy, h * 0.22, 0, 7); g.fill();
    hill(h * 0.66, 18, '#6f7f86', 0.4); hill(h * 0.76, 14, '#4f6f70', 2.1);
    g.fillStyle = '#35545a'; g.fillRect(0, h * 0.84, w, h);
    g.strokeStyle = '#d9c49a'; g.lineWidth = 3;
    for (let i = -8; i <= 8; i++) { g.beginPath(); g.moveTo(cx + i * 14, h * 0.84); g.lineTo(cx + i * 90, h); g.stroke(); }
    for (const y of [0.87, 0.92]) { g.beginPath(); g.moveTo(0, h * y); g.lineTo(w, h * y); g.stroke(); }
  } else {
    // Agaves and tall flowers against a teal wall.
    g.fillStyle = '#3f7a78'; g.fillRect(0, 0, w, h);
    hill(h * 0.72, 10, '#2f5f62', 1); hill(h * 0.86, 8, '#264a50', 3);
    for (let i = 0; i < Math.round(aspect * 2.2); i++) {
      const x = ((i + 0.5) / Math.round(aspect * 2.2)) * w, big = i % 2 === 0;
      if (big) for (let k = -5; k <= 5; k++) {
        const a = k * 0.26, len = h * (0.52 - Math.abs(k) * 0.03);
        g.fillStyle = k % 2 ? '#a9b98a' : '#7f9a72';
        g.beginPath(); g.moveTo(x - 9, h * 0.95); g.quadraticCurveTo(x + Math.sin(a) * len * 0.5 - 14, h * 0.95 - Math.cos(a) * len * 0.5, x + Math.sin(a) * len, h * 0.95 - Math.cos(a) * len);
        g.quadraticCurveTo(x + Math.sin(a) * len * 0.5 + 14, h * 0.95 - Math.cos(a) * len * 0.5, x + 9, h * 0.95); g.fill();
      } else {
        g.strokeStyle = '#8fa873'; g.lineWidth = 6; g.beginPath(); g.moveTo(x, h * 0.95); g.lineTo(x, h * 0.32); g.stroke();
        for (let p = 0; p < 8; p++) { g.fillStyle = p % 2 ? '#d98a78' : '#c4604e'; g.beginPath(); g.ellipse(x + Math.cos(p * 0.785) * 22, h * 0.3 + Math.sin(p * 0.785) * 22, 19, 11, p * 0.785, 0, 7); g.fill(); }
        g.fillStyle = '#efd9b0'; g.beginPath(); g.arc(x, h * 0.3, 12, 0, 7); g.fill();
      }
    }
  }
  wear(g, w, h, 700);
  return c;
}

export function wireMaterial(): T.MeshStandardMaterial {
  const n = 64, { c, g } = canvas(n, n);
  g.strokeStyle = '#b4bab6'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(n, n); g.moveTo(n, 0); g.lineTo(0, n); g.stroke();
  const map = new T.CanvasTexture(c);
  map.wrapS = map.wrapT = T.RepeatWrapping; map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
  return new T.MeshStandardMaterial({ map, transparent: true, opacity: 0.75, depthWrite: false, side: T.DoubleSide });
}

/** A station name on a dark panel, with a stripe in the line's own gold. */
export function paintName(word: string, aspect: number): HTMLCanvasElement {
  const h = 96, w = h * aspect, { c, g } = canvas(w, h);
  g.fillStyle = '#25282a'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#c9a23c'; g.fillRect(0, h - 15, w, 15);
  g.fillStyle = '#f1ece0'; g.font = '600 50px Saira, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(word, w / 2, h / 2 - 5, w - 30);
  wear(g, w, h, 40);
  return c;
}

/** Hand-painted letters on a blue board, for the gate to the pier. */
export function paintGate(word: string, aspect: number): HTMLCanvasElement {
  const h = 160, w = h * aspect, { c, g } = canvas(w, h);
  g.fillStyle = '#35607a'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#e9dfc6'; g.lineWidth = 7; g.strokeRect(9, 9, w - 18, h - 18);
  g.fillStyle = '#f3ead2'; g.font = '600 92px Saira, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(word, w / 2, h / 2 + 6, w - 60);
  wear(g, w, h, 220);
  return c;
}

/** The streets under the viaduct at Culver City, seen from above. Ten pixels to the metre. */
export function paintStreets(w: number, d: number): HTMLCanvasElement {
  const k = 10, { c, g } = canvas(w * k, d * k), X = (x: number) => (x + w / 2) * k, Z = (z: number) => (z + d / 2) * k;
  const rect = (x: number, z: number, rw: number, rd: number) => g.fillRect(X(x - rw / 2), Z(z - rd / 2), rw * k, rd * k);
  g.fillStyle = '#8f8a80'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#7d9069'; rect(-62, -28, 44, 14); rect(58, 30, 40, 12);
  const road = (x: number, z: number, rw: number, rd: number, name: string) => {
    const across = rw > rd;
    g.fillStyle = '#aaa396'; rect(x, z, across ? rw : rw + 5, across ? rd + 5 : rd);
    g.fillStyle = '#5d6264'; rect(x, z, rw, rd);
    g.fillStyle = 'rgba(226,190,110,.8)';
    for (let i = -(across ? rw : rd) / 2; i < (across ? rw : rd) / 2; i += 5) if (across) rect(x + i, z, 2.4, 0.16); else rect(x, z + i, 0.16, 2.4);
    g.fillStyle = 'rgba(238,230,210,.5)'; g.font = `600 ${2.2 * k}px Saira, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const at of [-34, 34]) { g.save(); g.translate(X(across ? x + at : x + 2.6), Z(across ? z + 2.9 : z + at)); if (!across) g.rotate(-Math.PI / 2); g.fillText(name, 0, 0); g.restore(); }
  };
  road(0, -20, w, 12, 'VENICE BLVD'); road(0, 22, w, 10, 'WASHINGTON BLVD'); road(-25, 0, 11, d, 'ROBERTSON BLVD'); road(44, 0, 10, d, 'NATIONAL BLVD');
  g.fillStyle = '#5d6264'; rect(-25, -20, 11, 12); rect(-25, 22, 11, 10); rect(44, -20, 10, 12); rect(44, 22, 10, 10);
  wear(g, c.width, c.height, 900);
  return c;
}

/** The lettering of our own university: cream on maroon over the gate and on its banners, or cut into pale stone. */
export function paintCampus(word: string, aspect: number, look: 'board' | 'stone' | 'banner'): HTMLCanvasElement {
  const tall = look === 'banner', h = tall ? 384 : look === 'board' ? 192 : 96, w = h * aspect, { c, g } = canvas(w, h);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (look === 'stone') {
    g.fillStyle = '#e6dbc3'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#5b4a3e'; g.font = '600 58px Saira, sans-serif'; g.fillText(word, w / 2, h / 2 + 4, w - 30);
    return c;
  }
  g.fillStyle = '#7d2f3a'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#eadfae';
  if (tall) {
    // The letters one above the other, over an open book.
    g.fillRect(0, 0, w, 14);
    g.font = `600 ${w * 0.84}px Saira, sans-serif`;
    [...word].forEach((l, i) => g.fillText(l, w / 2, h * (0.17 + i * 0.235)));
    const y = h * 0.84, r = w * 0.34;
    for (const e of [-1, 1]) { g.beginPath(); g.moveTo(w / 2, y); g.quadraticCurveTo(w / 2 + e * r * 0.5, y - r * 0.5, w / 2 + e * r, y - r * 0.2); g.lineTo(w / 2 + e * r, y + r * 0.45); g.quadraticCurveTo(w / 2 + e * r * 0.5, y + r * 0.15, w / 2, y + r * 0.6); g.fill(); }
    g.fillStyle = '#7d2f3a'; g.fillRect(w / 2 - 2, y - 6, 4, r);
  } else {
    g.strokeStyle = '#eadfae'; g.lineWidth = 7; g.strokeRect(10, 10, w - 20, h - 20);
    g.font = '600 150px Saira, sans-serif'; g.letterSpacing = '22px'; g.fillText(word, w / 2 + 11, h / 2 + 10, w - 60);
  }
  wear(g, w, h, 40);
  return c;
}
