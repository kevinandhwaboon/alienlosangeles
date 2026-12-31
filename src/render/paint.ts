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
