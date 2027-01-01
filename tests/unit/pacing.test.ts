import { describe, expect, it } from 'vitest';
import { Pacing } from '../../src/core/pacing';
import { defaults } from '../../src/data';

/** A screen that refreshes at `hz`, and a machine that needs `cost(resolution)` milliseconds for a picture. */
function play(p: Pacing, hz: number, seconds: number, cost: (r: number) => number) {
  const gap = 1000 / hz, shown: number[] = [];
  let busy = 0, last = 0;
  for (let t = gap; t < seconds * 1000; t += gap) {
    // A refresh is missed while the last picture is still being made.
    if (t < busy) continue;
    const ms = t - Math.max(last, seen);
    seen = t;
    if (!p.tick(ms)) continue;
    p.drew(t - last);
    shown.push(t - last);
    last = t;
    busy = t + cost(p.resolution) - 0.01;
  }
  seen = 0;
  return shown;
}
let seen = 0;
const make = () => new Pacing(defaults.sandbox.pacing);

describe('frame pacing', () => {
  it('uses every refresh when the machine keeps up', () => {
    for (const hz of [60, 120, 144]) { const p = make(); play(p, hz, 30, () => 4); expect([p.every, p.resolution], `${hz} Hz`).toEqual([1, 1]); }
  });
  it('turns an uneven 80 or so on a 120 Hz screen into an even 60 at full sharpness', () => {
    const p = make();
    let odd = 0;
    // Takes a little over one refresh about half the time.
    const shown = play(p, 120, 14, () => (odd++ % 2 ? 7 : 10));
    expect([p.every, p.resolution]).toEqual([2, 1]);
    expect(new Set(shown.slice(-120).map((ms) => Math.round(ms * 10))).size).toBe(1);
    expect(shown.at(-1)).toBeCloseTo(1000 / 60, 1);
  });
  it('draws smaller when even 60 is too much, and stops once it fits', () => {
    for (const hz of [60, 120]) { const p = make(); play(p, hz, 12, (r) => 22 * r * r); expect(p.resolution, `${hz} Hz`).toBe(0.8); }
  });
  it('comes back up after a slow start', () => {
    const p = make();
    play(p, 60, 4, () => 30);
    expect(p.resolution).toBeLessThan(1);
    play(p, 60, 120, () => 5);
    expect(p.resolution).toBe(1);
  });
  it('tries for more less and less often when it keeps failing', () => {
    const p = make();
    let changes = 0, was = 1, odd = 0;
    for (let i = 0; i < 20; i++) { play(p, 120, 60, () => { if (p.every !== was) { was = p.every; changes++; } return odd++ % 2 ? 7 : 10; }); }
    expect(changes).toBeLessThan(20);
  });
});
