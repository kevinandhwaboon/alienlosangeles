/** The Avoiders' own mark: a script drawn stroke by stroke, and a baseball that gets away to the left with its stripes behind it. */

const WORD = [
  // A
  'M2,-10 C12,6 28,-4 40,-28 L76,-106 C77,-76 76,-44 78,-20 C80,-2 90,0 98,-12', 'M26,-34 C46,-46 66,-36 96,-42',
  // v, o, i
  'M98,-12 C106,-26 106,-52 116,-50 C126,-48 118,-2 132,-2 C146,-2 156,-30 154,-52 C158,-42 168,-42 178,-46',
  'M200,-50 C180,-54 170,-32 172,-16 C175,4 200,4 208,-16 C216,-38 210,-50 196,-50 C204,-36 218,-38 232,-46',
  'M232,-50 L226,-16 C225,2 238,2 250,-14',
  // d, e
  'M292,-40 C284,-56 262,-50 256,-28 C250,-4 264,4 276,-4 C288,-12 294,-28 298,-46 L308,-108 M298,-46 L293,-16 C292,2 304,2 316,-14',
  'M316,-14 C338,-20 352,-34 347,-45 C341,-58 322,-48 320,-24 C319,0 340,4 360,-14',
  // r, s
  'M360,-14 C368,-28 370,-42 370,-58 C374,-46 384,-44 398,-48 C392,-30 388,-2 404,-3 C414,-4 420,-12 424,-20',
  'M424,-20 C432,-32 436,-44 438,-58 C441,-38 462,-26 454,-9 C447,4 428,2 422,-9',
];
/** Stripes: height at the ball, height and place where each runs out, and thickness at the ball. */
const STRIPES = [[-131, 300, -118, 9], [-116, 470, -98, 10], [-101, 505, -80, 10], [-86, 300, -72, 9]] as const;
const BALL = { x: -52, y: -108, r: 31 }, LEAN = -0.16;
const BOX = { x: -92, y: -146, w: 624, h: 186 };
export const LOGO_ASPECT = BOX.w / BOX.h;

export interface LogoLook { ink: string; /** A rim that lifts it off whatever it stands on. */ edge: string; ball: string; seam: string }
export const ON_SIGN: LogoLook = { ink: '#2557a7', edge: '#efe6d0', ball: '#fffdf6', seam: '#b8473a' };

/** The mark on a clear sheet, `w` pixels wide. */
export function paintLogo(w: number, look: LogoLook): HTMLCanvasElement {
  const c = document.createElement('canvas'), k = w / BOX.w;
  c.width = Math.ceil(w); c.height = Math.ceil(BOX.h * k);
  const g = c.getContext('2d')!;
  g.scale(k, k); g.translate(-BOX.x, -BOX.y); g.lineCap = g.lineJoin = 'round';
  const disc = (r: number, color: string) => { g.fillStyle = color; g.beginPath(); g.arc(BALL.x, BALL.y, r, 0, 7); g.fill(); };
  const stripes = new Path2D();
  for (const [y, x1, y1, t] of STRIPES) { stripes.moveTo(BALL.x, y - t / 2); stripes.quadraticCurveTo(x1 * 0.45, y - 8, x1, y1); stripes.quadraticCurveTo(x1 * 0.45, y - 8 + t, BALL.x, y + t / 2); stripes.closePath(); }
  // A stroke of paint under the word, from the last letter back to the first.
  const sweep = new Path2D('M452,12 C330,14 170,16 40,32 C170,28 330,30 440,26 Z');
  const word = (width: number, color: string) => { g.save(); g.transform(1, 0, LEAN, 1, 0, 0); g.strokeStyle = g.fillStyle = color; g.lineWidth = width; for (const d of WORD) g.stroke(new Path2D(d)); g.beginPath(); g.arc(236, -72, width / 2 + 1, 0, 7); g.fill(); g.restore(); };
  const shape = (p: Path2D, rim: number) => { if (rim) { g.strokeStyle = look.edge; g.lineWidth = rim * 2; g.stroke(p); } else { g.fillStyle = look.ink; g.fill(p); } };
  shape(stripes, 5); shape(sweep, 5); disc(BALL.r + 9, look.edge);
  shape(stripes, 0); shape(sweep, 0);
  word(27, look.edge); word(15, look.ink);
  disc(BALL.r + 4, look.ink); disc(BALL.r, look.ball);
  g.save(); g.beginPath(); g.arc(BALL.x, BALL.y, BALL.r, 0, 7); g.clip();
  g.strokeStyle = look.seam; g.lineWidth = 3.4;
  for (const s of [-1, 1]) {
    const x = BALL.x + s * 37, r = 25;
    g.beginPath(); g.arc(x, BALL.y, r, 0, 7); g.stroke();
    for (let a = -0.9; a <= 0.9; a += 0.36) { const q = s < 0 ? a : Math.PI - a; g.beginPath(); g.moveTo(x + Math.cos(q) * (r - 5), BALL.y + Math.sin(q) * (r - 5)); g.lineTo(x + Math.cos(q) * (r + 6), BALL.y + Math.sin(q) * (r + 6)); g.stroke(); }
  }
  g.restore();
  return c;
}

/**
 * Writes `text` in the current font and colour, centred on x and y, with the mark wherever it says AVOIDERS.
 * `tall` is the height of the mark. All of it shrinks together to fit `max`.
 */
export function letter(g: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, tall: number, look: LogoLook = ON_SIGN): void {
  const parts = text.split(/(AVOIDERS)/).map((s) => s.trim()).filter(Boolean), gap = tall * 0.14;
  const wide = parts.map((s) => (s === 'AVOIDERS' ? tall * LOGO_ASPECT : g.measureText(s).width)), total = wide.reduce((a, b) => a + b, gap * (parts.length - 1)), fit = Math.min(1, max / total);
  g.save(); g.translate(x, y); g.scale(fit, fit); g.textAlign = 'left'; g.textBaseline = 'middle';
  let at = -total / 2;
  parts.forEach((s, i) => { if (s === 'AVOIDERS') g.drawImage(paintLogo(wide[i]!, look), at, -tall / 2, wide[i]!, tall); else g.fillText(s, at, tall * 0.1); at += wide[i]! + gap; });
  g.restore();
}
