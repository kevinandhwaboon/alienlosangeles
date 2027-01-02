/** Signs, boards and posters for the ballpark. The team, its letters and every player are made up, and all of it is drawn here. */

import { letter, ON_SIGN } from './avoiders';

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return { c, g: c.getContext('2d')! }; };
const BLUE = '#2f5f9e', CREAM = '#efe6d0', RED = '#b8473a', INK = '#1f2a38';
const font = (px: number, w = 600) => `${w} ${px}px Saira, sans-serif`;

export function paintFacade(text: string, aspect: number): HTMLCanvasElement {
  const h = 190, w = h * aspect, { c, g } = canvas(w, h);
  g.fillStyle = CREAM; g.fillRect(0, 0, w, h);
  g.strokeStyle = BLUE; g.lineWidth = 7; g.strokeRect(9, 9, w - 18, h - 18);
  g.fillStyle = BLUE; g.font = font(104);
  letter(g, text, w / 2, h / 2, w - 50, h * 0.84);
  return c;
}
export function paintBanner(text: string, aspect: number): HTMLCanvasElement {
  const h = 96, w = h * aspect, { c, g } = canvas(w, h);
  g.fillStyle = CREAM; g.fillRect(0, 0, w, h);
  g.fillStyle = BLUE; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = font(64); g.fillText(text, w / 2, h / 2 + 4, w - 24);
  return c;
}
export function paintWallMark(text: string): HTMLCanvasElement {
  const { c, g } = canvas(256, 104);
  g.fillStyle = '#35588a'; g.fillRect(0, 0, 256, 104);
  g.fillStyle = CREAM; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = font(92); g.fillText(text, 128, 58);
  return c;
}
/** `HOME|score`, and a warning under it for anyone still in their seat. */
export function paintBoard(text: string, aspect: number): HTMLCanvasElement {
  const h = 320, w = h * aspect, { c, g } = canvas(w, h), [name, score] = text.split('|') as [string, string];
  g.fillStyle = '#10161d'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffcf6a'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const ours = name === 'AVOIDERS';
  if (ours) { g.fillStyle = CREAM; g.fillRect(0, 0, w, 132); }
  g.font = font(74); letter(g, name, w / 2, ours ? 66 : 60, w - 30, 122);
  g.fillStyle = '#ffcf6a'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = font(130); g.fillText(score, w / 2, 205);
  g.fillStyle = '#ff7a54'; g.font = font(40); g.fillText('GAME SUSPENDED', w / 2, 284, w - 40);
  return c;
}

interface Player { name: string; number: string; line: string; skin: string; hair: string; beard?: 'full' | 'stubble' | 'goatee'; long?: boolean; pose: 'bat' | 'pitch' | 'glove' | 'swing'; left?: boolean; back: [string, string] }
/** Our own roster. They nod at familiar faces. None of them is anyone. */
const ROSTER: Player[] = [
  { name: 'SHOJI OTAMURA', number: '71', line: 'Hits. Pitches. Parks his own car.', skin: '#e3b58d', hair: '#1d1a1a', pose: 'swing', left: true, back: ['#5f93c9', '#2f5f9e'] },
  { name: 'TEDDY FREMONT', number: '55', line: 'First base. First to say hello.', skin: '#e8b995', hair: '#7d5630', beard: 'full', pose: 'bat', left: true, back: ['#e0a55c', '#b8673a'] },
  { name: 'COOKIE BETZ', number: '38', line: 'Any position. Some of them at once.', skin: '#8f5f3e', hair: '#201815', beard: 'goatee', pose: 'glove', back: ['#6fb0a6', '#2f6f72'] },
  { name: 'YOSHI YAMADORI', number: '81', line: 'Nine quiet innings.', skin: '#e0b188', hair: '#1c1919', pose: 'pitch', back: ['#c96a55', '#7f332c'] },
  { name: 'MAX MUNSEN', number: '31', line: 'Three true outcomes.', skin: '#e6b591', hair: '#5a3d24', beard: 'stubble', pose: 'swing', left: true, back: ['#8f86b8', '#4b447a'] },
  { name: 'TEO HERNANDO', number: '73', line: 'Brings the sunflower seeds.', skin: '#9a6a45', hair: '#231a16', beard: 'full', pose: 'bat', back: ['#e6c45c', '#b0832f'] },
  { name: 'CLAY KERSHOFF', number: '24', line: 'The curve is still falling.', skin: '#e9bd99', hair: '#8a6236', beard: 'full', long: true, pose: 'pitch', left: true, back: ['#7fa8c9', '#33587f'] },
  { name: 'WILL SMITTY', number: '61', line: 'Catches everything but a cold.', skin: '#e5b692', hair: '#4a3323', pose: 'glove', back: ['#8fb07a', '#4c6f45'] },
];
export const POSTERS = ROSTER.length;

/** One sheet, four across and two down. Flat shapes only: a cap, a shirt and a swing. */
export function paintPosters(): HTMLCanvasElement {
  const W = 256, H = 316, { c, g } = canvas(W * 4, H * 2);
  ROSTER.forEach((p, i) => { g.save(); g.translate((i % 4) * W, Math.floor(i / 4) * H); g.beginPath(); g.rect(0, 0, W, H); g.clip(); player(g, p, W, H); g.restore(); });
  return c;
}

function player(g: CanvasRenderingContext2D, p: Player, W: number, H: number): void {
  const disc = (x: number, y: number, r: number, color: string, ry = r) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, r, ry, 0, 0, 7); g.fill(); };
  const limb = (color: string, width: number, ...pts: [number, number][]) => { g.strokeStyle = color; g.lineWidth = width; g.lineCap = g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  g.fillStyle = CREAM; g.fillRect(0, 0, W, H);
  // Rays behind, like an old travel poster.
  const cx = W / 2, cy = 118;
  g.save(); g.beginPath(); g.rect(10, 10, W - 20, 226); g.clip();
  g.fillStyle = p.back[0]; g.fillRect(0, 0, W, H);
  g.fillStyle = p.back[1];
  for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 300, (i / 12) * Math.PI * 2, ((i + 0.5) / 12) * Math.PI * 2); g.fill(); }
  disc(cx, cy, 84, CREAM);
  g.translate(W / 2, 0); if (p.left) g.scale(-1, 1); g.translate(-W / 2, 0);
  const white = '#f4f0e4', dark = '#1f4578', wood = '#b98448';
  // What is behind the body first.
  if (p.pose === 'swing') { limb(wood, 11, [176, 92], [232, 28]); limb('#8a5f30', 7, [160, 112], [182, 86]); }
  if (p.pose === 'pitch') limb(white, 30, [158, 170], [196, 116], [186, 62]);
  // Shoulders and shirt.
  g.fillStyle = white; g.beginPath(); g.moveTo(58, 240); g.quadraticCurveTo(62, 158, 104, 148); g.lineTo(152, 148); g.quadraticCurveTo(194, 158, 198, 240); g.fill();
  limb(BLUE, 4, [128, 152], [128, 240]);
  g.fillStyle = p.skin; g.fillRect(113, 124, 30, 32);
  if (p.long) { disc(97, 112, 15, p.hair, 32); disc(159, 112, 15, p.hair, 32); }
  // Head: face, ears, hair, then the cap with our own letter.
  disc(128, 98, 34, p.skin, 41); disc(94, 102, 7, p.skin, 10); disc(162, 102, 7, p.skin, 10);
  g.fillStyle = p.hair; g.fillRect(93, 76, 9, 24); g.fillRect(154, 76, 9, 24);
  if (p.beard === 'full') { g.beginPath(); g.moveTo(95, 102); g.quadraticCurveTo(98, 146, 128, 147); g.quadraticCurveTo(158, 146, 161, 102); g.quadraticCurveTo(150, 114, 128, 112); g.quadraticCurveTo(106, 114, 95, 102); g.fill(); }
  if (p.beard === 'goatee') { disc(128, 128, 13, p.hair, 12); disc(128, 122, 9, p.skin, 5); }
  if (p.beard === 'stubble') { g.globalAlpha = 0.35; disc(128, 122, 29, p.hair, 19); g.globalAlpha = 1; }
  limb('#7c3f35', 4, [117, 121], [128, 125], [140, 120]);
  for (const s of [-1, 1]) { disc(128 + s * 13, 94, 4, INK, 4.5); limb(p.hair, 4, [128 + s * 7, 84], [128 + s * 20, 83]); }
  g.strokeStyle = 'rgba(90,50,30,.5)'; g.lineWidth = 3; g.beginPath(); g.moveTo(128, 96); g.lineTo(124, 109); g.lineTo(130, 110); g.stroke();
  g.fillStyle = BLUE; g.beginPath(); g.moveTo(91, 76); g.quadraticCurveTo(92, 38, 128, 37); g.quadraticCurveTo(164, 38, 165, 76); g.closePath(); g.fill();
  g.fillStyle = dark; g.beginPath(); g.ellipse(128, 76, 45, 9, 0, 0, 7); g.fill();
  // Arms and what they hold.
  if (p.pose === 'swing') { limb(white, 28, [184, 186], [196, 140]); limb(p.skin, 17, [196, 138], [172, 104]); limb(white, 28, [74, 190], [110, 176]); limb(p.skin, 17, [112, 174], [160, 114]); disc(166, 108, 13, '#33363a'); }
  if (p.pose === 'bat') { limb(wood, 12, [60, 226], [92, 52]); limb(white, 28, [78, 184], [58, 212]); limb(p.skin, 17, [57, 214], [72, 178]); disc(72, 172, 12, '#33363a'); }
  if (p.pose === 'pitch') { limb(p.skin, 18, [188, 72], [176, 40]); disc(176, 30, 14, '#fbf8ef'); g.strokeStyle = RED; g.lineWidth = 2; g.beginPath(); g.arc(168, 30, 9, -1, 1); g.stroke(); limb(white, 28, [72, 188], [66, 222]); disc(78, 226, 24, '#8a5a34'); }
  if (p.pose === 'glove') { limb(white, 28, [184, 186], [206, 160]); disc(206, 128, 31, '#8a5a34', 35); for (const o of [-16, -5, 6, 17]) limb('#6b4226', 4, [206 + o, 98], [206 + o * 0.7, 126]); disc(205, 130, 14, '#fbf8ef'); }
  g.restore();
  // Letters the right way round, whichever hand they use.
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = CREAM; g.font = font(30, 600); g.fillText('A', W / 2, 59);
  letter(g, 'AVOIDERS', W / 2, 176, 124, 40, { ...ON_SIGN, edge: '#f4f0e4' }); g.fillStyle = RED; g.font = font(40); g.fillText(p.number, W / 2, 214);
  g.strokeStyle = BLUE; g.lineWidth = 6; g.strokeRect(10, 10, W - 20, 226);
  g.fillStyle = BLUE; g.fillRect(10, 240, W - 20, 42);
  g.fillStyle = CREAM; g.font = font(32); g.fillText(p.name, W / 2, 263, W - 36);
  g.fillStyle = INK; g.font = font(17, 500); g.fillText(p.line, W / 2, 297, W - 26);
}
