import { readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { defaults, type WeaponId } from '../../src/data';

test('every gun has all of its recordings, and its reload sounds are in order', () => {
  const files = new Set(readdirSync('src/assets/guns').map((f) => f.replace('.ogg', '')));
  for (const id of Object.keys(defaults.weapons) as WeaponId[]) {
    const w = defaults.sound.guns[id], steps = w.reload.map(([clip, at]) => ({ clip, at: Number(at) }));
    for (let i = 1; i <= w.takes; i++) expect(files).toContain(`${id}-${i}`);
    for (const { clip, at } of steps) { expect(files).toContain(`${w.kit}-${clip}`); expect(at).toBeLessThan(1); }
    expect(steps.map((s) => s.at)).toEqual(steps.map((s) => s.at).sort((a, b) => a - b));
    if ('action' in w) expect(files).toContain(`${w.kit}-${w.action.clip}`);
  }
});
